/* Shared helpers, used by the site and the admin page.
   MixLink: turns a normal Mixcloud link into an embeddable player.
   Tracks:  reads tracklists ("03:25 Artist - Title"), formats them, and builds the artist archive.
   (Mixcloud's own widget script defines a global called "Mixcloud", so ours is called MixLink.) */
window.MixLink = {
  path: function (url) {
    try {
      var raw = String(url).trim();
      // Accept pasted embed code or the player-widget link: pull the show path out of feed=...
      var feed = raw.match(/feed=([^&"'\s>]+)/);
      if (feed) {
        var fp = decodeURIComponent(feed[1]).split("/").filter(Boolean);
        return fp.length >= 2 ? "/" + fp[0] + "/" + fp[1] + "/" : null;
      }
      var u = new URL(raw);
      if (!/(^|\.)mixcloud\.com$/.test(u.hostname)) return null;
      var parts = u.pathname.split("/").filter(Boolean);
      if (parts.length < 2) return null;
      return "/" + parts[0] + "/" + parts[1] + "/";
    } catch (e) { return null; }
  },
  valid: function (url) { return !!this.path(url); },
  embedSrc: function (url, opts) {
    var p = this.path(url);
    if (!p) return null;
    return "https://player-widget.mixcloud.com/widget/iframe/?hide_cover=1&light=1" + (opts && opts.mini ? "&mini=1" : "") +
      "&feed=" + encodeURIComponent(p);
  },
  link: function (url) {
    var p = this.path(url);
    return p ? "https://www.mixcloud.com" + p : null;
  }
};

window.Tracks = (function () {
  // A leading time such as 03:25, 3:25 or 1:02:03, optionally in brackets and followed by a dash.
  var TIME = /^\s*[\[(]?\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s*[\])]?\s*(?:[-\u2013\u2014:.)]\s+|\s+)?/;

  function toSeconds(t) {
    if (typeof t === "number") return isFinite(t) && t >= 0 ? Math.floor(t) : null;
    var m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(String(t == null ? "" : t).trim());
    if (!m) return null;
    var h = m[1] ? +m[1] : 0, mi = +m[2], s = +m[3];
    if (s > 59 || (m[1] && mi > 59)) return null;
    return h * 3600 + mi * 60 + s;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? h + ":" + pad(m) + ":" + pad(s) : pad(m) + ":" + pad(s);
  }
  function safeUrl(u) {
    try { var x = new URL(String(u).trim()); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; }
  }

  /* One line of text -> { time, artist, title, new, link } (or null for a blank line). */
  function parseLine(line) {
    var s = String(line == null ? "" : line).trim();
    if (!s) return null;
    var out = {}, m;
    m = /\s*\|\s*(https?:\/\/\S+)\s*$/i.exec(s);
    if (m) { out.link = m[1]; s = s.slice(0, m.index).trim(); }
    m = /\s*[\[(]new[\])]\s*$/i.exec(s);
    if (m) { out.isNew = true; s = s.slice(0, m.index).trim(); }
    m = TIME.exec(s);
    var sec = m ? toSeconds(m[1]) : null;
    if (m && sec !== null) { out.time = fmt(sec); s = s.slice(m[0].length).trim(); }
    else s = s.replace(/^\s*\d{1,3}\s*[.)]\s+/, "").trim();      // old-style list numbers: "1. " or "01) "
    var split = /^(.*?)\s[-\u2013\u2014]\s(.+)$/.exec(s);
    out.artist = split ? split[1].trim() : "";
    out.title = split ? split[2].trim() : s;
    return out;
  }

  /* Anything stored in episodes.json (text lines or objects) -> clean track objects with .sec (or null). */
  function normalise(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (item) {
      var t = typeof item === "string" ? parseLine(item) : (item && typeof item === "object" ? item : null);
      if (!t) return;
      var sec = toSeconds(t.time);
      var title = String(t.title == null ? "" : t.title).trim(), artist = String(t.artist == null ? "" : t.artist).trim();
      if (!title && !artist) return;
      var tr = { sec: sec, time: sec === null ? "" : fmt(sec), artist: artist, title: title };
      if (t.isNew || t.new === true) tr.isNew = true;
      var link = t.link ? safeUrl(t.link) : null;
      if (link) tr.link = link;
      out.push(tr);
    });
    return out;
  }

  /* Whole textarea -> { tracks, warnings } for the admin page. */
  function parseText(text) {
    var lines = String(text || "").split(/\r?\n/), tracks = [], warnings = [], last = -1, untimed = 0;
    lines.forEach(function (l, i) {
      var t = parseLine(l); if (!t) return;
      tracks.push(t);
      var n = tracks.length, sec = toSeconds(t.time);
      if (!t.artist) warnings.push("Track " + n + " has no \" - \" between artist and title, so it won't appear in the artist archive.");
      if (sec === null) untimed++;
      else { if (sec < last) warnings.push("Track " + n + " starts earlier (" + t.time + ") than the one before it."); last = sec; }
    });
    if (untimed && untimed < tracks.length) warnings.push(untimed + " of " + tracks.length + " tracks have no start time, so they can't jump the player.");
    return { tracks: tracks, warnings: warnings, timed: tracks.length - untimed };
  }
  function toJson(t) {
    var o = {};
    if (t.time) o.time = t.time;
    o.artist = t.artist; o.title = t.title;
    if (t.isNew) o.new = true;
    if (t.link) o.link = t.link;
    return o;
  }
  function toLine(t) {
    return (t.time ? t.time + " " : "") + (t.artist ? t.artist + " - " : "") + t.title + (t.isNew ? " [new]" : "") + (t.link ? " | " + t.link : "");
  }

  /* ---------- artist archive ---------- */
  var FEAT = /^(.*?)\s+(?:ft\.?|feat\.?|featuring)\s+(.+)$/i;
  function splitArtist(a) { var m = FEAT.exec(a); return m ? { main: m[1].trim(), feat: m[2].trim() } : { main: a.trim(), feat: "" }; }
  function artistKey(name) {
    var k = String(name).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[\u2018\u2019`\u00b4]/g, "'").replace(/&/g, " and ").replace(/^the\s+/, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return k || String(name).trim().toLowerCase();
  }
  function letterOf(key) { var c = key.charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : "#"; }

  /* episodes (each with .tracks) -> [{ name, key, letter, plays:[{ ep, n, track }] }], A to Z. */
  function buildArtistIndex(episodes) {
    var map = {};
    episodes.forEach(function (ep) {
      (ep.tracks || []).forEach(function (tr, i) {
        if (!tr.artist) return;
        var main = splitArtist(tr.artist).main; if (!main) return;
        var key = artistKey(main), a = map[key] || (map[key] = { key: key, names: {}, order: [], plays: [] });
        if (!a.names[main]) { a.names[main] = 0; a.order.push(main); }
        a.names[main]++;
        a.plays.push({ ep: ep, n: i + 1, track: tr });
      });
    });
    var list = Object.keys(map).map(function (k) {
      var a = map[k], best = a.order[0];
      a.order.forEach(function (n) { if (a.names[n] > a.names[best]) best = n; });
      a.plays.sort(function (x, y) {
        return (y.ep.date || "").localeCompare(x.ep.date || "") || (y.ep.number || 0) - (x.ep.number || 0) || x.n - y.n;
      });
      return { name: best, key: k, letter: letterOf(k), plays: a.plays };
    });
    list.sort(function (a, b) { return a.key.localeCompare(b.key, "en", { sensitivity: "base", numeric: true }); });
    return list;
  }

  return { toSeconds: toSeconds, fmt: fmt, safeUrl: safeUrl, parseLine: parseLine, parseText: parseText,
    normalise: normalise, toJson: toJson, toLine: toLine, splitArtist: splitArtist, artistKey: artistKey, buildArtistIndex: buildArtistIndex };
})();
