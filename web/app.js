"use strict";

const icons = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h1m3 0h1m3 0h1m-9 3h1m3 0h1"/>',
  catalog: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  bookmark: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
  network: '<circle cx="12" cy="5" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="m11 7-5 9m7-9 5 9m-11 2h10"/>',
  shield: '<path d="m12 22 5-3a7 7 0 0 0 4-6V5l-9-3-9 3v8a7 7 0 0 0 4 6z"/><path d="m8 12 3 3 5-6"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  theory: '<path d="m12 3 9 16H3z"/><circle cx="12" cy="14" r="1.8"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  spark: '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/>',
  pointer: '<path d="M5 3v18l5-5 4 6 3-2-4-6 7-1z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  refresh: '<path d="M20 7v4h-4m-12 6v-4h4M4 8a8 8 0 0 1 14-3l2 5M4 14l2 5a8 8 0 0 0 14-3"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  external: '<path d="M13 4h7v7m0-7-9 9m7 1v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  pin: '<path d="M20 9c0 6-8 12-8 12S4 15 4 9a8 8 0 0 1 16 0z"/><circle cx="12" cy="9" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};

const icon = name => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + icons[name] + "</svg>";
const el = id => document.getElementById(id);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

const {venues, fields} = window.catalog;
const fieldByID = new Map(fields.map(field => [field.id, field]));
const venueByID = new Map(venues.map(venue => [venue.id, venue]));
const views = [
  {id: "all", label: "会议目录", icon: "catalog"},
  {id: "schedule", label: "会期日程", icon: "calendar"},
  {id: "saved", label: "我的收藏", icon: "bookmark"},
];
const kindNames = {abstract: "摘要注册", deadline: "全文投稿", rebuttal: "作者回复", decision: "录用通知"};
const favorites = new Set();
try {
  for (const value of JSON.parse(localStorage.getItem("ccf-favorites") || "[]")) {
    if (venueByID.has(value)) favorites.add(value);
  }
} catch {}

const state = {
  view: "all", field: "", rank: "", year: "", sort: "date", query: "", selected: "", editionYear: null,
  dateStamp: window.snapshot.date, data: dateData.parseFeed(window.snapshot.xml, venues),
};
delete window.snapshot;

const indexed = new Map(venues.map(venue => {
  const field = fieldByID.get(venue.field);
  const label = [venue.name, venue.full, ...venue.aliases, field.short, field.name].join(" ").toLowerCase();
  return [venue.id, {label, compact: dateData.normalize(label)}];
}));
const collator = new Intl.Collator("en", {numeric: true, sensitivity: "base"});
const allFieldCounts = new Map(fields.map(field => [field.id, venues.filter(venue => venue.field === field.id).length]));
const rankCounts = new Map(["A", "B", "C"].map(rank => [rank, venues.filter(venue => venue.rank === rank).length]));

function submitEvents(edition) {
  return edition.timeline.filter(event => event.kind === "abstract" || event.kind === "deadline");
}

function displayEdition(venue, now, today) {
  const records = state.data.get(venue.id) || [];
  const editions = state.year ? records.filter(edition => edition.year === Number(state.year)) : records;
  if (state.view === "schedule") {
    const meetings = editions.filter(edition => edition.range);
    const upcoming = meetings.filter(edition => edition.range.end >= today).sort((a, b) => a.range.start - b.range.start);
    const edition = upcoming[0] || (state.year ? meetings[0] || editions.find(record => record.meeting) : null);
    return {venue, edition, order: edition?.range?.start ?? Infinity};
  }

  const events = editions.flatMap(edition => submitEvents(edition).map(event => ({edition, event})));
  const upcoming = events.filter(({event}) => event.at !== null && event.at >= now)
    .sort((a, b) => a.event.at - b.event.at);
  const latest = editions[0];
  const known = latest ? submitEvents(latest) : [];
  const current = upcoming[0];
  const event = current?.event || known.find(item => item.kind === "deadline") || known[0];
  return {venue, edition: current?.edition || latest, event, order: current?.event.at ?? (state.year ? event?.at ?? Infinity : Infinity)};
}

function filteredRows(now) {
  const today = Date.parse(dateData.beijingText(now).slice(0, 10) + "T00:00:00Z");
  const query = state.query.trim().toLowerCase();
  const compact = dateData.normalize(query);
  const hits = venues.filter(venue => {
    const match = indexed.get(venue.id);
    return (!state.field || state.field === venue.field) &&
      (!state.rank || state.rank === venue.rank) &&
      (state.view !== "saved" || favorites.has(venue.id)) &&
      (!query || query.split(/\s+/).every(token => match.label.includes(token)) || (compact && match.compact.includes(compact)));
  }).map(venue => displayEdition(venue, now, today));

  return hits.filter(row => state.view !== "schedule" || row.edition).sort((a, b) => {
    const nameOrder = collator.compare(a.venue.name, b.venue.name);
    if (state.sort === "name") return nameOrder;
    if (state.sort === "rank") return a.venue.rank.localeCompare(b.venue.rank) || nameOrder;
    return (a.order - b.order) || (Number(!a.edition) - Number(!b.edition)) || nameOrder;
  });
}

function navButton(id, label, iconName, amount, active, group, full = label) {
  const quantity = amount === undefined ? "" : '<span class="quantity">' + amount + "</span>";
  return '<button type="button" class="nav-button' + (active ? " active" : "") + '" data-' + group + '="' + id +
    '" aria-pressed="' + active + '" title="' + escapeHTML(full) + '"><span class="side-icon">' + icon(iconName) +
    '</span><span>' + escapeHTML(label) + "</span>" + quantity + "</button>";
}

function renderNav() {
  el("view-nav").innerHTML = views.map(view => navButton(
    view.id, view.label, view.icon, view.id === "all" ? venues.length : view.id === "saved" ? favorites.size : undefined,
    state.view === view.id && !state.field, "view"
  )).join("");
  el("field-nav").innerHTML = fields.map(field => navButton(field.id, field.short, field.icon, allFieldCounts.get(field.id),
    state.field === field.id, "field", field.name)).join("");
}

function rankBadge(rank) {
  return '<span class="rank-badge rank-' + rank + '" title="CCF ' + rank + ' 类">' + rank + "</span>";
}

function favoriteButton(venue, small) {
  const saved = favorites.has(venue.id);
  return '<button type="button" class="icon-button' + (small ? ' row-fav' : '') + '" data-favorite="' + venue.id +
    '" aria-pressed="' + saved + '" title="' + (saved ? "取消收藏" : "收藏会议") + '" aria-label="' +
    (saved ? "取消收藏 " : "收藏 ") + escapeHTML(venue.name) + '">' + icon("bookmark") + "</button>";
}

function rowDate(row, now) {
  const {edition, event} = row;
  if (state.view === "schedule") {
    const label = edition.range ? new Date(edition.range.start).toISOString().slice(0, 10) : edition.meeting;
    return {label, caption: edition.year + " 届", tip: edition.meeting};
  }
  if (!event) return {label: "暂无日期", missing: true, caption: edition ? edition.year + " 届" : ""};
  if (event.at === null) return {label: event.raw.slice(0, 10), caption: "原始日期", tip: event.raw};
  const delta = event.at - now;
  const remaining = delta < 0 ? "已截止" : delta < 86400000 ? "不足 1 天" : Math.ceil(delta / 86400000) + " 天后";
  return {label: dateData.beijingText(event.at).slice(0, 10), caption: (event.kind === "abstract" ? "摘要 · " : "") + remaining, urgent: delta >= 0 && delta < 7 * 86400000};
}

function renderRows(rows, now) {
  const container = el("rows");
  if (!rows.length) {
    const empty = state.view === "saved" && !favorites.size
      ? ["还没有收藏", "点击会议旁的书签，把会议加入收藏。"]
      : ["没有符合条件的会议", "可以更改搜索关键词、领域、等级或年份。"];
    container.innerHTML = '<div class="empty">' + icon(state.view === "saved" ? "bookmark" : "search") +
      "<strong>" + empty[0] + "</strong><p>" + empty[1] + "</p></div>";
    return;
  }

  container.innerHTML = rows.map(row => {
    const {venue} = row;
    const date = rowDate(row, now);
    const active = venue.id === state.selected;
    const field = fieldByID.get(venue.field);
    const label = row.edition?.year ? venue.name + " " + row.edition.year : venue.name;
    return '<div class="row-wrap"><button type="button" class="row' + (active ? " selected" : "") +
      '" data-venue="' + venue.id + '" aria-pressed="' + active + '" aria-controls="detail">' +
      '<span><span class="row-title" title="' + escapeHTML(venue.full) + '">' + escapeHTML(label) +
      '</span><span class="row-field" title="' + escapeHTML(field.name) + '">' + escapeHTML(field.short) + "</span></span>" +
      rankBadge(venue.rank) + '<span><span class="row-date' + (date.missing ? " missing" : "") + '" title="' +
      escapeHTML(date.tip || date.label) + '">' + escapeHTML(date.label) + '</span><span class="row-caption' +
      (date.urgent ? " urgent" : "") + '">' + escapeHTML(date.caption) + "</span></span><span></span></button>" +
      favoriteButton(venue, true) + "</div>";
  }).join("");
}

function linkButton(url, label, primary = false) {
  const safe = dateData.safeLink(url);
  return safe ? '<a class="button' + (primary ? " primary" : "") + '" href="' + escapeHTML(safe) +
    '" target="_blank" rel="noopener">' + label + " " + icon("external") + "</a>" : "";
}

function deadlineCard(event) {
  const converted = event.at !== null ? '<time datetime="' + new Date(event.at).toISOString() + '">' +
    escapeHTML(dateData.beijingText(event.at)) + " 北京时间</time>" : "";
  const raw = escapeHTML(event.raw + (event.zone ? " " + event.zone : " · 时区未注明"));
  const rawLine = converted ? "<small>原始时间 " + raw + "</small>" : "<time>" + raw + "</time>";
  const link = dateData.safeLink(event.url);
  const round = escapeHTML(event.round ? " · " + event.round : "");
  return '<div class="deadline"><span class="deadline-label">' + kindNames[event.kind] + round +
    (link ? '<a class="round-link" href="' + escapeHTML(link) + '" target="_blank" rel="noopener" aria-label="打开该轮次网站"> ' +
      icon("external") + "</a>" : "") + "</span>" + converted + rawLine + "</div>";
}

function fact(iconName, label, value) {
  return '<div class="fact">' + icon(iconName) + "<div><strong>" + label + "</strong>" + escapeHTML(value) + "</div></div>";
}

function renderDetail(row, reset = false) {
  const pane = el("detail");
  if (!row) {
    pane.innerHTML = '<div class="empty">' + icon("calendar") + "<strong>会议详情</strong><p>从左侧选择会议查看会期和投稿日期。</p></div>";
    return;
  }
  const venue = row.venue;
  const field = fieldByID.get(venue.field);
  const records = state.data.get(venue.id) || [];
  const year = state.editionYear || row.edition?.year || Number(state.year) || null;
  const edition = records.find(record => record.year === year);
  const years = [...new Set(year ? [year, ...records.map(record => record.year)] : records.map(record => record.year))].sort((a, b) => b - a);
  const yearControl = years.length ? '<select id="edition-year" aria-label="查看其他届次">' + years.map(value =>
    '<option value="' + value + '"' + (value === year ? " selected" : "") + ">" + value + " 届</option>").join("") + "</select>" : "";
  const timeline = edition?.timeline || [];

  pane.innerHTML =
    '<div class="detail-top"><div class="detail-label"><span>会议详情</span>' + favoriteButton(venue, false) +
    '</div><div class="detail-title"><h2>' + escapeHTML(venue.name) + "</h2>" + rankBadge(venue.rank) +
    '</div><p class="detail-full">' + escapeHTML(venue.full) + '</p><span class="field-tag">' + icon(field.icon) +
    escapeHTML(field.name) + '</span></div><div class="detail-body"><div class="detail-year"><h3>会议信息</h3>' + yearControl +
    "</div>" + fact("calendar", "会期", edition?.meeting || "暂无会期数据") +
    fact("pin", "地点", edition?.place || "暂无地点数据") +
    '<section class="timeline"><h3>投稿时间线</h3>' +
    (timeline.length ? '<div class="deadline-list">' + timeline.map(deadlineCard).join("") + "</div>" :
      '<p class="date-note">该届暂无投稿日期数据。</p>') +
    '<p class="date-note">日期来自 CCF Deadlines，投稿前请核对当届官网。</p></section>' +
    '<div class="links">' + linkButton(edition?.url, "当届官网", true) +
    linkButton(venue.link, "目录链接") + "</div></div>";

  if (reset) pane.scrollTop = 0;
}

function option(value, label) {
  return '<option value="' + value + '">' + label + "</option>";
}

function renderControls() {
  const yearList = [...new Set([...state.data.values()].flatMap(records => records.map(edition => edition.year)))].sort((a, b) => b - a);
  const year = el("year");
  if (state.year && !yearList.includes(Number(state.year))) state.year = "";
  year.innerHTML = option("", state.view === "schedule" ? "即将举办" : "全部年份") + yearList.map(value => option(value, value + " 年")).join("");
  year.value = state.year;
  el("sort").innerHTML = option("date", state.view === "schedule" ? "按会期" : "按截稿") + option("name", "按简称") + option("rank", "按等级");
  el("sort").value = state.sort;

  for (const button of el("rank").querySelectorAll("button")) {
    const selected = button.dataset.rank === state.rank;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", selected);
  }
}

let visibleRows = [];
function render(reset = false) {
  const view = views.find(view => view.id === state.view);
  const field = fieldByID.get(state.field);
  const now = Date.now();
  renderControls();
  const rows = filteredRows(now);
  const previous = state.selected;
  if (!rows.some(row => row.venue.id === state.selected)) {
    state.selected = rows[0]?.venue.id || "";
    state.editionYear = null;
  }
  visibleRows = rows;
  renderNav();
  el("title").textContent = field?.short || view.label;
  el("breadcrumb").textContent = field?.short || view.label;
  el("subtitle").textContent = field
    ? field.name + " · " + allFieldCounts.get(field.id) + " 个会议"
    : state.view === "saved" ? "已收藏 " + favorites.size + " 个会议"
    : state.view === "schedule" ? "查看已收录的会议日期与举办地点"
    : venues.length + " 个国际学术会议 · " + fields.length + " 个研究领域";
  el("list-heading").textContent = field?.short || (state.view === "all" ? "全部会议" : view.label);
  el("date-column").textContent = state.view === "schedule" ? "会议开始" : "投稿截止 · 北京";
  el("result-count").textContent = rows.length + " 个会议";
  el("snapshot-date").textContent = "日期数据 " + state.dateStamp;
  el("about-snapshot").textContent = "当前日期数据更新于 " + state.dateStamp + "，覆盖 " + state.data.size + " 个目录会议的部分届次。";
  renderRows(rows, now);
  renderDetail(rows.find(row => row.venue.id === state.selected), reset || previous !== state.selected);
}

function selectRow(row) {
  const old = el("rows").querySelector(".row.selected");
  if (old) {
    old.classList.remove("selected");
    old.setAttribute("aria-pressed", "false");
  }
  row.classList.add("selected");
  row.setAttribute("aria-pressed", "true");
  state.selected = row.dataset.venue;
  state.editionYear = null;
  renderDetail(visibleRows.find(record => record.venue.id === state.selected), true);
}

let notification;
function toast(message) {
  clearTimeout(notification);
  el("toast").textContent = message;
  el("toast").classList.add("visible");
  notification = setTimeout(() => el("toast").classList.remove("visible"), 4200);
}

window.applyDateFeed = (xml, dateStamp) => {
  try {
    const dates = dateData.parseFeed(xml, venues);
    if (dates.size < 250 || dates.size < state.data.size * 0.85 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dateStamp) || dateStamp < state.dateStamp) return false;
    state.data = dates;
    state.dateStamp = dateStamp;
    render(true);
    return true;
  } catch {
    return false;
  }
};

window.dateRefreshFinished = message => {
  el("refresh").disabled = false;
  toast(message);
};

window.restoreFavorites = list => {
  favorites.clear();
  for (const id of list) {
    if (venueByID.has(id)) favorites.add(id);
  }
  render();
};

const bridge = window.webkit?.messageHandlers?.desktop;

document.querySelectorAll("[data-icon]").forEach(node => { node.innerHTML = icon(node.dataset.icon); });
el("rank").innerHTML = [["", "全部"], ["A", "A 类"], ["B", "B 类"], ["C", "C 类"]].map(([rank, label]) =>
  '<button type="button" data-rank="' + rank + '"' + (rank ? ' title="' + rankCounts.get(rank) + ' 个会议"' : "") +
  ' aria-pressed="false">' + label + "</button>").join("");

document.addEventListener("click", event => {
  const target = event.target.closest("button");
  if (!target) return;
  const {venue, favorite, view, field, rank} = target.dataset;
  if (venue) {
    selectRow(target);
  } else if (favorite) {
    const saved = favorites.has(favorite);
    if (saved) favorites.delete(favorite);
    else favorites.add(favorite);
    const list = [...favorites];
    try { localStorage.setItem("ccf-favorites", JSON.stringify(list)); } catch {}
    bridge?.postMessage({action: "saveFavorites", list});
    render();
    const replacement = target.classList.contains("row-fav") ? el("rows") : el("detail");
    replacement.querySelector('[data-favorite="' + favorite + '"]')?.focus({preventScroll: true});
  } else if (view || field) {
    state.view = view || "all";
    state.field = field || "";
    state.selected = "";
    state.editionYear = null;
    render(true);
    window.scrollTo(0, 0);
    document.querySelector(view ? '[data-view="' + view + '"]' : '[data-field="' + field + '"]')?.focus({preventScroll: true});
  } else if (rank !== undefined) {
    state.rank = rank;
    render();
  }
});

el("search").addEventListener("input", event => {
  state.query = event.target.value;
  render();
  if (window.scrollY) window.scrollTo(0, 0);
});

el("year").addEventListener("change", event => {
  state.year = event.target.value;
  state.editionYear = null;
  render(true);
});

el("sort").addEventListener("change", event => {
  state.sort = event.target.value;
  render();
});

el("detail").addEventListener("change", event => {
  if (event.target.id === "edition-year") {
    state.editionYear = Number(event.target.value);
    renderDetail(visibleRows.find(row => row.venue.id === state.selected), true);
    el("edition-year")?.focus({preventScroll: true});
  }
});

el("sources").addEventListener("click", () => el("data-dialog").showModal());
el("refresh").addEventListener("click", () => {
  if (bridge) {
    el("refresh").disabled = true;
    bridge.postMessage({action: "refresh"});
  } else {
    toast("请在桌面程序中更新日期。");
  }
});

document.addEventListener("keydown", event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    if (el("data-dialog").open) return;
    event.preventDefault();
    el("search").focus();
    el("search").select();
  }
});
window.addEventListener("focus", () => render());
setInterval(() => { if (document.hasFocus()) render(); }, 5 * 60 * 1000);
render(true);
