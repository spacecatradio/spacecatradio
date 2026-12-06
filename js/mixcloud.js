/* Turns a normal Mixcloud link into an embeddable player. Used by the site and the admin page. */
window.Mixcloud = {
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
  embedSrc: function (url) {
    var p = this.path(url);
    if (!p) return null;
    return "https://player-widget.mixcloud.com/widget/iframe/?hide_cover=1&feed=" + encodeURIComponent(p);
  },
  link: function (url) {
    var p = this.path(url);
    return p ? "https://www.mixcloud.com" + p : null;
  }
};
