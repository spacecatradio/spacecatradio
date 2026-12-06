(function () {
  var S = window.SITE, M = window.Mixcloud;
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
  var titles = { home: "Home", episodes: "Episodes", about: "About", contact: "Contact", subscribe: "Subscribe" };
  document.title = (page === "home" ? S.name : titles[page] + " | " + S.name);

  /* ---------- header ---------- */
  function buildHeader() {
    var h = $("#site-header"); if (!h) return;
    var logo = el("a", { href: "index.html", class: "logo", "aria-label": S.name + " home" });
    if (S.logoImage) logo.append(el("img", { src: S.logoImage, alt: S.name }));
    else logo.append(el("span", { class: "logo-text", text: S.name }));
    var nav = el("ul", { class: "nav" });
    [["index.html", "Home", "home"], ["episodes.html", "Episodes", "episodes"], ["about.html", "About", "about"],
     ["contact.html", "Contact", "contact"], ["subscribe.html", "Subscribe", "subscribe"]].forEach(function (n) {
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
      el("div", { class: "badges", "aria-hidden": "true" }, [
        el("span", { class: "badge b1", text: "HAND CODED" }), el("span", { class: "badge b2", text: "POWERED BY MEOWS" }),
        el("span", { class: "badge b3", text: "WORKS ON PHONES" }), el("span", { class: "badge b4", text: "NO COOKIES" })]),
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
      return list.slice().sort(function (a, b) { return (b.date || "").localeCompare(a.date || "") || (b.number || 0) - (a.number || 0); });
    });
  }
  function player(ep, autoload) {
    var src = M.embedSrc(ep.mixcloud), box = el("div", { class: "player" });
    if (!src) { box.append(el("p", { class: "note", text: "Player unavailable." })); return box; }
    function mount() {
      box.textContent = "";
      box.append(el("iframe", { src: src, title: "Listen to " + ep.title, loading: "lazy", allow: "autoplay" }));
    }
    if (autoload) mount();
    else {
      var b = el("button", { class: "player-load", type: "button", text: "\u25B6 Load player" });
      b.addEventListener("click", mount); box.append(b);
    }
    box.append(el("p", { class: "note" }, [el("a", { href: M.link(ep.mixcloud), target: "_blank", rel: "noopener", text: "Open on Mixcloud" })]));
    return box;
  }
  function tracklist(ep, open) {
    if (!ep.tracklist || !ep.tracklist.length) return null;
    var ol = el("ol"); ep.tracklist.forEach(function (t) { ol.append(el("li", { text: t })); });
    var d = el("details", { class: "tracks" }, [el("summary", { text: "Tracklist (" + ep.tracklist.length + " tracks)" }), ol]);
    if (open) d.setAttribute("open", "");
    return d;
  }
  function card(ep, opts) {
    var c = el("article", { class: "episode" });
    c.append(el(opts.h || "h2", { text: (ep.number ? "Episode " + ep.number + ": " : "") + ep.title }));
    c.append(el("p", { class: "meta", text: fmtDate(ep.date) }));
    if (ep.description) c.append(el("p", { text: ep.description }));
    c.append(player(ep, opts.autoload));
    var t = tracklist(ep, opts.open); if (t) c.append(t);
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
  if (page === "about") initAbout();
  if (page === "contact") initContact();
  if (page === "subscribe") initSubscribe();
})();
