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
window.orbitData = function (d) {
  document.documentElement.dataset.theme = d.theme || 'blue';
  if (window.render) window.render(d);
};
window.addEventListener('keydown', function (e) {
  var mod = e.ctrlKey || e.metaKey, k = null;
      var kk = String(e.key || '').toLowerCase();
  if (mod && !e.shiftKey && !e.altKey) {
    if (kk === 't') k = 'newtab'; else if (kk === 'w') k = 'closetab';
    else if (kk === 'e') k = 'focus_addr'; else if (kk === 'r') k = 'reload';
    else if (kk === 'd') k = 'bookmark'; else if (kk === 'h') k = 'history'; else if (kk === 'j') k = 'downloads';
  } else if (mod && e.shiftKey && !e.altKey && (e.key === 'N' || kk === 'n')) {
    k = 'private';
  } else if (e.altKey && !mod) {
    if (e.key === 'ArrowLeft') k = 'back'; else if (e.key === 'ArrowRight') k = 'forward';
  }
  if (k) { e.preventDefault(); send({ cmd: 'key', text: k }); }
}, true);
document.addEventListener('DOMContentLoaded', function () { send({ cmd: 'ready' }); });

// Orbit draws its own menus; the system's right-click menu never opens on these pages.
document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
