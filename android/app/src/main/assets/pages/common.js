function send(o) { try { orbit.call(JSON.stringify(o)); } catch (e) {} }
function $(i) { return document.getElementById(i); }
function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
function xBtn(title, fn) {
  var b = el('button', 'x'); b.type = 'button'; b.title = title;
  b.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3 3l10 10M13 3L3 13"/></svg>';
  b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
  return b;
}
function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }
function letter(s) { return ((s || '?').trim().charAt(0) || '?').toUpperCase(); }
function when(t) {
  var d = new Date(t), n = new Date(), s = (n - d) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function dayName(t) {
  var d = new Date(t), n = new Date(), y = new Date(n.getTime() - 864e5);
  if (d.toDateString() === n.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
}
function head(svgPath, title) {
  var h = el('div', 'head');
  h.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + svgPath + '</svg>';
  h.appendChild(el('h1', '', title));
  return h;
}
function sw(on, fn) {
  var b = el('button', 'sw'); b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', on ? 'true' : 'false');
  b.addEventListener('click', function () { var v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v ? 'true' : 'false'); fn(v); });
  return b;
}
window.addEventListener('load', function () { send({ cmd: 'ready' }); });

/* Spelling by region: Orbit's own text follows your region (colour / color). 0 British, 1 American, 2 by device language, 3 Canadian. */
(function () {
  var PAIRS = [["color", "colour"], ["colors", "colours"], ["colored", "coloured"], ["favorite", "favourite"], ["favorites", "favourites"], ["behavior", "behaviour"], ["center", "centre"], ["centered", "centred"], ["gray", "grey"], ["customize", "customise"], ["customized", "customised"], ["customization", "customisation"], ["organize", "organise"], ["organized", "organised"], ["recognize", "recognise"], ["personalize", "personalise"], ["anonymize", "anonymise"], ["anonymized", "anonymised"], ["analyze", "analyse"], ["optimize", "optimise"], ["minimize", "minimise"], ["maximize", "maximise"], ["summarize", "summarise"], ["authorize", "authorise"], ["synchronize", "synchronise"], ["canceled", "cancelled"], ["canceling", "cancelling"], ["defense", "defence"], ["catalog", "catalogue"], ["labeled", "labelled"], ["traveling", "travelling"], ["realize", "realise"], ["utilize", "utilise"], ["apologize", "apologise"], ["finalize", "finalise"]];
  var SPELL0 = /*__SPELL__*/2, cache = {}, busy = false, timer = 0;
  function mode() { return typeof window.ORBIT_SPELL === 'number' ? window.ORBIT_SPELL : SPELL0; }
  function target() {
    var m = mode();
    if (m === 2) return /^en(-US)?$/i.test(navigator.language || 'en-US') ? 'us' : 'uk';
    return m === 1 ? 'us' : m === 3 ? 'ca' : 'uk';
  }
  function build(t) {
    if (cache[t]) return cache[t];
    var map = {}, words = [];
    PAIRS.forEach(function (p) {
      if (t === 'ca' && /(ize|ise|izing|ising|ization|isation)/.test(p[0] + p[1]) && !/(our|centre|grey|catalogue|defence)/.test(p[1])) return;
      var from = t === 'us' ? p[1] : p[0], to = t === 'us' ? p[0] : p[1];
      if (t === 'ca' && /(ize|ise)/.test(p[0] + p[1])) return;
      map[from] = to; words.push(from);
    });
    words.sort(function (a, b) { return b.length - a.length; });
    cache[t] = { map: map, re: words.length ? new RegExp('\\b(' + words.join('|') + ')\\b', 'gi') : null };
    return cache[t];
  }
  function conv(s, b) {
    if (!b.re) return s;
    return s.replace(b.re, function (w) {
      var to = b.map[w.toLowerCase()]; if (!to) return w;
      if (w.length > 1 && w === w.toUpperCase()) return to.toUpperCase();
      return w.charAt(0) === w.charAt(0).toUpperCase() && w.charAt(0) !== w.charAt(0).toLowerCase() ? to.charAt(0).toUpperCase() + to.slice(1) : to;
    });
  }
  function fix() {
    if (busy || !document.body) return;
    busy = true;
    try {
      var b = build(target()), tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n, list = [];
      while ((n = tw.nextNode())) {
        var p = n.parentNode, nm = p ? p.nodeName : '';
        if (/^(SCRIPT|STYLE|TEXTAREA|CODE|PRE|A|OPTION)$/.test(nm)) continue;
        list.push(n);
      }
      list.forEach(function (x) { var v = x.nodeValue, c = conv(v, b); if (c !== v) x.nodeValue = c; });
      document.querySelectorAll('[placeholder],[title],[aria-label]').forEach(function (e) {
        ['placeholder', 'title', 'aria-label'].forEach(function (a) { var v = e.getAttribute(a); if (v) { var c = conv(v, b); if (c !== v) e.setAttribute(a, c); } });
      });
    } catch (e) {}
    busy = false;
  }
  function soon() { clearTimeout(timer); timer = setTimeout(fix, 40); }
  function start() { fix(); try { new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); } catch (e) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
