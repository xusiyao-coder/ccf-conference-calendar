(() => {
  "use strict";
  if (location.protocol !== "file:" || !location.pathname.endsWith("/web/index.html")) return;

  window.ccfDesktop = {
    postMessage(message) {
      if (message.action === "refresh") {
        window.ccfStartUpdate().catch(() => window.dateRefreshFinished("更新失败，请稍后重试。"));
      } else if (message.action === "saveFavorites") {
        window.ccfSaveFavorites(message.list).catch(() => {
          // The shared page already keeps a fallback copy in local storage.
        });
      }
    },
  };

  window.ccfAcceptDownloadedFeed = async ({xml, date}) => {
    if (!window.applyDateFeed(xml, date)) {
      window.dateRefreshFinished("日期来源格式异常，仍可查看本地日期。");
      return;
    }
    try {
      await window.ccfCommitUpdate();
      window.dateRefreshFinished("日期已更新。");
    } catch {
      window.dateRefreshFinished("日期已更新，本次更新无法保存到本机。");
    }
  };

  const openInBrowser = event => {
    const link = event.target.closest('a[href]');
    if (link && /^(https?):$/.test(link.protocol)) {
      event.preventDefault();
      window.ccfOpenWebsite(link.href).catch(() => window.dateRefreshFinished("无法打开会议网站。"));
    }
  };
  addEventListener("click", openInBrowser, true);
  addEventListener("auxclick", openInBrowser, true);
  addEventListener("dragover", event => event.preventDefault());
  addEventListener("drop", event => event.preventDefault());
  addEventListener("DOMContentLoaded", async () => {
    document.querySelector(".search kbd").textContent = "Ctrl K";
    const [saved, cached] = await Promise.allSettled([window.ccfReadFavorites(), window.ccfCachedFeed()]);
    if (saved.status === "fulfilled" && Array.isArray(saved.value)) window.restoreFavorites(saved.value);
    if (cached.status === "fulfilled" && cached.value?.xml) window.applyDateFeed(cached.value.xml, cached.value.date);
  });
})();
