"use strict";

const dateData = (() => {
  const normalize = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const pacific = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
  const beijing = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });

  function safeLink(value) {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  function dblpKey(value) {
    const url = safeLink(value);
    if (!url) return "";
    const parsed = new URL(url);
    if (!/^dblp(?:\d*\.uni-trier\.de|\.org)$/.test(parsed.hostname)) return "";
    return parsed.pathname.match(/^\/db\/((?:conf|journals|series)\/[^/]+)/i)?.[1].toLowerCase() || "";
  }

  function asUTC(parts) {
    const [year, month, day, hour, minute, second] = parts;
    const value = Date.UTC(year, month - 1, day, hour, minute, second);
    const date = new Date(value);
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day && date.getUTCHours() === hour &&
      date.getUTCMinutes() === minute && date.getUTCSeconds() === second ? value : null;
  }

  function deadlineInstant(raw, zone) {
    const match = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(raw);
    if (!match) return null;
    const stamp = asUTC(match.slice(1).map(Number));
    if (stamp === null) return null;
    if (zone === "AoE") return stamp + 12 * 3600000;
    if (zone === "UTC") return stamp;
    if (zone === "PT") {
      let candidate = stamp + 8 * 3600000;
      for (let i = 0; i < 3; i++) {
        const parts = Object.fromEntries(pacific.formatToParts(candidate).map(part => [part.type, Number(part.value)]));
        const local = asUTC([parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second]);
        if (local === stamp) return candidate;
        candidate += stamp - local;
      }
      return null;
    }
    const offset = /^UTC([+-])(\d{1,2})(?::(\d\d))?$/.exec(zone);
    if (!offset || +offset[2] > 14 || +(offset[3] || 0) > 59) return null;
    return stamp - (offset[1] === "+" ? 1 : -1) * (+offset[2] * 60 + +(offset[3] || 0)) * 60000;
  }

  function dateRange(raw, year) {
    const matches = /\b([a-z]{3,9})\.?\s+(\d{1,2})(?!\d)(?:\s*[-–—]\s*(?:([a-z]{3,9})\.?\s+)?(\d{1,2})(?!\d))?/i.exec(raw);
    if (!matches) return null;
    const [, fromMonth, fromDay, toMonth, toDay] = matches;
    const startMonth = months.indexOf(fromMonth.slice(0, 3).toLowerCase()) + 1;
    const endMonth = toMonth ? months.indexOf(toMonth.slice(0, 3).toLowerCase()) + 1 : startMonth;
    const writtenYear = Number(raw.match(/\b(?:19|20)\d\d\b/)?.[0] || year);
    const start = asUTC([writtenYear, startMonth, +fromDay, 0, 0, 0]);
    const end = asUTC([writtenYear + (endMonth < startMonth ? 1 : 0), endMonth, +(toDay || fromDay), 0, 0, 0]);
    if (start === null || end === null || end < start) return null;
    return {start, end};
  }

  function parseFeed(xml, venues) {
    const document = new DOMParser().parseFromString(xml, "application/xml");
    if (document.querySelector("parsererror") || document.documentElement.localName !== "rss") {
      throw new Error("Unexpected date feed");
    }
    const names = venues.map(venue => ({
      venue, names: [venue.name, ...venue.aliases].map(normalize), paths: [venue.dblp, ...venue.alternate].filter(Boolean)
    }));
    const groups = new Map();
    for (const item of document.querySelectorAll("channel > item")) {
      const value = tag => item.querySelector(tag)?.textContent.trim() || "";
      const guid = /^(.*)-(\d{4})-(abstract|deadline|decision|rebuttal)-(.*?)@ccfddl\.com$/.exec(value("guid"));
      if (!guid) continue;
      const [, name, yearText, kind, stamp] = guid;
      const year = Number(yearText);
      if (year < 1990 || year > 2100) continue;
      const description = value("description");
      const line = prefix => description.split("\n").find(text => text.startsWith(prefix))?.slice(prefix.length).trim() || "";
      const feedField = value("category");
      const nameKey = normalize(name);
      const path = dblpKey(line("DBLP:"));
      const exactPath = path ? names.filter(entry => entry.paths.includes(path)) : [];
      let match;
      if (exactPath.length === 1) {
        match = exactPath[0];
      } else {
        const candidates = (exactPath.length ? exactPath : names).filter(entry => entry.names.includes(nameKey));
        if (candidates.length === 1) match = candidates[0];
        if (candidates.length > 1) {
          const matchingField = candidates.filter(entry => entry.venue.field === feedField);
          if (matchingField.length === 1) match = matchingField[0];
        }
      }
      if (!match) continue;

      const key = match.venue.id + "/" + year;
      const meeting = line("Date:");
      const place = line("Location:");
      const url = safeLink(value("link"));
      if (!groups.has(key)) groups.set(key, {venue: match.venue.id, year, meeting: "", place: "", url: "", timeline: []});
      const edition = groups.get(key);
      if (meeting && !/^tbd$|^n\/a$/i.test(meeting)) edition.meeting ||= meeting;
      if (place && !/^tbd$|^n\/a$/i.test(place)) edition.place ||= place;
      if (url) edition.url ||= url;

      const declared = /^Deadline \(([^)]+)\):\s*(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/m.exec(description);
      const zone = declared?.[1] || "";
      const raw = declared?.[2] || stamp;
      const round = /\[([^\]]+)\]\s*$/.exec(value("title"))?.[1] || "";
      const at = deadlineInstant(raw, zone);
      if (/^\d{4}-\d\d-\d\d /.test(raw) &&
          !edition.timeline.some(event => event.kind === kind && event.round === round && event.raw === raw && event.zone === zone)) {
        edition.timeline.push({kind, raw, zone, at, round, url});
      }
    }

    const editions = new Map();
    for (const edition of groups.values()) {
      edition.range = dateRange(edition.meeting, edition.year);
      edition.timeline.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.raw.localeCompare(b.raw));
      if (!editions.has(edition.venue)) editions.set(edition.venue, []);
      editions.get(edition.venue).push(edition);
    }
    for (const records of editions.values()) records.sort((a, b) => b.year - a.year);
    return editions;
  }

  function beijingText(value) {
    if (value === null) return "";
    const parts = Object.fromEntries(beijing.formatToParts(value).map(part => [part.type, part.value]));
    return [parts.year, parts.month, parts.day].join("-") + " " + parts.hour + ":" + parts.minute;
  }

  return { normalize, safeLink, parseFeed, deadlineInstant, dateRange, beijingText };
})();
