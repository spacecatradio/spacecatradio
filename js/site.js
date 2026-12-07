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
  document.title = (page === "home" ? S.name : titles[page] + " | " + S.name);

  /* ---------- header ---------- */
  function buildHeader() {
    var h = $("#site-header"); if (!h) return;
    var logo = el("a", { href: "index.html", class: "logo", "aria-label": S.name + " home" });
    if (S.logoImage) logo.append(el("img", { src: S.logoImage, alt: S.name }));
    else logo.append(el("span", { class: "logo-text", text: S.name }));
    var nav = el("ul", { class: "nav" });
    [["index.html", "Home", "home"], ["episodes.html", "Episodes", "episodes"], ["artists.html", "Artists", "artists"],
     ["about.html", "About", "about"], ["contact.html", "Contact", "contact"], ["subscribe.html", "Subscribe", "subscribe"]].forEach(function (n) {
      var a = el("a", { href: n[0], text: n[1] });
      if (n[2] === page) a.setAttribute("aria-current", "page");
      nav.append(el("li", {}, [a]));
    });
    h.className = "wrap masthead";
    h.append(logo, el("p", { class: "tagline", text: S.tagline }), nav);
  }

  /* ---------- footer + counter ---------- */
  function buildFooter() {
    var f = $("#site-footer"); if (!f) return;
    f.className = "wrap foot";
    var digits = el("span", { class: "digits", id: "count", text: "-------" });
    f.append(
      el("div", { class: "counter" }, [el("span", { text: "You are visitor number" }), digits]),
      el("div", {}, [document.createTextNode("\u00A9 " + new Date().getFullYear() + " " + S.name + " \u2022 "),
        el("a", { href: "mailto:" + S.email, text: S.email })])
    );
    if (S.goatcounter) {
      var s = el("script", { async: "", src: "https://gc.zgo.at/count.js", "data-goatcounter": "https://" + S.goatcounter + ".goatcounter.com/count" });
      document.head.append(s);
      fetch("https://" + S.goatcounter + ".goatcounter.com/counter/TOTAL.json")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var n = parseInt(String(d.count).replace(/\D/g, ""), 10);
          if (!isNaN(n)) digits.textContent = String(n).padStart(7, "0");
        }).catch(function () {});
    }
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

  /* Mixcloud's widget script is only fetched when a player is actually shown. */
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

  /* One controller per episode card: the tracklist asks it to jump, the player reports where we are. */
  function makeCtrl(ep) {
    return { tracks: ep.tracks, lis: [], current: -1, seekTo: function () {},
      setCurrent: function (i) {
        if (i === this.current) return;
        this.current = i;
        this.lis.forEach(function (li, n) { li.classList.toggle("now", n === i); });
        if (this.onCurrent) this.onCurrent(i);
      } };
  }

  function player(ep, autoload, ctrl) {
    var src = M.embedSrc(ep.mixcloud, { mini: true }), box = el("div", { class: "player" });
    if (!src) { box.append(el("p", { class: "note", text: "Player unavailable." })); return box; }
    var widget = null, started = false, playing = false, pending = null, duration = 0, dragging = false, wantPlay = false, mounted = false, hintTimer = null;
    var playBtn, range, cur, dur, now, status;

    function setStatus(t) { if (status) status.textContent = t || ""; }
    function updateNow(i) { if (now) now.textContent = i >= 0 && ep.tracks[i] ? "Now playing: " + (ep.tracks[i].artist ? ep.tracks[i].artist + " \u2014 " : "") + ep.tracks[i].title : ""; }
    function setPlaying(p) { playing = p; if (playBtn) { playBtn.textContent = p ? "\u275A\u275A Pause" : "\u25B6 Play"; playBtn.setAttribute("aria-label", p ? "Pause" : "Play"); } }
    function trackAt(pos) {
      var idx = -1;
      ep.tracks.forEach(function (t, i) { if (t.sec !== null && t.sec <= pos + 0.5) idx = i; });
      return idx;
    }
    function doSeek(retry) {
      var sec = pending; if (sec === null || !widget) return;
      pending = null; clearTimeout(hintTimer);
      Promise.resolve(widget.seek(sec)).then(function (ok) {
        if (ok === false) { setStatus("Mixcloud wouldn\u2019t jump there. Try the bar in the player instead."); return; }
        setStatus("");
        Promise.resolve(widget.getIsPaused()).then(function (p) { if (p) widget.play(); });
        if (!retry) setTimeout(function () {                      // belt and braces: the widget can ignore a seek made too early
          Promise.resolve(widget.getPosition()).then(function (pos) { if (Math.abs(pos - sec) > 5) { pending = sec; doSeek(true); } });
        }, 900);
      }, function () { setStatus("That jump didn\u2019t work. Try the bar in the player instead."); });
    }
    function onProgress(pos, d) {
      started = true;
      if (d) { duration = d; range.max = String(Math.floor(d)); dur.textContent = T.fmt(d); }
      if (!dragging) { range.value = String(Math.floor(pos)); cur.textContent = T.fmt(pos); }
      ctrl.setCurrent(trackAt(pos));
    }
    function build() {
      playBtn = el("button", { class: "pbtn", type: "button", text: "\u25B6 Play", "aria-label": "Play" });
      cur = el("span", { class: "ptime", text: "00:00" }); dur = el("span", { class: "ptime", text: "--:--" });
      range = el("input", { class: "prange", type: "range", min: "0", max: "100", step: "1", value: "0", "aria-label": "Position in the show" });
      var bar = el("div", { class: "pbar", hidden: "" }, [playBtn, cur, range, dur]);
      now = el("p", { class: "pnow", "aria-live": "off" }); status = el("p", { class: "note pstatus", role: "status" });
      playBtn.addEventListener("click", function () {
        if (!widget) return;
        if (playing) widget.pause(); else { wantPlay = false; widget.play(); }
      });
      range.addEventListener("input", function () { dragging = true; cur.textContent = T.fmt(+range.value); });
      range.addEventListener("change", function () {
        dragging = false; pending = +range.value; started = true; doSeek();
      });
      return { bar: bar, now: now, status: status };
    }
    function mount() {
      if (mounted) return; mounted = true;
      box.textContent = "";
      var iframe = el("iframe", { src: src, title: "Listen to " + ep.title, loading: "lazy", allow: "autoplay" });
      var ui = build();
      box.append(iframe, ui.bar, ui.now, ui.status,
        el("p", { class: "note" }, [el("a", { href: M.link(ep.mixcloud), target: "_blank", rel: "noopener", text: "Open on Mixcloud" })]));
      ctrl.onCurrent = updateNow;
      loadApi().then(function (MC) {
        widget = MC.PlayerWidget(iframe);
        return widget.ready.then(function () {
          widget.events.progress.on(onProgress);
          widget.events.play.on(function () { started = true; setPlaying(true); if (pending !== null) doSeek(); });
          widget.events.pause.on(function () { setPlaying(false); });
          widget.events.ended.on(function () { setPlaying(false); });
          widget.events.error.on(function () { setStatus("The player reported a problem. Try \u201COpen on Mixcloud\u201D."); });
          ui.bar.hidden = false;
          Promise.resolve(widget.getDuration()).then(function (d) { if (d) { duration = d; range.max = String(Math.floor(d)); dur.textContent = T.fmt(d); } });
          if (wantPlay) { wantPlay = false; widget.play(); armHint(); }
        });
      }).catch(function () { /* custom controls are optional: the Mixcloud player above still works on its own */ });
    }
    function armHint() {
      clearTimeout(hintTimer);
      hintTimer = setTimeout(function () {
        if (pending !== null && !started) setStatus("Press play on the player to start. It will jump to " + T.fmt(pending) + ".");
      }, 2500);
    }
    /* called by a click on a time in the tracklist */
    ctrl.seekTo = function (sec) {
      pending = sec; setStatus("");
      if (!mounted) { wantPlay = true; mount(); return; }
      if (!widget) { wantPlay = true; return; }
      if (started) doSeek(); else { widget.play(); armHint(); }
    };

    if (autoload) mount();
    else {
      var b = el("button", { class: "player-load", type: "button", text: "\u25B6 Load player" });
      b.addEventListener("click", mount); box.append(b);
    }
    if (!autoload) box.append(el("p", { class: "note" }, [el("a", { href: M.link(ep.mixcloud), target: "_blank", rel: "noopener", text: "Open on Mixcloud" })]));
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
    c.append(player(ep, opts.autoload, ctrl));
    var t = tracklist(ep, opts.open, ctrl); if (t) c.append(t);
    return c;
  }
  function empty(msg) { return el("p", { text: msg }); }

  function initHome() {
    var slot = $("#latest"); if (!slot) return;
    loadEpisodes().then(function (eps) {
      slot.textContent = "";
      if (!eps.length) { slot.append(el("h2", { text: "Episode one is on its way" }), empty("The first show lands soon. Come back, or subscribe so you don't miss it.")); return; }
      slot.append(card(eps[0], { autoload: true, open: false }));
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
      eps.forEach(function (ep, i) { slot.append(card(ep, { autoload: false, open: i === 0 })); });
      applyHash(); window.addEventListener("hashchange", applyHash);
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

  buildHeader(); buildFooter();
  if (page === "home") initHome();
  if (page === "episodes") initEpisodes();
  if (page === "artists") initArtists();
  if (page === "about") initAbout();
  if (page === "contact") initContact();
  if (page === "subscribe") initSubscribe();
})();
