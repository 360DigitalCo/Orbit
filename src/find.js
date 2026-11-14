// Find in page (Ctrl+F). Drawn by Orbit inside the page in its own shadow tree, so the site's
// styles cannot touch it. Matches are marked with the browser's highlight feature, which does
// not move the text cursor, so you can keep typing while the matches stay marked.
(function () {
  var ID = '__orbit_find';
  var old = document.getElementById(ID);
  if (old && old.__focus) { old.__focus(); return; }
  var dark = false;
  try { dark = typeof window.__od === 'function' ? !!window.__od() : matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) {}
  var hl = !!(window.CSS && CSS.highlights && window.Highlight);
  var rs = [], idx = 0, host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'all:initial;position:fixed;top:12px;right:16px;z-index:2147483647';
  var root = host.attachShadow({ mode: 'open' });
  var bg = dark ? '#2b2f36' : '#ffffff', ink = dark ? '#e8eaed' : '#1f2328', line = dark ? '#4a505a' : '#d0d7de', soft = dark ? '#9aa0a6' : '#6b7280';
  var sheetText = '.b{display:flex;align-items:center;gap:6px;padding:7px 8px 7px 12px;background:' + bg + ';color:' + ink + ';border:1px solid ' + line + ';border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.28);font:13px system-ui,sans-serif}' +
    'input{width:190px;border:0;outline:0;background:transparent;color:' + ink + ';font:inherit}' +
    '.n{min-width:54px;text-align:right;color:' + soft + ';font-size:12px}' +
    'button{width:26px;height:26px;border:0;border-radius:50%;background:none;color:' + ink + ';cursor:pointer;font-size:14px;line-height:1}' +
    'button:hover{background:' + (dark ? '#3a3f47' : '#eef1f4') + '}' +
    '.s{width:1px;height:18px;background:' + line + '}';
  // Built with the DOM and constructed style sheets, so strict page policies (CSP, Trusted Types) cannot block it.
  function addSheet(target, text) {
    try {
      var sh = new CSSStyleSheet(); sh.replaceSync(text);
      target.adoptedStyleSheets = (target.adoptedStyleSheets || []).concat([sh]);
      return sh;
    } catch (e) {
      var st = document.createElement('style'); st.textContent = text; (target.head || target).appendChild(st); return st;
    }
  }
  function mk(tag, cls, text, title) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (title) e.title = title;
    return e;
  }
  addSheet(root, sheetText);
  var box = mk('div', 'b');
  var input0 = mk('input'); input0.type = 'text'; input0.placeholder = 'Find in page'; input0.spellcheck = false;
  box.appendChild(input0); box.appendChild(mk('span', 'n')); box.appendChild(mk('span', 's'));
  box.appendChild(mk('button', 'p', '\u2191', 'Previous (Shift+Enter)'));
  box.appendChild(mk('button', 'x', '\u2193', 'Next (Enter)'));
  box.appendChild(mk('button', 'c', '\u2715', 'Close (Esc)'));
  root.appendChild(box);
  var inp = root.querySelector('input'), num = root.querySelector('.n');
  var css = addSheet(document, '::highlight(orbit-find){background:#ffe27a;color:#000}::highlight(orbit-find-cur){background:#ff9632;color:#000}');

  function collect(q) {
    var out = [], lq = q.toLowerCase();
    if (!lq || !document.body) return out;
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p || p.closest('#' + ID) || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = w.nextNode()) && out.length < 3000) {
      var t = n.nodeValue.toLowerCase(), i = 0;
      if (!n.parentElement.getClientRects().length) continue;
      while ((i = t.indexOf(lq, i)) >= 0 && out.length < 3000) {
        var r = document.createRange();
        r.setStart(n, i); r.setEnd(n, i + lq.length);
        out.push(r); i += lq.length;
      }
    }
    return out;
  }
  function paint(scroll) {
    if (hl) {
      CSS.highlights.delete('orbit-find'); CSS.highlights.delete('orbit-find-cur');
      if (rs.length) {
        CSS.highlights.set('orbit-find', new Highlight(...rs));
        var cur = new Highlight(rs[idx]); cur.priority = 1;
        CSS.highlights.set('orbit-find-cur', cur);
      }
    }
    num.textContent = inp.value ? (rs.length ? (idx + 1) + ' / ' + rs.length + (rs.length >= 3000 ? '+' : '') : 'No results') : '';
    if (scroll && rs.length) {
      var el = rs[idx].startContainer.parentElement;
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }
  function search() { rs = collect(inp.value); idx = 0; paint(true); }
  function step(back) {
    if (!rs.length) return;
    idx = (idx + (back ? rs.length - 1 : 1)) % rs.length; paint(true);
  }
  function close() {
    if (hl) { CSS.highlights.delete('orbit-find'); CSS.highlights.delete('orbit-find-cur'); }
    host.remove();
    try {
      if (css.parentNode) css.remove();
      else document.adoptedStyleSheets = document.adoptedStyleSheets.filter(function (x) { return x !== css; });
    } catch (e) {}
  }
  inp.addEventListener('input', search);
  inp.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  }, true);
  inp.addEventListener('keyup', function (e) { e.stopPropagation(); }, true);
  root.querySelector('.p').addEventListener('click', function () { step(true); });
  root.querySelector('.x').addEventListener('click', function () { step(false); });
  root.querySelector('.c').addEventListener('click', close);
  host.__focus = function () { inp.focus(); inp.select(); };
  (document.body || document.documentElement).appendChild(host);
  var sel = '';
  try { sel = String(getSelection()).trim(); } catch (e) {}
  if (sel && sel.length < 80 && sel.indexOf('\n') < 0) { inp.value = sel; search(); }
  inp.focus(); inp.select();
})();
