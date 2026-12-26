import AppKit
import WebKit

@MainActor
final class DesktopApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var refreshInProgress = false
    private let feedURL = URL(string: "https://ccfddl.com/conference/deadlines/deadlines_en.xml")!
    private let maximumFeedSize = 24 * 1024 * 1024
    private let preferenceKey = "bookmarkedConferences"

    private struct FeedCache: Codable {
        let date: String
        let xml: String
    }

    private var cacheFile: URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("CCF Conference Calendar", isDirectory: true)
            .appendingPathComponent("date-feed.json")
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "desktop")
        #if DEBUG
        configuration.preferences.setValue(true, forKey: "developerExtrasEnabled")
        #endif

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1250, height: 806),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "CCF 会议日历"
        window.contentMinSize = NSSize(width: 790, height: 555)
        window.contentView = webView
        window.setFrameAutosaveName("CCFCalendarMainWindow")
        window.tabbingMode = .disallowed
        if !window.setFrameUsingName("CCFCalendarMainWindow") {
            window.center()
        }
        installMenus()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        guard let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") else {
            let alert = NSAlert()
            alert.messageText = "无法打开会议目录"
            alert.informativeText = "应用的数据文件缺失。请重新解压应用。"
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        webView.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    private func installMenus() {
        let bar = NSMenu()
        let appItem = NSMenuItem()
        bar.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 CCF 会议日历", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "退出 CCF 会议日历", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let editItem = NSMenuItem()
        bar.addItem(editItem)
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        let windowItem = NSMenuItem()
        bar.addItem(windowItem)
        let windowMenu = NSMenu(title: "窗口")
        windowMenu.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowItem.submenu = windowMenu
        NSApp.windowsMenu = windowMenu
        NSApp.mainMenu = bar
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let favorites = UserDefaults.standard.stringArray(forKey: preferenceKey) ?? []
        Task {
            _ = try? await webView.callAsyncJavaScript("window.restoreFavorites(list)", arguments: ["list": favorites],
                                                       in: nil, contentWorld: .page)
            guard let file = cacheFile,
                  let data = try? Data(contentsOf: file),
                  let cached = try? JSONDecoder().decode(FeedCache.self, from: data),
                  !refreshInProgress else { return }
            _ = try? await apply(cached)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "saveFavorites":
            if let list = body["list"] as? [String], list.count <= 386, list.allSatisfy({ $0.count < 24 }) {
                UserDefaults.standard.set(list, forKey: preferenceKey)
            }
        case "refresh":
            guard !refreshInProgress else { return }
            refreshInProgress = true
            Task { await refreshFeed() }
        default:
            break
        }
    }

    private func apply(_ feed: FeedCache) async throws -> Bool {
        let result = try await webView.callAsyncJavaScript(
            "return window.applyDateFeed(xml, date)", arguments: ["xml": feed.xml, "date": feed.date],
            in: nil, contentWorld: .page
        )
        return result as? Bool == true
    }

    private func refreshFeed() async {
        defer { refreshInProgress = false }
        var message = "更新失败，仍可查看本地日期。请稍后重试。"
        do {
            var request = URLRequest(url: feedURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 28)
            request.setValue("application/rss+xml, application/xml", forHTTPHeaderField: "Accept")
            let (bytes, response) = try await URLSession.shared.data(for: request)
            guard let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode),
                  response.url?.scheme == "https", response.url?.host == feedURL.host,
                  bytes.count <= maximumFeedSize, let xml = String(data: bytes, encoding: .utf8) else {
                throw URLError(.cannotDecodeContentData)
            }
            let formatter = DateFormatter()
            formatter.calendar = Calendar(identifier: .gregorian)
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.timeZone = TimeZone(identifier: "Asia/Shanghai")
            formatter.dateFormat = "yyyy-MM-dd"
            let feed = FeedCache(date: formatter.string(from: Date()), xml: xml)
            guard try await apply(feed) else { throw URLError(.cannotParseResponse) }

            message = "日期已更新。"
            if let file = cacheFile {
                do {
                    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
                    try JSONEncoder().encode(feed).write(to: file, options: .atomic)
                } catch {
                    message = "日期已更新，本次更新无法保存到本机。"
                }
            }
        } catch {}
        _ = try? await webView.callAsyncJavaScript("window.dateRefreshFinished(message)", arguments: ["message": message],
                                                   in: nil, contentWorld: .page)
    }

    private func openExternal(_ navigation: WKNavigationAction) {
        guard navigation.navigationType == .linkActivated, let url = navigation.request.url,
              let scheme = url.scheme, scheme == "https" || scheme == "http" else { return }
        NSWorkspace.shared.open(url)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.request.url?.isFileURL == true && navigationAction.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
        } else {
            openExternal(navigationAction)
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        openExternal(navigationAction)
        return nil
    }
}

@main
struct CalendarLauncher {
    @MainActor
    static func main() {
        let application = NSApplication.shared
        let appDelegate = DesktopApp()
        application.setActivationPolicy(.regular)
        application.delegate = appDelegate
        application.run()
    }
}
