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
