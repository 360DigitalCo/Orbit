/* Orbit reader mode and dark pages. Runs in the top frame only.
   Written for Orbit. Reader mode copies the article's text into a clean view using only a short
   list of safe tags, so nothing from the page's own markup or scripts comes along. */
(function () {
  'use strict';
  if (window.top !== window) return;
  var FORCE_DARK = __DARK__;

  // ---- dark pages ----------------------------------------------------------------------------
  var darkStyle = null;
  function pageIsDark() {
    try {
      var el = document.body || document.documentElement;
      var c = getComputedStyle(el).backgroundColor, m = c.match(/\d+(\.\d+)?/g);
      if (!m) return false;
      if (m.length > 3 && parseFloat(m[3]) === 0) { c = getComputedStyle(document.documentElement).backgroundColor; m = c.match(/\d+(\.\d+)?/g) || []; if (m.length > 3 && parseFloat(m[3]) === 0) return false; }
      return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) < 110;
    } catch (e) { return false; }
  }
  function setDark(on) {
    if (!on) { if (darkStyle) { darkStyle.remove(); darkStyle = null; } return; }
    if (darkStyle || !document.documentElement) return;
    if (document.readyState !== 'loading' && pageIsDark()) return;
    darkStyle = document.createElement('style');
    darkStyle.textContent = 'html{filter:invert(1) hue-rotate(180deg) !important;background:#fff}' +
      'img,picture,video,canvas,iframe,svg image,[style*="background-image"]{filter:invert(1) hue-rotate(180deg) !important}';
    document.documentElement.appendChild(darkStyle);
  }
  if (FORCE_DARK) {
    setDark(true);
    document.addEventListener('DOMContentLoaded', function () { if (darkStyle && pageIsDark()) setDark(false); });
  }
  window.addEventListener('orbit-dark', function (e) { setDark(!!(e && e.detail)); });

  // ---- reader mode ---------------------------------------------------------------------------
  var host = null, st = { size: 19, theme: 'light', wide: false };
  try { var saved = JSON.parse(localStorage.getItem('__orbit_reader') || 'null'); if (saved) st = saved; } catch (e) {}
  var ALLOW = { P: 1, H1: 1, H2: 1, H3: 1, H4: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, PRE: 1, CODE: 1, IMG: 1, FIGURE: 1, FIGCAPTION: 1, A: 1, EM: 1, I: 1, STRONG: 1, B: 1, BR: 1, HR: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1, SUP: 1, SUB: 1 };
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, IFRAME: 1, FORM: 1, NAV: 1, ASIDE: 1, FOOTER: 1, BUTTON: 1, SVG: 1, VIDEO: 1, AUDIO: 1, CANVAS: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1 };
  function httpUrl(u) { try { var x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } }
  function textLen(n) { return (n.textContent || '').trim().length; }
  function findArticle() {
    var pick = document.querySelector('article') || document.querySelector('[role="main"]') || document.querySelector('main');
    if (pick && textLen(pick) > 400) return pick;
    var best = null, bestScore = 0;
    Array.prototype.forEach.call(document.querySelectorAll('div,section,td'), function (n) {
      var s = 0;
      for (var c = n.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === 'P') { var l = textLen(c); if (l > 60) s += Math.min(l, 400); }
      if (s > bestScore) { bestScore = s; best = n; }
    });
    return best || document.body;
  }
  function clean(src, dst) {
    for (var n = src.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1 || SKIP[n.tagName]) continue;
      var tag = n.tagName;
      if (/^(ad|ads|advert|share|social|comment|related|newsletter|promo)/i.test((n.className && n.className.baseVal === undefined ? n.className : '') + ' ' + (n.id || '')) && textLen(n) < 600) continue;
      if (!ALLOW[tag]) { clean(n, dst); continue; }
      var out = document.createElement(tag.toLowerCase());
      if (tag === 'IMG') {
        var u = httpUrl(n.currentSrc || n.getAttribute('src') || n.getAttribute('data-src')); if (!u) continue;
        out.src = u; out.alt = n.alt || ''; out.loading = 'lazy';
      } else if (tag === 'A') {
        var h = httpUrl(n.getAttribute('href')); if (h) { out.href = h; out.rel = 'noopener noreferrer'; }
      } else if (tag !== 'BR' && tag !== 'HR') clean(n, out);
      dst.appendChild(out);
    }
  }
  var THEMES = { light: ['#ffffff', '#1d2330', '#1a62e6'], sepia: ['#f4ecd8', '#433422', '#8a4b0f'], dark: ['#16191f', '#dde2ec', '#7fb0ff'] };
  function close() { if (host) { host.remove(); host = null; document.documentElement.style.overflow = ''; } }
  function open() {
    if (host) { close(); return; }
    var art = findArticle();
    if (!art || textLen(art) < 200) return;
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647';
    var root = host.attachShadow({ mode: 'closed' });
    var css = document.createElement('style');
    root.appendChild(css);
    var wrap = document.createElement('div'); wrap.className = 'w';
    var bar = document.createElement('div'); bar.className = 'bar';
    function btn(label, title, fn) { var b = document.createElement('button'); b.textContent = label; b.title = title; b.addEventListener('click', fn); bar.appendChild(b); return b; }
    btn('A−', 'Smaller text', function () { st.size = Math.max(14, st.size - 1); paint(); });
    btn('A+', 'Larger text', function () { st.size = Math.min(30, st.size + 1); paint(); });
    btn('Light', 'Light', function () { st.theme = 'light'; paint(); });
    btn('Sepia', 'Sepia', function () { st.theme = 'sepia'; paint(); });
    btn('Dark', 'Dark', function () { st.theme = 'dark'; paint(); });
    btn('Wide', 'Toggle width', function () { st.wide = !st.wide; paint(); });
    var sp = document.createElement('span'); sp.className = 'g'; bar.appendChild(sp);
    btn('Close', 'Close reader (Esc)', close);
    var page = document.createElement('article'); page.className = 'a';
    var h = document.createElement('h1'); var t = (document.querySelector('h1') || {}).textContent || document.title || '';
    h.textContent = t.trim(); page.appendChild(h);
    var meta = document.createElement('div'); meta.className = 'm';
    var words = (art.textContent || '').trim().split(/\s+/).length;
    meta.textContent = location.hostname.replace(/^www\./, '') + '  ·  ' + Math.max(1, Math.round(words / 230)) + ' min read';
    page.appendChild(meta);
    var body = document.createElement('div'); clean(art, body);
    if (body.firstElementChild && body.firstElementChild.tagName === 'H1') body.firstElementChild.remove();
    page.appendChild(body);
    wrap.appendChild(bar); wrap.appendChild(page); root.appendChild(wrap);
    function paint() {
      var c = THEMES[st.theme] || THEMES.light;
      css.textContent = '.w{position:fixed;inset:0;overflow:auto;background:' + c[0] + ';color:' + c[1] + ';font:' + st.size + 'px/1.7 Georgia,"Times New Roman",serif;animation:in .25s ease both}' +
        '@keyframes in{from{opacity:0}to{opacity:1}}' +
        '.bar{position:sticky;top:0;display:flex;gap:6px;padding:10px 16px;background:' + c[0] + ';border-bottom:1px solid ' + c[1] + '22;font:13px system-ui,sans-serif}' +
        '.bar .g{flex:1}.bar button{padding:5px 12px;border:1px solid ' + c[1] + '33;border-radius:14px;background:none;color:' + c[1] + ';font:inherit;cursor:pointer}' +
        '.bar button:hover{background:' + c[2] + '22;color:' + c[2] + '}' +
        '.a{max-width:' + (st.wide ? '980px' : '680px') + ';margin:0 auto;padding:36px 22px 120px}' +
        'h1{font:700 1.9em/1.25 system-ui,sans-serif;margin:0 0 .2em}.m{font:13px system-ui,sans-serif;opacity:.6;margin-bottom:2em}' +
        'h2,h3,h4{font-family:system-ui,sans-serif;line-height:1.3;margin:1.6em 0 .5em}a{color:' + c[2] + '}img{max-width:100%;height:auto;border-radius:6px}' +
        'blockquote{margin:1em 0;padding-left:1em;border-left:3px solid ' + c[2] + ';opacity:.9}pre{overflow:auto;padding:12px;background:' + c[1] + '11;border-radius:6px;font-size:.8em}' +
        'code{font-family:ui-monospace,Consolas,monospace;font-size:.9em}table{border-collapse:collapse}td,th{border:1px solid ' + c[1] + '33;padding:4px 8px}';
      try { localStorage.setItem('__orbit_reader', JSON.stringify(st)); } catch (e) {}
    }
    paint();
    document.documentElement.style.overflow = 'hidden';
    (document.body || document.documentElement).appendChild(host);
  }
  window.addEventListener('keydown', function (e) { if (host && e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
  window.addEventListener('orbit-reader', open);
})();
