package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"time"
	"unicode/utf8"
	"unsafe"

	webview "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

const (
	appTitle     = "CCF 会议日历"
	feedURL      = "https://ccfddl.com/conference/deadlines/deadlines_en.xml"
	maxFeedBytes = 24 * 1024 * 1024
)

//go:embed bridge.js
var bridge string

type dateFeed struct {
	Date string `json:"date"`
	XML  string `json:"xml"`
}

var (
	shellExecute = windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteW")
	messageBox   = windows.NewLazySystemDLL("user32.dll").NewProc("MessageBoxW")
)

func alert(message string) {
	text, _ := windows.UTF16PtrFromString(message)
	title, _ := windows.UTF16PtrFromString(appTitle)
	messageBox.Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), 0x30)
}

func openWebLink(address string) error {
	parsed, err := url.Parse(address)
	if err != nil || parsed.Hostname() == "" || parsed.User != nil || len(address) > 4000 ||
		(parsed.Scheme != "http" && parsed.Scheme != "https") {
		return fmt.Errorf("invalid website address")
	}
	target, err := windows.UTF16PtrFromString(parsed.String())
	if err != nil {
		return err
	}
	verb, _ := windows.UTF16PtrFromString("open")
	status, _, _ := shellExecute.Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(target)), 0, 0, 1)
	if status <= 32 {
		return fmt.Errorf("could not open the default browser")
	}
	return nil
}

func readJSON(path string, result any) {
	file, err := os.Open(path)
	if err != nil {
		return
	}
	defer file.Close()
	if err := json.NewDecoder(io.LimitReader(file, maxFeedBytes*2)).Decode(result); err != nil {
		return
	}
}

func writeJSON(path string, value any) error {
	file, err := os.CreateTemp(filepath.Dir(path), "save-*.json")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	err = json.NewEncoder(file).Encode(value)
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(file.Name(), path)
}

func fetchFeed() (dateFeed, error) {
	client := http.Client{
		Timeout: 28 * time.Second,
		CheckRedirect: func(request *http.Request, chain []*http.Request) error {
			if request.URL.Scheme != "https" || request.URL.Host != "ccfddl.com" || len(chain) > 4 {
				return fmt.Errorf("unexpected redirect")
			}
			return nil
		},
	}
	request, err := http.NewRequest(http.MethodGet, feedURL, nil)
	if err != nil {
		return dateFeed{}, err
	}
	request.Header.Set("Accept", "application/rss+xml, application/xml")
	response, err := client.Do(request)
	if err != nil {
		return dateFeed{}, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return dateFeed{}, fmt.Errorf("date feed returned HTTP %d", response.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, maxFeedBytes+1))
	if err != nil {
		return dateFeed{}, err
	}
	if len(data) == 0 || len(data) > maxFeedBytes || !utf8.Valid(data) {
		return dateFeed{}, fmt.Errorf("unexpected feed encoding or size")
	}
	today := time.Now().In(time.FixedZone("Beijing", 8*60*60)).Format("2006-01-02")
	return dateFeed{Date: today, XML: string(data)}, nil
}

func run() error {
	binary, err := os.Executable()
	if err != nil {
		return err
	}
	index := filepath.Join(filepath.Dir(binary), "web", "index.html")
	if _, err := os.Stat(index); err != nil {
		return fmt.Errorf("应用的数据文件缺失，请重新运行安装程序")
	}

	localData, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	dataDir := filepath.Join(localData, "CCF Calendar")
	if err := os.MkdirAll(dataDir, 0700); err != nil {
		return err
	}
	bookmarks := filepath.Join(dataDir, "favorites.json")
	feedPath := filepath.Join(dataDir, "date-feed.json")
	window := webview.NewWithOptions(webview.WebViewOptions{
		DataPath:      filepath.Join(dataDir, "WebView2"),
		AutoFocus:     true,
		WindowOptions: webview.WindowOptions{Title: appTitle, Width: 1250, Height: 830, IconId: 1, Center: true},
	})
	if window == nil {
		return fmt.Errorf("无法启动 WebView2，请安装或修复 Microsoft Edge WebView2 Runtime 后重试")
	}
	defer window.Destroy()
	window.SetSize(790, 580, webview.HintMin)

	// The bindings only read and write this application's own files or use
	// the configured date feed and ordinary http/https conference links.
	if err := window.Bind("ccfReadFavorites", func() []string {
		result := []string{}
		readJSON(bookmarks, &result)
		return result
	}); err != nil {
		return err
	}
	if err := window.Bind("ccfSaveFavorites", func(ids []string) error {
		if len(ids) > 386 {
			return fmt.Errorf("invalid bookmark list")
		}
		for _, id := range ids {
			if len(id) > 24 {
				return fmt.Errorf("invalid bookmark")
			}
		}
		return writeJSON(bookmarks, ids)
	}); err != nil {
		return err
	}
	if err := window.Bind("ccfCachedFeed", func() dateFeed {
		var stored dateFeed
		readJSON(feedPath, &stored)
		return stored
	}); err != nil {
		return err
	}
	if err := window.Bind("ccfOpenWebsite", openWebLink); err != nil {
		return err
	}

	var pending dateFeed
	var refreshActive bool
	if err := window.Bind("ccfStartUpdate", func() {
		if refreshActive {
			return
		}
		refreshActive = true
		go func() {
			fetched, err := fetchFeed()
			window.Dispatch(func() {
				refreshActive = false
				pending = dateFeed{}
				if err != nil {
					window.Eval(`window.dateRefreshFinished("更新失败，仍可查看本地日期。请稍后重试。")`)
					return
				}
				pending = fetched
				encoded, _ := json.Marshal(fetched)
				window.Eval("window.ccfAcceptDownloadedFeed(" + string(encoded) + ")")
			})
		}()
	}); err != nil {
		return err
	}
	if err := window.Bind("ccfCommitUpdate", func() error {
		if pending.XML == "" {
			return fmt.Errorf("no pending refresh")
		}
		update := pending
		pending = dateFeed{}
		return writeJSON(feedPath, update)
	}); err != nil {
		return err
	}

	window.Init(bridge)
	page := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(index)}
	window.Navigate(page.String())
	window.Run()
	return nil
}

func main() {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := run(); err != nil {
		alert("无法打开会议日历。\n\n" + err.Error())
	}
}
