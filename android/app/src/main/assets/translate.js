/* Orbit page translation (page side). The text goes to 360's AI Translator; this file only finds the
   text on the page, cuts it into pieces, puts the translations back, and can restore the original. */
;(function () {
  if (window.__orbitTr) return;
  var nodes = [], orig = [], changed = [];
  var SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|SVG|CANVAS|IFRAME|INPUT|SELECT|OPTION)$/;
  function toast(msg) {
    var old = document.getElementById('orbit-tr-toast'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'orbit-tr-toast'; d.textContent = msg;
    d.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;background:#1b2433;color:#fff;padding:10px 18px;border-radius:22px;font:14px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3);max-width:86vw';
    (document.body || document.documentElement).appendChild(d); setTimeout(function () { d.remove(); }, 3200);
  }
  function restore() {
    for (var i = 0; i < nodes.length; i++) if (changed[i] && nodes[i]) nodes[i].nodeValue = orig[i];
    nodes = []; orig = []; changed = [];
  }
  /* Finds the text, nearest the top of the screen first, and returns the pieces to translate as JSON:
     [{s: first number, n: how many lines, t: "#1# text\n#2# text..."}] */
  function begin() {
    restore();
    var w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, null), n, seen = [], vh = window.innerHeight;
    while ((n = w.nextNode())) {
      var p = n.parentNode, v = n.nodeValue;
      if (!p || SKIP.test(p.nodeName) || !/\p{L}/u.test(v) || v.trim().length < 2) continue;
      if (p.closest && p.closest('[hidden],[aria-hidden="true"],[contenteditable="true"],#orbit-tr-bar,#orbit-qr-layer')) continue;
      var r = p.getBoundingClientRect ? p.getBoundingClientRect() : null;
      if (r && r.width === 0 && r.height === 0) continue;
      seen.push({ n: n, vis: r && r.bottom > 0 && r.top < vh * 2 ? 0 : 1, y: r ? r.top : 0 });
    }
    seen.sort(function (a, b) { return a.vis - b.vis; });
    var total = 0, chunks = [], cur = '', cnt = 0, start = 0;
    for (var i = 0; i < seen.length && total < 60000; i++) {
      var t = seen[i].n.nodeValue.replace(/\s+/g, ' ').trim();
      if (t.length > 1200) t = t.slice(0, 1200);
      if (cnt && (cur.length + t.length > 1300 || cnt >= 40)) { chunks.push({ s: start, n: cnt, t: cur }); start += cnt; cur = ''; cnt = 0; }
      nodes.push(seen[i].n); orig.push(seen[i].n.nodeValue); changed.push(false);
      cur += (cnt ? '\n' : '') + '#' + (cnt + 1) + '# ' + t; cnt++; total += t.length;
    }
    if (cnt) chunks.push({ s: start, n: cnt, t: cur });
    return JSON.stringify(chunks);
  }
  /* Puts one translated piece back. Returns how many lines it placed. */
  function done(s, n, text) {
    var parts = String(text).split(/(?:^|\n)\s*#(\d+)#[ \t]?/), got = {}, i, placed = 0;
    for (i = 1; i + 1 < parts.length; i += 2) got[parseInt(parts[i], 10)] = parts[i + 1].replace(/\s+$/, '');
    for (i = 1; i <= n; i++) {
      var node = nodes[s + i - 1], t = got[i];
      if (!node || typeof t !== 'string' || !t) continue;
      var o = orig[s + i - 1], lead = (o.match(/^\s*/) || [''])[0], trail = (o.match(/\s*$/) || [''])[0];
      node.nodeValue = lead + t + trail; changed[s + i - 1] = true; placed++;
    }
    return placed;
  }
  function card(title, body) {
    var old = document.getElementById('orbit-tr-card'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'orbit-tr-card';
    d.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;background:#fff;color:#1b2433;border-radius:16px;padding:14px 16px;width:min(86vw,360px);max-height:50vh;overflow:auto;font:14px/1.45 system-ui,sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.35);white-space:pre-wrap';
    var h = document.createElement('div'); h.textContent = title; h.style.cssText = 'font-weight:700;margin-bottom:6px;color:#1a62e6';
    var b = document.createElement('div'); b.textContent = body;
    var x = document.createElement('button'); x.textContent = 'Close'; x.style.cssText = 'margin-top:10px;padding:6px 16px;border:0;border-radius:16px;background:#1a62e6;color:#fff;font-weight:600';
    x.addEventListener('click', function () { d.remove(); });
    d.appendChild(h); d.appendChild(b); d.appendChild(x); (document.body || document.documentElement).appendChild(d);
  }
  Object.defineProperty(window, '__orbitTr', { value: { begin: begin, done: done, restore: restore, toast: toast, card: card } });
})();
