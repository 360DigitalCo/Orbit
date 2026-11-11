// Injected into every page Orbit opens. The __PLACEHOLDERS__ are filled in by main.rs.
//
// Credits: the host lists come from EasyList/EasyPrivacy (The EasyList authors) and
// uBlock filters (Raymond Hill and contributors). The link-cleaning rules come from
// ClearURLs (Kevin Röbert and contributors). See CREDITS.md.
(function () {
  'use strict';
  if (window.__orbitInjected) return;
  try { Object.defineProperty(window, '__orbitInjected', { value: true }); } catch (e) { return; }

  var BLOCK_ALL = __BLOCK_ALL__;   // "\nhost\nhost\n" blobs, searched with indexOf
  var BLOCK_3P = __BLOCK_3P__;
  var ALLOW = __ALLOW__;
  var BLOCK = __BLOCK__;
  var STRIP = __STRIP__;
  var COSMETIC = __COSMETIC__;
  var CLEAR = __CLEARURLS__;
  var TOP = window.top === window;
  if (TOP && window.ipc) window.ipc.postMessage('alive');

  function listed(blob, host) { return blob.indexOf('\n' + host + '\n') !== -1; }

  var TWO_PART = ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'or', 'ne', 'go'];
  function site(h) {
    var p = String(h).split('.');
    if (p.length <= 2) return h;
    var tld = p[p.length - 1], sld = p[p.length - 2];
    var n = (tld.length === 2 && TWO_PART.indexOf(sld) !== -1) ? 3 : 2;
    return p.slice(-n).join('.');
  }

  function shouldBlock(reqHost, pageHost) {
    var h = String(reqHost || '').toLowerCase();
    var third = site(h) !== site(String(pageHost || '').toLowerCase());
    while (h) {
      if (listed(ALLOW, h)) return false;
      if (listed(BLOCK_ALL, h)) return true;
      if (third && listed(BLOCK_3P, h)) return true;
      var i = h.indexOf('.');
      if (i < 0) return false;
      h = h.slice(i + 1);
    }
    return false;
  }

  function urlBlocked(u) {
    try {
      var x = new URL(u, location.href);
      if (x.protocol !== 'http:' && x.protocol !== 'https:') return false;
      return shouldBlock(x.hostname, location.hostname);
    } catch (e) { return false; }
  }

  // ---- network blocking ---------------------------------------------------
  if (BLOCK) {
    var origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function (input) {
        var u = typeof input === 'string' ? input : (input && input.url) || '';
        if (urlBlocked(u)) return Promise.reject(new TypeError('Failed to fetch'));
        return origFetch.apply(this, arguments);
      };
    }

    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, u) {
      if (urlBlocked(String(u))) arguments[1] = 'about:blank';
      return origOpen.apply(this, arguments);
    };

    if (navigator.sendBeacon) {
      var origBeacon = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function (u, data) {
        return urlBlocked(String(u)) ? true : origBeacon(u, data);
      };
    }

    [window.HTMLScriptElement, window.HTMLImageElement, window.HTMLIFrameElement].forEach(function (C) {
      if (!C) return;
      var d = Object.getOwnPropertyDescriptor(C.prototype, 'src');
      if (!d || !d.set) return;
      Object.defineProperty(C.prototype, 'src', {
        configurable: true,
        enumerable: d.enumerable,
        get: d.get,
        set: function (v) { if (!urlBlocked(String(v))) d.set.call(this, v); }
      });
    });

    var origSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (String(name).toLowerCase() === 'src') {
        var t = this.tagName;
        if ((t === 'SCRIPT' || t === 'IMG' || t === 'IFRAME') && urlBlocked(String(value))) return;
      }
      return origSetAttr.call(this, name, value);
    };

    var WATCH = { SCRIPT: 1, IMG: 1, IFRAME: 1, EMBED: 1, SOURCE: 1 };
    var inspect = function (n) {
      if (!n || n.nodeType !== 1) return;
      if (WATCH[n.tagName]) {
        var u = n.src || n.getAttribute('src');
        if (u && urlBlocked(u)) n.remove();
      }
    };
    new MutationObserver(function (records) {
      records.forEach(function (r) {
        r.addedNodes.forEach(function (n) {
          inspect(n);
          if (n.querySelectorAll) n.querySelectorAll('script[src],img[src],iframe[src]').forEach(inspect);
        });
      });
    }).observe(document, { childList: true, subtree: true });
  }

  // ---- element hiding: ask the browser for this site's rules ----------------
  if (COSMETIC && TOP && (location.protocol === 'http:' || location.protocol === 'https:') && window.ipc) {
    window.ipc.postMessage('cosmetic:' + location.hostname);
  }

  // ---- tracking parameters (ClearURLs rules) ---------------------------------
  if (STRIP && TOP) {
    var providers = [];
    try {
      var P = CLEAR.providers || {};
      Object.keys(P).forEach(function (k) {
        var p = P[k];
        if (!p || p.completeProvider) return;
        try {
          providers.push({
            pat: new RegExp(p.urlPattern, 'i'),
            ex: p.exceptions || [],
            rules: (p.rules || []).concat(p.referralMarketing || []),
            raw: p.rawRules || []
          });
        } catch (e) {}
      });
    } catch (e) {}

    var clean = function (u) {
      var x;
      try { x = new URL(u, location.href); } catch (e) { return u; }
      if (x.protocol !== 'http:' && x.protocol !== 'https:') return u;
      var changed = false;
      providers.forEach(function (p) {
        if (!p.pat.test(x.href)) return;
        for (var i = 0; i < p.ex.length; i++) {
          try { if (new RegExp(p.ex[i], 'i').test(x.href)) return; } catch (e) {}
        }
        p.rules.forEach(function (r) {
          var re;
          try { re = new RegExp('^(?:' + r + ')$', 'i'); } catch (e) { return; }
          Array.from(x.searchParams.keys()).forEach(function (key) {
            if (re.test(key)) { x.searchParams.delete(key); changed = true; }
          });
        });
        p.raw.forEach(function (r) {
          try {
            var next = x.href.replace(new RegExp(r, 'gi'), '');
            if (next !== x.href) { x = new URL(next); changed = true; }
          } catch (e) {}
        });
      });
      return changed ? x.href : u;
    };

    var fixLink = function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var c = clean(a.href);
      if (c !== a.href) a.href = c;
    };
    document.addEventListener('click', fixLink, true);
    document.addEventListener('auxclick', fixLink, true);
    try {
      var here = clean(location.href);
      if (here !== location.href) history.replaceState(history.state, '', here);
    } catch (e) {}
  }

  // ---- pop-ups, file pickers and the right-click menu: drawn by Orbit -------------------
  // Nothing here lets the system or the web engine draw its own window. A blocking request to
  // Orbit's own address (it never touches the network) waits while Orbit shows its dialog.
  // If that request cannot be made (a page's security policy forbids it), alert() falls back to a
  // small in-page box, confirm() answers "cancel" and prompt() answers "no value".
  var HOOK = __HOOK__, TOKEN = __TOKEN__;
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;

  function ask(kind, msg, def) {
    try {
      var x = new XMLHttpRequest();
      x.open('GET', HOOK + '/dialog?k=' + TOKEN + '&kind=' + kind +
        '&host=' + encodeURIComponent(location.host || '') +
        '&msg=' + encodeURIComponent(String(msg).slice(0, 2000)) +
        '&def=' + encodeURIComponent(String(def == null ? '' : def).slice(0, 500)) +
        '&t=' + Date.now(), false);
      x.send();
      return x.status === 200 ? JSON.parse(x.responseText) : null;
    } catch (e) { return null; }
  }

  function softAlert(msg) {
    var show = function () {
      var host = document.createElement('div');
      host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;display:flex;align-items:flex-start;justify-content:center;padding-top:14vh;background:rgba(10,20,40,.35);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif';
      var root = host.attachShadow ? host.attachShadow({ mode: 'closed' }) : host;
      var box = document.createElement('div');
      box.style.cssText = 'min-width:280px;max-width:min(440px,90vw);padding:18px 20px;border-radius:14px;background:#fff;color:#1b2433;box-shadow:0 12px 40px rgba(16,32,70,.35)';
      var h = document.createElement('div');
      h.textContent = (location.host || 'This page') + ' says';
      h.style.cssText = 'font-weight:600;margin-bottom:8px;color:#55607a;font-size:12px';
      var p = document.createElement('div');
      p.textContent = String(msg === undefined ? '' : msg);
      p.style.cssText = 'white-space:pre-wrap;word-break:break-word;max-height:50vh;overflow:auto';
      var b = document.createElement('button');
      b.textContent = 'OK';
      b.style.cssText = 'display:block;margin:16px 0 0 auto;padding:7px 22px;border:0;border-radius:18px;background:#1a62e6;color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer';
      var done = function () { host.remove(); };
      b.addEventListener('click', done);
      host.addEventListener('keydown', function (e) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); done(); } });
      box.appendChild(h); box.appendChild(p); box.appendChild(b); root.appendChild(box);
      (document.body || document.documentElement).appendChild(host);
      b.focus();
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  window.alert = function (msg) {
    if (!ask('alert', msg === undefined ? '' : msg)) softAlert(msg);
  };
  window.confirm = function (msg) {
    var r = ask('confirm', msg === undefined ? '' : msg);
    return !!(r && r.ok);
  };
  window.prompt = function (msg, def) {
    var r = ask('prompt', msg === undefined ? '' : msg, def);
    return r && r.ok ? String(r.text) : null;
  };
  window.print = function () { window.alert('Printing is not available in Orbit yet.'); };

  // ---- file inputs: Orbit's own picker ----------------------------------------------------
  var pickReq = 0, pickInputs = {};
  function pickFor(input) {
    if (!window.ipc) return;           // a frame without a link to the browser cannot pick
    var req = ++pickReq;
    pickInputs[req] = input;
    window.ipc.postMessage('pick:' + JSON.stringify({
      req: req, multiple: !!input.multiple, accept: String(input.accept || ''), host: location.host || ''
    }));
  }
  try {
    Object.defineProperty(window, '__op' + TOKEN, {
      enumerable: false,
      value: function (req, files) {
        var input = pickInputs[req];
        delete pickInputs[req];
        if (!input) return;
        if (!files || !files.length) { input.dispatchEvent(new Event('cancel', { bubbles: true })); return; }
        Promise.all(files.map(function (f) {
          return nativeFetch(HOOK + '/file?k=' + TOKEN + '&id=' + f.id)
            .then(function (r) { return r.blob(); })
            .then(function (b) { return new File([b], f.name, { type: b.type }); });
        })).then(function (list) {
          var dt = new DataTransfer();
          list.forEach(function (f) { dt.items.add(f); });
          input.files = dt.files;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }).catch(function () {});
      }
    });
  } catch (e) {}
  document.addEventListener('click', function (e) {
    var t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (t && t.tagName === 'INPUT' && t.type === 'file') { e.preventDefault(); pickFor(t); }
  }, true);
  try {
    var origClick = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () {
      if (this.type === 'file') { pickFor(this); return; }
      return origClick.apply(this, arguments);
    };
    if (HTMLInputElement.prototype.showPicker) {
      var origShow = HTMLInputElement.prototype.showPicker;
      HTMLInputElement.prototype.showPicker = function () {
        if (this.type === 'file') { pickFor(this); return; }
        return origShow.apply(this, arguments);
      };
    }
  } catch (e) {}

  // ---- right-click menu ------------------------------------------------------------------
  var menuHost = null;
  function closeMenu() { if (menuHost) { menuHost.remove(); menuHost = null; } }
  function copyText(t) {
    try { navigator.clipboard.writeText(t); return; } catch (e) {}
    var a = document.createElement('textarea');
    a.value = t; a.style.cssText = 'position:fixed;left:-999px';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); } catch (e) {}
    a.remove();
  }
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    closeMenu();
    var t = (e.composedPath && e.composedPath()[0]) || e.target;
    var link = t && t.closest ? t.closest('a[href]') : null;
    var img = t && t.tagName === 'IMG' ? t : null;
    var editable = !!(t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'file')));
    var sel = String(window.getSelection ? window.getSelection() : '');
    var items = [];
    if (link) {
      items.push(['Open link in new tab', function () { if (window.ipc) window.ipc.postMessage('open:' + link.href); }]);
      items.push(['Copy link address', function () { copyText(link.href); }]);
    }
    if (img && img.src) {
      items.push(['Open image in new tab', function () { if (window.ipc) window.ipc.postMessage('open:' + img.src); }]);
      items.push(['Copy image address', function () { copyText(img.src); }]);
    }
    if (items.length) items.push(null);
    if (editable) {
      items.push(['Cut', function () { document.execCommand('cut'); }]);
      items.push(['Copy', function () { document.execCommand('copy'); }]);
      items.push(['Select all', function () { try { t.select ? t.select() : document.execCommand('selectAll'); } catch (x) {} }]);
    } else {
      if (sel) items.push(['Copy', function () { copyText(sel); }]);
      items.push(['Select all', function () { document.execCommand('selectAll'); }]);
    }
    if (TOP && window.ipc) {
      items.push(null);
      items.push(['Back', function () { window.ipc.postMessage('back'); }]);
      items.push(['Forward', function () { window.ipc.postMessage('forward'); }]);
      items.push(['Reload', function () { window.ipc.postMessage('reload'); }]);
    }
    var host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0';
    var root = host.attachShadow ? host.attachShadow({ mode: 'closed' }) : host;
    var st = document.createElement('style');
    st.textContent = '.m{position:fixed;min-width:190px;padding:6px;border:1px solid #cdd7e8;border-radius:12px;background:#fff;color:#1b2433;box-shadow:0 8px 28px rgba(16,32,70,.22);font:14px system-ui,-apple-system,"Segoe UI",sans-serif}' +
      '.m button{display:block;width:100%;padding:7px 12px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;text-align:left;cursor:default}' +
      '.m button:hover{background:rgba(26,98,230,.12);color:#1a62e6}.m hr{border:0;height:1px;margin:5px 4px;background:#cdd7e8}' +
      '@media (prefers-color-scheme:dark){.m{background:#1f2735;color:#e8edf7;border-color:#2c3649}.m button:hover{background:rgba(111,163,255,.16);color:#6fa3ff}.m hr{background:#2c3649}}';
    var m = document.createElement('div');
    m.className = 'm';
    items.forEach(function (it) {
      if (!it) { m.appendChild(document.createElement('hr')); return; }
      var b = document.createElement('button');
      b.textContent = it[0];
      b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      b.addEventListener('click', function () { closeMenu(); it[1](); });
      m.appendChild(b);
    });
    root.appendChild(st); root.appendChild(m);
    (document.body || document.documentElement).appendChild(host);
    var w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(4, Math.min(e.clientX, window.innerWidth - w - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(e.clientY, window.innerHeight - h - 4)) + 'px';
    menuHost = host;
  }, true);
  ['mousedown', 'wheel', 'keydown', 'blur', 'resize'].forEach(function (n) {
    window.addEventListener(n, function (e) {
      if (menuHost && !(n === 'mousedown' && e.target === menuHost)) closeMenu();
    }, true);
  });

  // ---- find in page ------------------------------------------------------------------------
  var findHost = null, findInput, findCount, findCase;
  function countMatches(q, matchCase) {
    if (!q) return 0;
    var n = 0, needle = matchCase ? q : q.toLowerCase();
    var w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode: function (t) {
        var p = t.parentNode && t.parentNode.nodeName;
        return p === 'SCRIPT' || p === 'STYLE' || p === 'NOSCRIPT' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    while (w.nextNode()) {
      var t = matchCase ? w.currentNode.nodeValue : w.currentNode.nodeValue.toLowerCase(), i = -1;
      while ((i = t.indexOf(needle, i + 1)) >= 0) n++;
    }
    return n;
  }
  function findGo(backwards) {
    var q = findInput.value;
    if (!q) { findCount.textContent = ''; return; }
    var total = countMatches(q, findCase.checked);
    var ok = window.find ? window.find(q, findCase.checked, !!backwards, true, false, false, false) : false;
    findCount.textContent = ok ? total + ' match' + (total === 1 ? '' : 'es') : 'No matches';
  }
  function closeFind() {
    if (findHost) { findHost.remove(); findHost = null; }
    try { window.getSelection().removeAllRanges(); } catch (e) {}
  }
  function openFind() {
    if (findHost) { findInput.focus(); findInput.select(); return; }
    findHost = document.createElement('div');
    findHost.style.cssText = 'all:initial;position:fixed;top:8px;right:16px;z-index:2147483647';
    var root = findHost.attachShadow ? findHost.attachShadow({ mode: 'closed' }) : findHost;
    var st = document.createElement('style');
    st.textContent = '.f{display:flex;align-items:center;gap:6px;padding:6px 8px;border:1px solid #cdd7e8;border-radius:12px;background:#fff;color:#1b2433;box-shadow:0 8px 28px rgba(16,32,70,.22);font:13px system-ui,-apple-system,"Segoe UI",sans-serif;animation:in .14s ease-out}' +
      '@keyframes in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}' +
      'input[type=text]{width:190px;border:1px solid #cdd7e8;border-radius:8px;padding:4px 8px;font:inherit;background:#fff;color:inherit;outline:none}input[type=text]:focus{border-color:#1a62e6}' +
      'button{border:0;border-radius:8px;background:none;color:inherit;font:inherit;padding:3px 8px;cursor:pointer}button:hover{background:rgba(26,98,230,.12)}.c{min-width:70px;color:#55607a;font-size:12px}label{font-size:12px;color:#55607a}' +
      '@media (prefers-color-scheme:dark){.f{background:#1f2735;color:#e8edf7;border-color:#2c3649}input[type=text]{background:#161c27;border-color:#2c3649}.c,label{color:#aab4c8}}';
    var box = document.createElement('div'); box.className = 'f';
    findInput = document.createElement('input'); findInput.type = 'text'; findInput.placeholder = 'Find in page';
    findCount = document.createElement('span'); findCount.className = 'c';
    var prev = document.createElement('button'); prev.textContent = '\u2191'; prev.title = 'Previous (Shift+Enter)';
    var next = document.createElement('button'); next.textContent = '\u2193'; next.title = 'Next (Enter)';
    var x = document.createElement('button'); x.textContent = '\u2715'; x.title = 'Close (Esc)';
    var lab = document.createElement('label'); findCase = document.createElement('input'); findCase.type = 'checkbox';
    lab.appendChild(findCase); lab.appendChild(document.createTextNode(' Aa'));
    [findInput, findCount, lab, prev, next, x].forEach(function (c) { box.appendChild(c); });
    root.appendChild(st); root.appendChild(box);
    (document.body || document.documentElement).appendChild(findHost);
    findInput.addEventListener('input', function () { findGo(false); });
    findCase.addEventListener('change', function () { findGo(false); });
    findInput.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); findGo(e.shiftKey); }
      else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
    });
    prev.addEventListener('click', function () { findGo(true); });
    next.addEventListener('click', function () { findGo(false); });
    x.addEventListener('click', closeFind);
    var sel = String(window.getSelection ? window.getSelection() : '');
    if (sel && sel.length < 100) findInput.value = sel;
    findInput.focus(); findInput.select();
    if (findInput.value) findGo(false);
  }

  // ---- media: what is playing, and remote control from the toolbar ----------------------------
  var mediaState = '';
  var mediaHandlers = {};
  try {
    if (navigator.mediaSession && navigator.mediaSession.setActionHandler) {
      var origSet = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
      navigator.mediaSession.setActionHandler = function (action, fn) { mediaHandlers[action] = fn; return origSet(action, fn); };
    }
  } catch (e) {}
  function mediaEls() { return Array.prototype.slice.call(document.querySelectorAll('video,audio')); }
  function reportMedia() {
    if (!TOP || !window.ipc) return;
    var els = mediaEls().filter(function (m) { return !m.ended && (m.currentTime > 0 || !m.paused); });
    var playing = els.some(function (m) { return !m.paused; });
    var any = els.length > 0;
    var muted = any && els.every(function (m) { return m.muted || m.volume === 0; });
    var md = navigator.mediaSession && navigator.mediaSession.metadata;
    var info = JSON.stringify({
      on: any, playing: playing, muted: muted,
      title: (md && md.title) || document.title || location.hostname,
      artist: (md && md.artist) || location.hostname,
      art: md && md.artwork && md.artwork[0] ? md.artwork[0].src : '',
      next: !!mediaHandlers.nexttrack, prev: !!mediaHandlers.previoustrack
    });
    if (info !== mediaState) { mediaState = info; window.ipc.postMessage('media:' + info); }
  }
  ['play', 'pause', 'ended', 'volumechange', 'loadedmetadata'].forEach(function (n) {
    document.addEventListener(n, function () { setTimeout(reportMedia, 50); }, true);
  });
  setInterval(function () { if (mediaEls().length || mediaState) reportMedia(); }, 4000);
  if (TOP) {
    try {
      Object.defineProperty(window, '__om' + TOKEN, {
        enumerable: false,
        value: function (cmd) {
          var els = mediaEls().filter(function (m) { return !m.ended && (m.currentTime > 0 || !m.paused); });
          if (cmd === 'toggle') {
            var anyPlaying = els.some(function (m) { return !m.paused; });
            els.forEach(function (m) { if (anyPlaying) m.pause(); else m.play(); });
          } else if (cmd === 'mute') {
            var allMuted = els.every(function (m) { return m.muted; });
            els.forEach(function (m) { m.muted = !allMuted; });
          } else if (cmd === 'next' && mediaHandlers.nexttrack) { try { mediaHandlers.nexttrack({ action: 'nexttrack' }); } catch (e) {} }
          else if (cmd === 'prev' && mediaHandlers.previoustrack) { try { mediaHandlers.previoustrack({ action: 'previoustrack' }); } catch (e) {} }
          else if (cmd === 'back10') els.forEach(function (m) { m.currentTime = Math.max(0, m.currentTime - 10); });
          else if (cmd === 'fwd10') els.forEach(function (m) { m.currentTime += 10; });
          setTimeout(reportMedia, 80);
        }
      });
    } catch (e) {}
  }

  // ---- keyboard shortcuts forwarded to the browser ---------------------------------------------
  /*__KEYS__*/
  if (TOP) {
    window.addEventListener('keydown', function (e) {
      var mod = e.ctrlKey || e.metaKey, fk = String(e.key || '').toLowerCase();
      if (mod && !e.altKey && !e.shiftKey && fk === 'f') { e.preventDefault(); openFind(); return; }
      if (findHost && (e.key === 'F3' || (mod && fk === 'g'))) { e.preventDefault(); findGo(e.shiftKey); return; }
      if (!findHost && (e.key === 'F3' || (mod && fk === 'g'))) { e.preventDefault(); openFind(); return; }
      var k = orbitKeyCmd(e);
      if (k && window.ipc) {
        e.preventDefault();
        window.ipc.postMessage(k);
      }
    }, true);
  }
})();
