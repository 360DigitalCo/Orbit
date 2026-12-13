/* Shared script for Orbit's own pages. */
var send = function (o) { try { window.ipc.postMessage(JSON.stringify(o)); } catch (e) {} };
var $ = function (id) { return document.getElementById(id); };
var X_ICON = '<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
var ENGINES = [].concat(/*__ENGINES__*/);
// A search engine's favicon, or a coloured letter when the site has none.
function engineIcon(e) {
  var box = el('span', 'eicon');
  var fall = function () { box.textContent = ''; box.appendChild(avatar(e.name, e.url)); };
  var im = new Image(); im.alt = ''; im.width = 20; im.height = 20; im.referrerPolicy = 'no-referrer';
  im.addEventListener('error', fall); im.src = e.icon;
  box.appendChild(im);
  return box;
}
function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }
function avatar(title, url) {
  var a = el('div', 'av', (host(url).charAt(0) || title.charAt(0) || '?').toUpperCase());
  var h = 0, s = host(url);
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  a.style.background = 'hsl(' + h + ',55%,46%)';
  return a;
}
function xButton(title, fn) {
  var b = el('button', 'x'); b.title = title; b.innerHTML = X_ICON;
  b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
  return b;
}
var BACKGROUNDS = {
  aurora: ['linear-gradient(135deg,#e3f0ff,#efe3ff 55%,#ffe3f1)', 'linear-gradient(135deg,#0c1a33,#241344 55%,#3a1233)'],
  dusk: ['linear-gradient(160deg,#ffe9d6,#ffd1e3 60%,#d9d3ff)', 'linear-gradient(160deg,#2a1530,#40204a 60%,#1c2250)'],
  forest: ['linear-gradient(150deg,#e4f5e3,#d2eee6)', 'linear-gradient(150deg,#0d2418,#10302c)'],
  ember: ['linear-gradient(150deg,#fff0d9,#ffd9cc)', 'linear-gradient(150deg,#2f1a0c,#3a1411)'],
  ocean: ['linear-gradient(160deg,#dff3ff,#d3e4ff)', 'linear-gradient(160deg,#08213a,#0b2f55)'],
  sand: ['linear-gradient(150deg,#f7f1e4,#eee3cf)', 'linear-gradient(150deg,#262017,#2e271b)'],
  mist: ['linear-gradient(150deg,#f1f3f7,#e3e8f0)', 'linear-gradient(150deg,#171b22,#1f242e)'],
  midnight: ['linear-gradient(160deg,#101830,#1b1245)', 'linear-gradient(160deg,#05070f,#0d0a24)']
};
function applyLook(l) {
  l = l || {};
  var r = document.documentElement, hex = /^#[0-9a-fA-F]{6}$/;
  r.dataset.motion = l.motion === 'off' ? 'off' : 'on';
  if (/^(workbench|signature|workbench signature)$/.test(l.page_style || '')) r.dataset.style = l.page_style; else delete r.dataset.style;
  if (l.switch_style === 'signature' || l.switch_style === 'workbench') r.dataset.switch = l.switch_style; else delete r.dataset.switch;
  if (l.page_shape === 'pill' || l.page_shape === 'square') r.dataset.shape = l.page_shape; else delete r.dataset.shape;
  if (hex.test(l.accent || '')) {
    var n = parseInt(l.accent.slice(1), 16);
    r.style.setProperty('--accent', l.accent);
    r.style.setProperty('--accent-soft', 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',0.14)');
  } else { r.style.removeProperty('--accent'); r.style.removeProperty('--accent-soft'); }
  if (l.scheme === 'light' || l.scheme === 'dark') r.dataset.scheme = l.scheme; else delete r.dataset.scheme;
  var dark = l.scheme === 'dark' || (l.scheme !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches), bg = '';
  if (BACKGROUNDS[l.background]) bg = BACKGROUNDS[l.background][dark ? 1 : 0];
  else if (/^grad:#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}$/.test(l.background || '')) { var c = l.background.slice(5).split(','); bg = 'linear-gradient(150deg,' + c[0] + ',' + c[1] + ')'; }
  if (l.bgdata && /^data:image\/(png|jpeg|gif|webp);base64,/.test(l.bgdata)) bg = 'url("' + l.bgdata + '") center/cover no-repeat';
  if (bg) { r.style.setProperty('--bgimg', bg); r.dataset.bg = '1'; } else { r.style.removeProperty('--bgimg'); delete r.dataset.bg; }
}
window.orbitData = function (d) {
  document.documentElement.dataset.theme = d.theme || 'blue';
  applyLook(d.look);
  if (window.render) window.render(d);
};
/*__KEYS__*/
window.addEventListener('keydown', function (e) {
  if (!e.isTrusted) return;
  var k = orbitKeyCmd(e);
  if (k) { e.preventDefault(); send({ cmd: 'key', text: k }); }
}, true);
document.addEventListener('DOMContentLoaded', function () { send({ cmd: 'ready' }); });

// Orbit draws its own menus; the system's right-click menu never opens on these pages.
document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

/*__RIPPLE__*/

// ----- 360 account helpers (Supabase), shared by the You and Passwords pages -----
var SB = 'https://wiswfpfsjiowtrdyqpxy.supabase.co', SBKEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indpc3dmcGZzamlvd3RyZHlxcHh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgzMzg4OTcsImV4cCI6MjA4MzkxNDg5N30.z_4FtM2c8UwgrRlafPYjolQuod4IoHQats95XHio1zM';
// The long public key is a signed token, which every part of the API accepts in both headers.
function acctGet() { try { return D && D.acct ? JSON.parse(D.acct) : null; } catch (e) { return null; } }
function sbFetch(path, opt, token) {
  opt = opt || {}; opt.headers = Object.assign({ apikey: SBKEY, 'Content-Type': 'application/json' }, opt.headers || {});
  opt.headers.Authorization = 'Bearer ' + (token || SBKEY);
  // The 360 tables live in the public schema, which is not the API's default one.
  if (path.indexOf('/rest/v1/') === 0) opt.headers[(opt.method && opt.method !== 'GET') ? 'Content-Profile' : 'Accept-Profile'] = 'public';
  return fetch(SB + path, opt).then(function (r) {
    return r.text().then(function (t) {
      var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
      if (!r.ok && j && j.code === 'PGRST106') throw new Error('The 360 database does not expose its public tables to apps yet. In Supabase, open Settings, then API, and add "public" to Exposed schemas.');
      if (!r.ok) throw new Error(((j && (j.msg || j.error_description || j.message || j.error)) || ('Error ' + r.status)) + (j && j.code ? ' [' + j.code + ']' : '') + ' (' + path.split('?')[0].replace('/rest/v1/', '').replace('/auth/v1/', '') + ')');
      return j;
    });
  });
}
function sessionOf(j, prev) {
  return { access: j.access_token, refresh: j.refresh_token, exp: Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
    uid: j.user.id, email: j.user.email, synced: prev ? prev.synced : 0 };
}
function acctSave(a) { D.acct = JSON.stringify(a); send({ cmd: 'acct_save', text: D.acct }); }
function acctToken(a) {
  if (a.exp > Date.now() / 1000 + 60) return Promise.resolve(a);
  return sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: a.refresh }) })
    .then(function (j) { var n = sessionOf(j, a); acctSave(n); return n; });
}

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

// "Today - Monday, November 30, 2026", "Yesterday - ...", or just the date.
function dayLabel(d) {
  var full = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  var a = new Date(); a.setHours(0, 0, 0, 0);
  var b = new Date(d); b.setHours(0, 0, 0, 0);
  var n = Math.round((a - b) / 86400000);
  return n === 0 ? 'Today - ' + full : n === 1 ? 'Yesterday - ' + full : full;
}
