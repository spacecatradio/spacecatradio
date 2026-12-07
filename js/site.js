(function () {
  var S = window.SITE, M = window.MixLink, T = window.Tracks;
  var $ = function (s) { return document.querySelector(s); };
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) {
      if (k === "class") e.className = attrs[k];
      else if (k === "text") e.textContent = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { e.append(c); });
    return e;
  }
  var page = document.body.getAttribute("data-page") || "home";
  var titles = { home: "Home", episodes: "Episodes", artists: "Artists", about: "About", contact: "Contact", subscribe: "Subscribe" };
  setTitle();

  /* ---------- header ---------- */
  function buildHeader() {
    var h = $("#site-header"); if (!h) return;
    var logo = el("a", { href: "index.html", class: "logo", "aria-label": S.name + " home" });
    if (S.logoImage) logo.append(el("img", { src: S.logoImage, alt: S.name }));
    else logo.append(el("span", { class: "logo-text", text: S.name }));
    var nav = el("ul", { class: "nav" });
    [["index.html", "Home", "home"], ["episodes.html", "Episodes", "episodes"], ["artists.html", "Artists", "artists"],
     ["about.html", "About", "about"], ["contact.html", "Contact", "contact"], ["subscribe.html", "Subscribe", "subscribe"]].forEach(function (n) {
      nav.append(el("li", {}, [el("a", { href: n[0], text: n[1], "data-page": n[2] })]));
    });
    h.className = "wrap masthead";
    h.append(logo, el("p", { class: "tagline", text: S.tagline }), nav);
    updateNav();
  }
  function updateNav() {
    Array.prototype.forEach.call(document.querySelectorAll(".nav a"), function (a) {
      if (a.getAttribute("data-page") === page) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  function setTitle() { document.title = (page === "home" ? S.name : (titles[page] || "") + " | " + S.name); }

  /* ---------- footer ---------- */
  function buildFooter() {
    var f = $("#site-footer"); if (!f) return;
    f.className = "wrap foot";
    f.append(el("div", {}, [document.createTextNode("\u00A9 " + new Date().getFullYear() + " " + S.name + " \u2022 "),
      el("a", { href: "mailto:" + S.email, text: S.email })]));
  }

  /* ---------- episodes ---------- */
  function fmtDate(d) {
    var x = new Date(d + "T12:00:00");
    return isNaN(x) ? d : x.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  }
  function loadEpisodes() {
    return fetch("episodes.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) {
      var list = Array.isArray(d) ? d : (d.episodes || []);
      list.forEach(function (ep) { ep.tracks = T.normalise(ep.tracklist); });
      return list.slice().sort(function (a, b) { return (b.date || "").localeCompare(a.date || "") || (b.number || 0) - (a.number || 0); });
    });
  }

  /* Mixcloud's widget script is only fetched when the first episode is played. */
  var apiPromise = null;
  function loadApi() {
    if (apiPromise) return apiPromise;
    apiPromise = new Promise(function (resolve, reject) {
      if (window.Mixcloud && window.Mixcloud.PlayerWidget) return resolve(window.Mixcloud);
      var s = document.createElement("script");
      s.src = "https://widget.mixcloud.com/media/js/widgetApi.js";
      s.onload = function () { window.Mixcloud && window.Mixcloud.PlayerWidget ? resolve(window.Mixcloud) : reject(new Error("no api")); };
      s.onerror = function () { reject(new Error("load failed")); };
      document.head.appendChild(s);
    });
    return apiPromise;
  }

  /* ---------- the player bar ----------
     One player lives at the bottom of the screen, outside the part of the page that changes,
     so it keeps playing as you move around the site. Cards on the pages just tell it what to play. */
  var dock = { el: null, key: null, ep: null, widget: null, tok: 0, started: false, playing: false, pending: null, wantPlay: false,
    dragging: false, idx: -1, ctrls: [], hintTimer: null, frameBox: null, bar: null, playBtn: null, range: null, cur: null, dur: null, now: null, status: null };

  function dockSetStatus(t) { dock.status.textContent = t || ""; }
  function dockSetPlaying(p) {
    dock.playing = p;
    dock.playBtn.textContent = p ? "\u275A\u275A Pause" : "\u25B6 Play";
    dock.playBtn.setAttribute("aria-label", p ? "Pause" : "Play");
    refreshCtrls();
  }
  function dockNow() {
    var t = dock.idx >= 0 && dock.ep && dock.ep.tracks[dock.idx];
    var name = dock.ep ? (dock.ep.number ? "Episode " + dock.ep.number + ": " : "") + dock.ep.title : "";
    dock.now.textContent = t ? name + " \u00B7 " + (t.artist ? t.artist + " \u2014 " : "") + t.title : name;
  }
  function refreshCtrls() {
    dock.ctrls.forEach(function (c) {
      var mine = c.key === dock.key;
      c.ctrl.setCurrent(mine ? dock.idx : -1);
      c.ctrl.setPlaying(mine && dock.playing);
    });
  }
  function bindCtrl(key, ctrl) {
    dock.ctrls.push({ key: key, ctrl: ctrl });
    ctrl.setCurrent(key === dock.key ? dock.idx : -1);
    ctrl.setPlaying(key === dock.key && dock.playing);
  }
  function setDockPadding() {
    var h = dock.el && !dock.el.hidden ? dock.el.offsetHeight : 0;
    document.documentElement.style.setProperty("--dock-h", h + "px");
    document.body.classList.toggle("has-dock", !!h);
  }
  function trackAt(pos) {
    var idx = -1;
    ((dock.ep && dock.ep.tracks) || []).forEach(function (t, i) { if (t.sec !== null && t.sec <= pos + 0.5) idx = i; });
    return idx;
  }
  function doSeek(retry) {
    var sec = dock.pending, w = dock.widget, tok = dock.tok; if (sec === null || !w) return;
    dock.pending = null; clearTimeout(dock.hintTimer);
    Promise.resolve(w.seek(sec)).then(function (ok) {
      if (tok !== dock.tok) return;
      if (ok === false) { dockSetStatus("Mixcloud wouldn\u2019t jump there. Try the bar in the player instead."); return; }
      dockSetStatus("");
      Promise.resolve(w.getIsPaused()).then(function (p) { if (p && tok === dock.tok) w.play(); });
      if (!retry) setTimeout(function () {                      // the widget can ignore a seek made too early, so check once
        if (tok !== dock.tok) return;
        Promise.resolve(w.getPosition()).then(function (pos) { if (tok === dock.tok && Math.abs(pos - sec) > 5) { dock.pending = sec; doSeek(true); } });
      }, 900);
    }, function () { if (tok === dock.tok) dockSetStatus("That jump didn\u2019t work. Try the bar in the player instead."); });
  }
  function armHint() {
    clearTimeout(dock.hintTimer);
    var tok = dock.tok;
    dock.hintTimer = setTimeout(function () {
      if (tok === dock.tok && dock.pending !== null && !dock.started) dockSetStatus("Press play on the player to start" + (dock.pending ? ". It will jump to " + T.fmt(dock.pending) + "." : "."));
    }, 2500);
  }
  function onProgress(pos, d) {
    dock.started = true;
    if (d) { dock.range.max = String(Math.floor(d)); dock.dur.textContent = T.fmt(d); }
    if (!dock.dragging) { dock.range.value = String(Math.floor(pos)); dock.cur.textContent = T.fmt(pos); }
    var i = trackAt(pos);
    if (i !== dock.idx) { dock.idx = i; dockNow(); refreshCtrls(); }
  }
  function ensureDock() {
    if (dock.el) return;
    dock.frameBox = el("div", { class: "dock-frame" });
    dock.playBtn = el("button", { class: "pbtn", type: "button", text: "\u25B6 Play", "aria-label": "Play" });
    dock.cur = el("span", { class: "ptime", text: "00:00" }); dock.dur = el("span", { class: "ptime", text: "--:--" });
    dock.range = el("input", { class: "prange", type: "range", min: "0", max: "100", step: "1", value: "0", "aria-label": "Position in the show" });
    var closeBtn = el("button", { class: "dclose", type: "button", text: "\u2715", title: "Close player", "aria-label": "Close player" });
    dock.bar = el("div", { class: "pbar", hidden: "" }, [dock.playBtn, dock.cur, dock.range, dock.dur, closeBtn]);
    dock.now = el("p", { class: "pnow" }); dock.status = el("p", { class: "note pstatus", role: "status" });
    dock.el = el("div", { id: "dock", class: "dock", role: "region", "aria-label": "Audio player", hidden: "" }, [dock.frameBox, dock.bar, dock.now, dock.status]);
    document.body.append(dock.el);
    dock.playBtn.addEventListener("click", function () {
      if (!dock.widget) return;
      if (dock.playing) dock.widget.pause(); else { dock.wantPlay = false; dock.widget.play(); }
    });
    dock.range.addEventListener("input", function () { dock.dragging = true; dock.cur.textContent = T.fmt(+dock.range.value); });
    dock.range.addEventListener("change", function () { dock.dragging = false; dock.pending = +dock.range.value; dock.started = true; doSeek(); });
    closeBtn.addEventListener("click", closeDock);
    if (window.ResizeObserver) new ResizeObserver(setDockPadding).observe(dock.el);
  }
  function closeDock() {
    dock.tok++; clearTimeout(dock.hintTimer);
    dock.frameBox.textContent = ""; dock.el.hidden = true; dock.bar.hidden = true;
    dock.key = null; dock.ep = null; dock.widget = null; dock.started = false; dock.playing = false; dock.pending = null; dock.idx = -1;
    dockSetStatus(""); setDockPadding(); refreshCtrls();
  }
  /* Play an episode in the bar, optionally from a given second. Same episode already loaded: just jump. */
  function dockPlay(ep, startSec) {
    var key = M.path(ep.mixcloud), src = M.embedSrc(ep.mixcloud, { mini: true }); if (!key || !src) return;
    ensureDock();
    if (dock.key === key && dock.widget) {
      if (startSec === null || startSec === undefined) { if (dock.playing) dock.widget.pause(); else dock.widget.play(); return; }
      dock.pending = startSec; dockSetStatus("");
      if (dock.started) doSeek(); else { dock.widget.play(); armHint(); }
      return;
    }
    var tok = ++dock.tok;
    clearTimeout(dock.hintTimer);
    dock.key = key; dock.ep = ep; dock.widget = null; dock.started = false; dock.playing = false; dock.idx = -1;
    dock.pending = (startSec === undefined) ? null : startSec; dock.wantPlay = true;
    dock.range.value = "0"; dock.cur.textContent = "00:00"; dock.dur.textContent = "--:--"; dock.bar.hidden = true;
    dock.playBtn.textContent = "\u25B6 Play"; dockSetStatus(""); dockNow();
    var iframe = el("iframe", { src: src, title: "Mixcloud player: " + ep.title, allow: "autoplay" });
    dock.frameBox.textContent = ""; dock.frameBox.append(iframe);
    dock.el.hidden = false; setDockPadding(); refreshCtrls();
    loadApi().then(function (MC) {
      if (tok !== dock.tok) return;
      var w = MC.PlayerWidget(iframe); dock.widget = w;
      return w.ready.then(function () {
        if (tok !== dock.tok) return;
        var live = function (f) { return function () { if (tok === dock.tok) return f.apply(null, arguments); }; };
        w.events.progress.on(live(onProgress));
        w.events.play.on(live(function () { dock.started = true; dockSetPlaying(true); if (dock.pending !== null) doSeek(); }));
        w.events.pause.on(live(function () { dockSetPlaying(false); }));
        w.events.ended.on(live(function () { dockSetPlaying(false); }));
        w.events.error.on(live(function () { dockSetStatus("The player reported a problem. Try the card\u2019s \u201COpen on Mixcloud\u201D link."); }));
        dock.bar.hidden = false; setDockPadding();
        Promise.resolve(w.getDuration()).then(function (d) { if (d && tok === dock.tok) { dock.range.max = String(Math.floor(d)); dock.dur.textContent = T.fmt(d); } });
        if (dock.wantPlay) { dock.wantPlay = false; w.play(); armHint(); }
      });
    }).catch(function () { /* custom controls are optional: the Mixcloud player itself still works */ });
  }

  /* One controller per episode card: the tracklist asks it to jump, the player bar reports where we are. */
  function makeCtrl(ep) {
    return { lis: [], current: -1, seekTo: function (sec) { dockPlay(ep, sec); }, setPlaying: function () {},
      setCurrent: function (i) {
        if (i === this.current) return;
        this.current = i;
        this.lis.forEach(function (li, n) { li.classList.toggle("now", n === i); });
      } };
  }
  function playBlock(ep, ctrl) {
    var box = el("div", { class: "player" }), key = M.path(ep.mixcloud);
    if (!key) { box.append(el("p", { class: "note", text: "Player unavailable." })); return box; }
    var b = el("button", { class: "player-load", type: "button" });
    ctrl.setPlaying = function (p) { b.textContent = p ? "\u275A\u275A Pause" : (dock.key === key ? "\u25B6 Resume" : "\u25B6 Play this episode"); };
    b.textContent = "\u25B6 Play this episode";
    b.addEventListener("click", function () { dockPlay(ep, dock.key === key ? null : undefined); });
    box.append(b, el("p", { class: "note" }, [el("a", { href: M.link(ep.mixcloud), target: "_blank", rel: "noopener", text: "Open on Mixcloud" })]));
    return box;
  }

  function trackText(t) {
    var s = el("span", { class: "trk" });
    if (t.artist) s.append(el("b", { text: t.artist }), document.createTextNode(" \u2014 "));
    s.append(document.createTextNode(t.title));
    return s;
  }
  function tracklist(ep, open, ctrl) {
    if (!ep.tracks.length) return null;
    var ol = el("ol", { class: "tl" });
    ep.tracks.forEach(function (t, i) {
      var li = el("li", { "data-n": String(i + 1) });
      if (t.sec !== null) {
        var b = el("button", { class: "seek", type: "button", text: t.time, title: "Play from " + t.time, "aria-label": "Play " + t.title + " from " + t.time });
        b.addEventListener("click", function () { ctrl.seekTo(t.sec); });
        li.append(b);
      } else li.append(el("span", { class: "seek none", text: "\u00B7\u00B7:\u00B7\u00B7", "aria-hidden": "true" }));
      li.append(trackText(t));
      if (t.isNew) li.append(el("span", { class: "newtag", text: "NEW" }));
      if (t.link) li.append(el("a", { class: "support", href: t.link, target: "_blank", rel: "noopener noreferrer", text: "\u2661 Support \u2197" }));
      ctrl.lis.push(li); ol.append(li);
    });
    var d = el("details", { class: "tracks" }, [el("summary", { text: "Tracklist (" + ep.tracks.length + " tracks)" }), ol]);
    if (open) d.setAttribute("open", "");
    return d;
  }
  function card(ep, opts) {
    var c = el("article", { class: "episode" }), ctrl = makeCtrl(ep);
    if (ep.number) c.id = "ep-" + ep.number;
    c.append(el(opts.h || "h2", { text: (ep.number ? "Episode " + ep.number + ": " : "") + ep.title }));
    c.append(el("p", { class: "meta", text: fmtDate(ep.date) }));
    if (ep.description) c.append(el("p", { text: ep.description }));
    c.append(playBlock(ep, ctrl));
    var t = tracklist(ep, opts.open, ctrl); if (t) c.append(t);
    var key = M.path(ep.mixcloud); if (key) bindCtrl(key, ctrl);
    return c;
  }
  function empty(msg) { return el("p", { text: msg }); }

  function initHome() {
    var slot = $("#latest"); if (!slot) return;
    loadEpisodes().then(function (eps) {
      slot.textContent = "";
      if (!eps.length) { slot.append(el("h2", { text: "Episode one is on its way" }), empty("The first show lands soon. Come back, or subscribe so you don't miss it.")); return; }
      slot.append(card(eps[0], { open: false }));
      slot.append(el("p", {}, [el("a", { href: "episodes.html", text: "See all episodes" })]));
    }).catch(function () { slot.textContent = "Couldn't load episodes. Try refreshing."; });
    var m = $("#mascot"); if (m) buildMascot(m);
    var mq = $("#marquee-text");
    if (mq) mq.textContent = "\u2605 Welcome to " + S.name + " \u2605 " + S.tagline + " \u2605 Suggest a track and the cat might play it \u2605";
  }
  function initEpisodes() {
    var slot = $("#episode-list"); if (!slot) return;
    loadEpisodes().then(function (eps) {
      slot.textContent = "";
      if (!eps.length) { slot.append(empty("No episodes yet. The first one is coming soon.")); return; }
      eps.forEach(function (ep, i) { slot.append(card(ep, { open: i === 0 })); });
      applyHash();
    }).catch(function () { slot.textContent = "Couldn't load episodes. Try refreshing."; });
  }
  /* Links from the Artists page look like episodes.html#ep-12 or #ep-12-5 (episode 12, track 5). */
  function applyHash() {
    var m = /^#ep-(\d+)(?:-(\d+))?$/.exec(location.hash); if (!m) return;
    var art = document.getElementById("ep-" + m[1]); if (!art) return;
    var d = art.querySelector("details.tracks"); if (d) d.setAttribute("open", "");
    Array.prototype.forEach.call(art.querySelectorAll("li.hl"), function (x) { x.classList.remove("hl"); });
    var li = m[2] ? art.querySelector('li[data-n="' + m[2] + '"]') : null;
    if (li) li.classList.add("hl");
    (li || art).scrollIntoView({ block: "center" });
  }

  /* ---------- artists ---------- */
  function initArtists() {
    var slot = $("#artist-list"); if (!slot) return;
    loadEpisodes().then(function (eps) {
      var list = T.buildArtistIndex(eps);
      slot.textContent = "";
      var info = $("#artist-info"), search = $("#artist-search"), az = $("#az");
      if (!list.length) { slot.append(empty("No tracks yet. This page fills itself in as episodes are added.")); search.disabled = true; return; }
      info.textContent = list.length + " artist" + (list.length === 1 ? "" : "s") + " across " + eps.length + " episode" + (eps.length === 1 ? "" : "s") + ".";
      var order = ["#"].concat("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")), groups = {};
      list.forEach(function (a) { (groups[a.letter] = groups[a.letter] || []).push(a); });
      var sections = [], items = [];
      order.forEach(function (L) {
        var g = groups[L];
        if (g) {
          var sec = el("section", { class: "letter", id: "letter-" + (L === "#" ? "num" : L) }, [el("h2", { text: L })]);
          g.forEach(function (a) {
            var ul = el("ul", { class: "plays" });
            a.plays.forEach(function (p) {
              var credit = p.track.title + (T.splitArtist(p.track.artist).feat ? " (ft. " + T.splitArtist(p.track.artist).feat + ")" : "");
              var where = (p.ep.number ? "Episode " + p.ep.number + ": " : "") + p.ep.title;
              var href = p.ep.number ? "episodes.html#ep-" + p.ep.number + "-" + p.n : "episodes.html";
              ul.append(el("li", {}, [el("a", { href: href, text: where }),
                document.createTextNode(" \u2014 \u201C" + credit + "\u201D" + (p.track.time ? " at " + p.track.time : "") + " \u2022 " + fmtDate(p.ep.date))]));
            });
            var det = el("details", { class: "artist", "data-name": (a.name + " " + a.key).toLowerCase() },
              [el("summary", {}, [el("b", { text: a.name }), document.createTextNode(" \u2014 " + a.plays.length + (a.plays.length === 1 ? " play" : " plays"))]), ul]);
            sec.append(det); items.push(det);
          });
          sections.push(sec); slot.append(sec);
          az.append(el("a", { href: "#letter-" + (L === "#" ? "num" : L), text: L, class: "azl" }), document.createTextNode(" "));
        }
      });
      search.addEventListener("input", function () {
        var q = search.value.trim().toLowerCase(), shown = 0;
        items.forEach(function (d) { var ok = !q || d.getAttribute("data-name").indexOf(q) !== -1; d.hidden = !ok; if (ok) shown++; });
        sections.forEach(function (s) { s.hidden = !s.querySelector("details.artist:not([hidden])"); });
        items.forEach(function (d) { if (q && shown <= 6 && !d.hidden) d.setAttribute("open", ""); else d.removeAttribute("open"); });
        $("#artist-none").hidden = shown !== 0;
      });
    }).catch(function () { slot.textContent = "Couldn't load episodes. Try refreshing."; });
  }

  function buildMascot(m) {
    m.textContent = "";
    if (S.mascotImage) m.append(el("img", { src: S.mascotImage, alt: "The cat co-host" }));
    else { m.append(el("span", { class: "wobble", text: "\uD83D\uDC31" }), el("small", { text: "Cat artwork coming soon" })); }
  }

  /* ---------- about ---------- */
  function initAbout() { var m = $("#mascot"); if (m) buildMascot(m); }

  /* ---------- contact ---------- */
  function initContact() {
    var f = $("#contact-form"); if (!f) return;
    var status = $("#form-status"), kind = $("#kind"), extra = $("#track-fields");
    function toggle() { extra.classList.toggle("hide", kind.value !== "track"); }
    kind.addEventListener("change", toggle); toggle();
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = new FormData(f), isTrack = d.get("kind") === "track";
      var subject = isTrack ? "Track suggestion" : "Message for " + S.name;
      var body = (isTrack ? "Track: " + d.get("track") + "\nArtist: " + d.get("artist") + "\nLink: " + d.get("link") + "\n\n" : "") +
        d.get("message") + "\n\nFrom: " + d.get("name") + " <" + d.get("email") + ">";
      if (S.contactFormUrl) {
        status.textContent = "Sending...";
        d.append("_subject", subject);
        fetch(S.contactFormUrl, { method: "POST", body: d, headers: { Accept: "application/json" } })
          .then(function (r) { if (!r.ok) throw 0; f.reset(); toggle(); status.textContent = "Sent. Thanks!"; })
          .catch(function () { status.textContent = "That didn't send. Email " + S.email + " instead."; });
      } else {
        window.location.href = "mailto:" + S.email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
        status.textContent = "Your email app should open with the message ready to send.";
      }
    });
  }

  /* ---------- subscribe ---------- */
  function initSubscribe() {
    var list = $("#follow-links"); if (!list) return;
    if (S.mixcloudUser) list.append(el("li", {}, [el("a", { href: "https://www.mixcloud.com/" + S.mixcloudUser + "/", target: "_blank", rel: "noopener", text: "Follow on Mixcloud (get notified of every new show)" })]));
    if (S.instagram) list.append(el("li", {}, [el("a", { href: S.instagram, target: "_blank", rel: "noopener", text: "Follow on Instagram" })]));
    if (!list.children.length) list.append(el("li", { text: "Mixcloud and social links appear here once they're set up." }));
    var f = $("#subscribe-form"), status = $("#sub-status"), input = $("#sub-email");
    input.name = S.mailingListEmailField || "email";
    if (S.mailingListUrl) { f.action = S.mailingListUrl; f.method = "post"; f.target = "_blank"; }
    f.addEventListener("submit", function (e) {
      if (S.mailingListUrl) { status.textContent = "Thanks! Check the new tab to confirm."; return; }
      e.preventDefault();
      window.location.href = "mailto:" + S.email + "?subject=" + encodeURIComponent("Add me to the list") + "&body=" + encodeURIComponent("Please add " + input.value + " to the " + S.name + " email list.");
      status.textContent = "Your email app should open with a request ready to send.";
    });
  }

  /* ---------- moving between pages without stopping the music ----------
     Clicking a menu link fetches the page and swaps only the <main> part. Header, footer and the player bar stay put.
     Anything unusual (new tab, other site, a fetch problem) falls back to a normal page load. */
  var navTok = 0;
  function initPage() {
    if (page === "home") initHome();
    if (page === "episodes") initEpisodes();
    if (page === "artists") initArtists();
    if (page === "about") initAbout();
    if (page === "contact") initContact();
    if (page === "subscribe") initSubscribe();
  }
  function go(u, push) {
    var tok = ++navTok;
    fetch(u.origin + u.pathname + u.search, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("bad"); return r.text(); }).then(function (html) {
      if (tok !== navTok) return;
      var doc = new DOMParser().parseFromString(html, "text/html"), nm = doc.querySelector("main"), cur = $("main");
      if (!nm || !cur) throw new Error("no main");
      var n = document.importNode(nm, true);
      Array.prototype.forEach.call(n.querySelectorAll("script"), function (x) { x.remove(); });
      dock.ctrls = [];
      cur.replaceWith(n);
      page = doc.body.getAttribute("data-page") || "home";
      document.body.setAttribute("data-page", page);
      if (push) history.pushState({}, "", u.href);
      setTitle(); updateNav(); initPage();
      n.setAttribute("tabindex", "-1"); n.focus({ preventScroll: true });
      if (!/^#ep-/.test(u.hash)) {
        var target = u.hash && document.getElementById(decodeURIComponent(u.hash.slice(1)));
        if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
      }
    }).catch(function () { if (tok === navTok) location.href = u.href; });
  }
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
    if ((a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin || !/(\.html|\/)$/.test(u.pathname) || /\/admin\//.test(u.pathname)) return;
    if (u.pathname === location.pathname && u.search === location.search) { if (!u.hash) { e.preventDefault(); window.scrollTo(0, 0); } return; }
    e.preventDefault(); go(u, true);
  });
  var shownPath = location.pathname + location.search;
  window.addEventListener("popstate", function () {
    if (location.pathname + location.search === shownPath) return;      // only the #hash changed: the browser handles it
    shownPath = location.pathname + location.search;
    go(new URL(location.href), false);
  });
  window.addEventListener("hashchange", applyHash);
  var _push = history.pushState;
  history.pushState = function () { _push.apply(history, arguments); shownPath = location.pathname + location.search; };

  buildHeader(); buildFooter(); initPage();
})();
