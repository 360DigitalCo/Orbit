function (d) {
  // Draws a copy of one of Orbit's own popups (menus, dialogs, the command palette) inside the
  // page that is showing, so the page never has to be hidden while a popup is open. The copy
  // lives in a closed shadow root; clicks and keys in it are sent back to Orbit's toolbar,
  // which runs the real popup.
  try {
    var MK = __MK__;
    var G = (window.__om = window.__om || {});
    var oldHost = document.getElementById('__orbit_mirror');
    if (!d) {
      if (oldHost) oldHost.remove();
      if (G.out) { window.removeEventListener('mousedown', G.out, true); G.out = null; }
      G.css = null; G.root = null;
      return;
    }
    // Builds the popup from a plain description (tag, attributes, children) with DOM calls only.
    // Turning a string into HTML (DOMParser, innerHTML) is refused by pages that set a Trusted
    // Types policy, which is most large sites.
    var SKIP = /^(script|style|link|iframe|object|embed|base|meta|template)$/i;
    function build(o) {
      if (typeof o.t === 'string') return document.createTextNode(o.t);
      var el = o.ns ? document.createElementNS(o.ns, o.n) : document.createElement(o.n);
      (o.a || []).forEach(function (kv) {
        var k = String(kv[0]);
        if (/^on/i.test(k) || /^(srcdoc|formaction)$/i.test(k)) return;
        if (k === 'style') { el.style.cssText = kv[1]; return; }
        try { el.setAttribute(k, kv[1]); } catch (e1) {}
      });
      (o.c || []).forEach(function (ch) { if (typeof ch.t === 'string' || !SKIP.test(ch.n || '')) el.appendChild(build(ch)); });
      return el;
    }
    var post = function (o) {
      try {
        var s = JSON.stringify(o);
        window.ipc.postMessage(d.internal ? JSON.stringify({ cmd: 'mirror_ev', text: s }) : 'mirror:' + MK + '\n' + s);
      } catch (e) {}
    };
    var first = !oldHost;
    var keep = null;
    if (oldHost && G.root) {
      var ae = G.root.activeElement;
      if (ae && ae.getAttribute) keep = { mid: ae.getAttribute('data-mid'), v: ae.value, a: ae.selectionStart, b: ae.selectionEnd };
      oldHost.remove();
    }
    if (d.css) G.css = d.css;
    var host = document.createElement('div');
    host.id = '__orbit_mirror';
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0';
    Object.keys(d.attrs || {}).forEach(function (k) { host.setAttribute('data-' + k, d.attrs[k]); });
    var root = host.attachShadow({ mode: 'closed' });
    G.root = root;
    // The stylesheet goes in through the style object model, not a <style> tag, so a page's
    // style-src policy cannot block it.
    var cssAll = (G.css || '') + '\n.__b{position:fixed!important;inset:0!important;width:auto!important;height:auto!important;margin:0!important;padding:0!important;background:transparent!important;overflow:visible!important;pointer-events:none!important}.__w{position:absolute;pointer-events:auto}';
    try { var sheet = new CSSStyleSheet(); sheet.replaceSync(cssAll); root.adoptedStyleSheets = [sheet]; }
    catch (e0) { var st = document.createElement('style'); st.textContent = cssAll; root.appendChild(st); }
    var body = document.createElement('div');
    body.className = '__b ' + (d.bodyClass || '').replace(/\boverlay\b/, '');
    d.parts.forEach(function (p) {
      var w = document.createElement('div');
      w.className = '__w';
      if (p.full) w.style.cssText = 'left:0;top:0;right:0;bottom:0';
      else {
        var x = Math.max(4, Math.min(p.x - d.ox, window.innerWidth - p.w - 4));
        var y = Math.max(4, Math.min(p.y - d.oy, window.innerHeight - p.h - 4));
        w.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + p.w + 'px;height:' + p.h + 'px';
      }
      var el = build(p.tree);
      el.style.cssText += ';position:' + (p.full ? 'absolute' : 'absolute') + '!important;left:0!important;top:0!important;' +
        (p.full ? 'right:0!important;bottom:0!important;width:auto!important;height:auto!important;' : 'right:auto!important;bottom:auto!important;width:' + p.w + 'px!important;height:' + p.h + 'px!important;') +
        'margin:0!important;transform:none!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important;animation:none!important';
      if (p.full) w.style.pointerEvents = 'auto';
      w.appendChild(el);
      body.appendChild(w);
    });
    root.appendChild(body);
    var mid = function (e) { var n = e.target.closest ? e.target.closest('[data-mid]') : null; return n ? n.getAttribute('data-mid') : ''; };
    root.addEventListener('click', function (e) { e.stopPropagation(); post({ t: 'click', mid: mid(e) }); });
    root.addEventListener('input', function (e) { e.stopPropagation(); post({ t: 'input', mid: mid(e), v: e.target.value }); });
    root.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (/^(Enter|Escape|ArrowUp|ArrowDown|Tab)$/.test(e.key)) { e.preventDefault(); post({ t: 'key', mid: mid(e), key: e.key, shift: e.shiftKey }); }
    });
    ['keyup', 'keypress', 'mouseup', 'pointerdown', 'pointerup', 'contextmenu'].forEach(function (n) { root.addEventListener(n, function (e) { e.stopPropagation(); }); });
    (document.documentElement || document.body).appendChild(host);
    if (!G.out) {
      G.out = function (e) {
        var h = document.getElementById('__orbit_mirror');
        if (h && e.composedPath().indexOf(h) < 0) post({ t: 'outside' });
      };
      window.addEventListener('mousedown', G.out, true);
    }
    if (keep && keep.mid) {
      var n = root.querySelector('[data-mid="' + keep.mid + '"]');
      if (n && n.focus) { n.focus(); try { n.setSelectionRange(keep.a, keep.b); } catch (e) {} }
    } else if (first) {
      var inp = root.querySelector('input:not([type=hidden]):not([type=checkbox]),textarea');
      if (inp) inp.focus();
    }
    post({ t: 'ok' });
  } catch (e) {
    try { window.ipc.postMessage(d && d.internal ? JSON.stringify({ cmd: 'mirror_ev', text: '{"t":"fail"}' }) : 'mirror:' + MK + '\n{"t":"fail"}'); } catch (x) {}
  }
}
