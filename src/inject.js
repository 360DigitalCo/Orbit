// Injected into every page Orbit opens. The __PLACEHOLDERS__ are filled in by main.rs.
//
// Credits: the host lists come from EasyList/EasyPrivacy (The EasyList authors) and
// uBlock filters (Raymond Hill and contributors). The link-cleaning rules come from
// ClearURLs (Kevin Röbert and contributors). See CREDITS.md.
(function () {
  'use strict';
  function __od(s) { var m = window.__orbitScheme; if (m === 'light') return ''; if (m === 'dark') return s.replace(/^@media \(prefers-color-scheme:dark\)\{/, '').replace(/\}$/, ''); return s; }
  if (window.__orbitInjected) return;
  try { Object.defineProperty(window, '__orbitInjected', { value: true }); } catch (e) { return; }

  var BLOCK_ALL = __BLOCK_ALL__;
  var BLOCK_3P = __BLOCK_3P__;
  var ALLOW = __ALLOW__;
  var BLOCK = __BLOCK__;
  var PRELOAD = __PRELOAD__;
  var STRIP = __STRIP__;
  var HTTPSONLY = __HTTPSONLY__;
  var COSMETIC = __COSMETIC__;
  var CLEAR = __CLEARURLS__;
  var TOP = window.top === window;

  // Always use HTTPS: an http:// page first checks that the secure version of the same address answers.
  // If it does, the page moves there; if not, it stays as it is, so nothing is ever left unreachable.
  if (HTTPSONLY && TOP && location.protocol === 'http:') {
    (function () {
      var h = location.hostname;
      if (!h || h === 'localhost' || /^[\d.]+$/.test(h) || /^\[/.test(h) || /\.(local|lan|internal|test|localhost)$/.test(h) || h.indexOf('.') < 0) return;
      var key = 'orbit-no-https:' + h;
      try { if (sessionStorage.getItem(key)) return; } catch (e) {}
      var target = 'https://' + location.host + location.pathname + location.search + location.hash;
      var ctl = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 4000);
      fetch('https://' + location.host + '/', { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined })
        .then(function () { clearTimeout(timer); location.replace(target); })
        .catch(function () { clearTimeout(timer); try { sessionStorage.setItem(key, '1'); } catch (e) {} });
    })();
  }

  // A new page fades in from the view's own background instead of flashing white, and the page
  // cannot be dragged past its edges.
  try {
    var de = document.documentElement;
    if (de) {
      var fs = document.createElement('style');
      fs.textContent = 'html,body{overscroll-behavior:none}' + (TOP ? 'html{opacity:0 !important}' : '');
      de.appendChild(fs);
      if (TOP) {
        var shown = false;
        var reveal = function () {
          if (shown) return; shown = true;
          fs.textContent = 'html,body{overscroll-behavior:none}html{opacity:1;transition:opacity .28s ease}';
          setTimeout(function () { fs.textContent = 'html,body{overscroll-behavior:none}'; }, 400);
        };
        document.addEventListener('DOMContentLoaded', function () { requestAnimationFrame(function () { requestAnimationFrame(reveal); }); });
        window.addEventListener('load', reveal);
        setTimeout(reveal, 1500);
      }
    }
  } catch (e) {}
  if (TOP && window.ipc) window.ipc.postMessage('alive');

  // The blobs hold sorted host names, one per line, with a newline in front and behind.
  function listed(blob, host) {
    var lo = 1, hi = blob.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      var start = blob.lastIndexOf('\n', mid - 1) + 1;
      var end = blob.indexOf('\n', mid);
      var line = blob.slice(start, end);
      if (line === host) return true;
      if (line < host) lo = end + 1; else hi = start;
    }
    return false;
  }

  var TWO_PART = ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'or', 'ne', 'go'];
  function site(h) {
    var p = String(h).split('.');
    if (p.length <= 2) return h;
    var tld = p[p.length - 1], sld = p[p.length - 2];
    var n = (tld.length === 2 && TWO_PART.indexOf(sld) !== -1) ? 3 : 2;
    return p.slice(-n).join('.');
  }

  // Ad networks blocked as a whole when a page from another site loads them.
  var AD_APEX = { 'googlesyndication.com': 1, 'googleadservices.com': 1, 'doubleclick.net': 1 };
  function shouldBlock(reqHost, pageHost) {
    var h = String(reqHost || '').toLowerCase();
    var third = site(h) !== site(String(pageHost || '').toLowerCase());
    while (h) {
      if (listed(ALLOW, h)) return false;
      if (listed(BLOCK_ALL, h)) return true;
      if (third && (AD_APEX[h] === 1 || listed(BLOCK_3P, h))) return true;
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

  // ---- what the tab hover card shows: the page's own preview image and description ------
  if (TOP && (location.protocol === 'http:' || location.protocol === 'https:') && window.ipc) {
    var sendMeta = function () {
      try {
        var pick = function (sel) { var m = document.querySelector(sel); return m ? (m.getAttribute('content') || '') : ''; };
        var img = pick('meta[property="og:image"]') || pick('meta[name="twitter:image"]');
        if (img) { try { img = new URL(img, location.href).href; } catch (e) { img = ''; } }
        var desc = pick('meta[property="og:description"]') || pick('meta[name="description"]');
        var ic = document.querySelector('link[rel~="icon"][href], link[rel="apple-touch-icon"][href]'), icon = '';
        try { icon = new URL(ic ? ic.getAttribute('href') : '/favicon.ico', location.href).href; } catch (e) {}
        if (!/^https?:/i.test(icon)) icon = '';
        window.ipc.postMessage('meta:' + JSON.stringify({ image: img.slice(0, 600), desc: desc.slice(0, 200), icon: icon.slice(0, 600) }));
      } catch (e) {}
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sendMeta); else sendMeta();
    // Page memory for the tab hover card. This is the script heap the engine reports for the page,
    // not the whole tab process, so it is a floor.
    if (performance && performance.memory) {
      var sendMem = function () {
        try { window.ipc.postMessage('meta:' + JSON.stringify({ mem: Math.round(performance.memory.usedJSHeapSize / 1048576) })); } catch (e) {}
      };
      setTimeout(sendMem, 2500);
      setInterval(sendMem, 10000);
    }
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

  // Google's full-screen "vignette" ad. The network rules above stop its script loading; this clears what is
  // left if one still appears: the overlay, the page lock it sets, and the #google_vignette suffix it
  // puts on the address.
  if (BLOCK && TOP) {
    var VIG = 'ins.adsbygoogle[data-vignette-loaded], ins.adsbygoogle[data-ad-status="filled"][data-anchor-shown], iframe[id^="google_ads_iframe"][style*="fixed"], div[id^="google_ads_iframe"][style*="fixed"], .google-vignette, #google-vignette';
    var vs = document.createElement('style');
    vs.textContent = VIG + '{display:none!important}';
    (document.head || document.documentElement).appendChild(vs);
    var unlock = function () {
      var shown = false;
      try { shown = !!document.querySelector(VIG) || /#google_vignette/.test(location.hash); } catch (e) {}
      if (!shown) return;
      [document.documentElement, document.body].forEach(function (n) {
        if (n && n.style) { n.style.setProperty('overflow', 'auto', 'important'); n.style.setProperty('position', 'static', 'important'); }
      });
    };
    var tidy = function () {
      if (location.hash.indexOf('google_vignette') >= 0) {
        try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
      }
      unlock();
    };
    window.addEventListener('hashchange', tidy);
    window.addEventListener('popstate', tidy);
    window.addEventListener('pageshow', tidy);
    new MutationObserver(function () { unlock(); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-vignette-loaded', 'data-anchor-shown'] });
    tidy();
  }

  // Preloading, as Chrome does it: pages you are likely to open next are fetched ahead of time
  // (speculation rules, when the engine supports them), and the connection to a link's site is opened
  // while the pointer is still on the way to it. Off when the system asks to save data.
  if (PRELOAD && TOP && /^https?:$/.test(location.protocol)) {
    var cx = navigator.connection;
    if (!(cx && (cx.saveData || /(^|-)2g$/.test(cx.effectiveType || '')))) {
      try {
        if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
          var sr = document.createElement('script');
          sr.type = 'speculationrules';
          sr.textContent = JSON.stringify({
            prefetch: [{
              where: { and: [
                { href_matches: '/*' },
                { not: { or: [
                  { href_matches: '/*(logout|signout|sign-out|log-out|signoff|delete|remove|unsubscribe|checkout|cart|download)*' },
                  { selector_matches: '[rel~="nofollow"], [download], [target="_blank"]' }
                ] } }
              ] },
              eagerness: 'moderate'
            }]
          });
          (document.head || document.documentElement).appendChild(sr);
        }
      } catch (e) {}
      var warmed = {}, warmedN = 0, hoverT = 0;
      var warmLink = function (e) {
        var a = e.target && e.target.closest && e.target.closest('a[href]');
        if (!a || !/^https?:$/.test(a.protocol) || a.origin === location.origin || warmed[a.origin] || warmedN > 12) return;
        if (BLOCK && urlBlocked(a.href)) return;
        warmed[a.origin] = 1; warmedN++;
        var l = document.createElement('link'); l.rel = 'preconnect'; l.href = a.origin;
        (document.head || document.documentElement).appendChild(l);
      };
      document.addEventListener('pointerdown', warmLink, { capture: true, passive: true });
      document.addEventListener('mouseover', function (e) { clearTimeout(hoverT); hoverT = setTimeout(function () { warmLink(e); }, 80); }, { capture: true, passive: true });
    }
  }

  // Ctrl-click (Cmd on a Mac) and middle-click open a link in a background tab, like Chrome.
  // The tab opens next to the others and the page you are reading stays in front.
  if (TOP) {
    var bgOpen = function (e) {
      if (e.defaultPrevented) return;
      var wheel = e.type === 'auxclick' && e.button === 1;
      var mod = e.type === 'click' && e.button === 0 && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
      if (!wheel && !mod) return;
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a || !/^https?:/i.test(a.href)) return;
      e.preventDefault(); e.stopPropagation();
      post('bgtab:' + MSGKEY + '\n' + a.href);
    };
    document.addEventListener('click', bgOpen, true);
    document.addEventListener('auxclick', bgOpen, true);
  }

  // ---- pop-ups, file pickers and the right-click menu: drawn by Orbit -------------------
  // Nothing here lets the system or the web engine draw its own window. A blocking request to
  // Orbit's own address (it never touches the network) waits while Orbit shows its dialog.
  // If that request cannot be made (a page's security policy forbids it), alert() falls back to a
  // small in-page box, confirm() answers "cancel" and prompt() answers "no value".
  var HOOK = __HOOK__, TOKEN = __TOKEN__, MSGKEY = __MSGKEY__, SLOT = __SLOT__;
  // Everything the secrets travel through is captured now, before any page script runs, so a page
  // that later replaces XMLHttpRequest or window.ipc.postMessage cannot read them.
  var XHR = window.XMLHttpRequest, XP = XHR.prototype, xOpen = XP.open, xSend = XP.send, xHdr = XP.setRequestHeader;
  var xStat = Object.getOwnPropertyDescriptor(XP, 'status').get, xText = Object.getOwnPropertyDescriptor(XP, 'responseText').get;
  var ipcPost = window.ipc && window.ipc.postMessage ? window.ipc.postMessage.bind(window.ipc) : null;
  function hookGet(url) {
    var x = new XHR();
    xOpen.call(x, 'GET', url, false);
    xHdr.call(x, 'X-Orbit-K', TOKEN);
    xSend.call(x);
    return { status: xStat.call(x), text: xText.call(x) };
  }
  try { Object.defineProperty(window, '__orbitLang', { value: __LANG__ }); } catch (e) {}
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;

  function ask(kind, msg, def) {
    try {
      var x = hookGet(HOOK + '/dialog?kind=' + kind +
        '&msg=' + encodeURIComponent(String(msg).slice(0, 2000)) +
        '&def=' + encodeURIComponent(String(def == null ? '' : def).slice(0, 500)) +
        '&t=' + Date.now());
      return x.status === 200 ? JSON.parse(x.text) : null;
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
  window.print = function () {
    try { window.ipc.postMessage('print'); } catch (e) {}
  };
  try { Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: function () { return true; }, configurable: true }); } catch (e) {}

  // ---- per-site permissions and saved logins --------------------------------------------------
  // Both answer from Orbit's own hook address. The site is taken from the request itself, so a
  // page can only ever read or change the settings and logins of its own address.
  function hookJson(path) {
    try {
      var x = hookGet(HOOK + path + (path.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now());
      return x.status === 200 ? JSON.parse(x.text) : null;
    } catch (e) { return null; }
  }
  var PERM_TEXT = { camera: 'use your camera', microphone: 'use your microphone', location: 'know your location',
    notifications: 'show notifications', clipboard: 'read what you copied' };
  function permit(key) {
    var r = hookJson('/perm?p=' + key), v = r ? r.v : 'ask';
    if (v === 'allow') return true;
    if (v === 'block') return false;
    // Orbit words the question itself and records a yes itself; the page only gets the answer.
    var a = ask('perm', '', key);
    if (a && a.ok) { r = hookJson('/perm?p=' + key); return !!(r && r.v === 'allow'); }
    return false;
  }
  function denied() { return new DOMException('Permission denied', 'NotAllowedError'); }
  try {
    var pmd = navigator.mediaDevices;
    if (pmd && pmd.getUserMedia) {
      var pgum = pmd.getUserMedia.bind(pmd);
      pmd.getUserMedia = function (c) {
        c = c || {};
        if (c.video && !permit('camera')) return Promise.reject(denied());
        if (c.audio && !permit('microphone')) return Promise.reject(denied());
        return pgum(c);
      };
    }
    var pgeo = navigator.geolocation;
    if (pgeo) {
      ['getCurrentPosition', 'watchPosition'].forEach(function (n) {
        var orig = pgeo[n].bind(pgeo);
        pgeo[n] = function (ok, bad, opt) {
          if (!permit('location')) {
            if (typeof bad === 'function') setTimeout(function () { bad({ code: 1, message: 'User denied Geolocation', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }); }, 0);
            return 0;
          }
          return orig(ok, bad, opt);
        };
      });
    }
    if (window.Notification && Notification.requestPermission) {
      var prp = Notification.requestPermission.bind(Notification);
      Notification.requestPermission = function (pclip) {
        if (!permit('notifications')) { if (typeof pclip === 'function') pclip('denied'); return Promise.resolve('denied'); }
        return prp(pclip);
      };
    }
    var pclip = navigator.clipboard;
    if (pclip) {
      ['read', 'readText'].forEach(function (n) {
        if (!pclip[n]) return;
        var orig = pclip[n].bind(pclip);
        pclip[n] = function () { return permit('clipboard') ? orig() : Promise.reject(denied()); };
      });
    }
    var realOpen = window.open;
    window.open = function () {
      var r = hookJson('/perm?p=popups');
      if (r && r.v === 'block') return null;
      return realOpen.apply(window, arguments);
    };
  } catch (e) {}

  // ---- saved addresses ------------------------------------------------------------------------
  // Orbit asks first (its own question); only a yes lets this page fetch one address, once.
  if (TOP) (function () {
    var TOK = { 'name': 'name', 'given-name': 'first', 'family-name': 'last', 'organization': 'org', 'street-address': 'street',
      'address-line1': 'street', 'address-line2': 'street2', 'address-level2': 'city', 'address-level1': 'state',
      'postal-code': 'zip', 'country': 'country', 'country-name': 'country', 'tel': 'phone', 'email': 'email' };
    function tokenOf(el) {
      var t = (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).pop();
      return TOK[t] ? t : '';
    }
    var offered = false;
    function setv(el, v) {
      if (!v) return;
      if (el.tagName === 'SELECT') {
        var want = v.toLowerCase();
        for (var i = 0; i < el.options.length; i++) {
          var o = el.options[i];
          if (o.value.toLowerCase() === want || o.text.toLowerCase() === want || o.value.toLowerCase().indexOf(want) === 0) { el.selectedIndex = i; break; }
        }
      } else {
        var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        var d = Object.getOwnPropertyDescriptor(proto, 'value');
        if (d && d.set) d.set.call(el, v); else el.value = v;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.addEventListener('focusin', function (e) {
      var t = e.target;
      if (offered || !e.isTrusted || !t || !t.getAttribute || !/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || !tokenOf(t)) return;
      var nicks = hookJson('/addr/nick');
      if (!nicks || !nicks.length) return;
      offered = true;
      var a = ask('addr', 'Fill in your saved address "' + nicks[0] + '" on ' + location.host + '?\n\nThe site only receives it if you press OK.');
      if (!a || !a.ok) return;
      var ad = hookJson('/addr/get?i=0');
      if (!ad) return;
      var parts = (ad.name || '').trim().split(/\s+/), first = parts.shift() || '', last = parts.join(' ');
      var val = { name: ad.name, first: first, last: last, org: ad.org, street: ad.street, street2: ad.street2, city: ad.city,
        state: ad.state, zip: ad.zip, country: ad.country, phone: ad.phone, email: ad.email };
      var root = t.form || document;
      root.querySelectorAll('input,select,textarea').forEach(function (f) {
        var k = tokenOf(f); if (k && !f.value) setv(f, val[TOK[k]]);
      });
    }, true);
  })();

  // ---- saved payment cards ---------------------------------------------------------------------
  // Same rules as addresses, plus: the card only exists while the vault is unlocked, Orbit asks
  // first, and the security code is never saved or filled.
  if (TOP) (function () {
    var KIND = { 'cc-number': 'number', 'cc-name': 'name', 'cc-exp': 'exp', 'cc-exp-month': 'month', 'cc-exp-year': 'year' };
    function kindOf(el) {
      var t = (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).pop();
      if (KIND[t]) return KIND[t];
      if (el.tagName !== 'INPUT') return '';
      var s = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '')).toLowerCase();
      if (/(card|cc)[\s_\-]*(num|no\b)|cardnumber/.test(s)) return 'number';
      return '';
    }
    var offered = false;
    function put(el, v) {
      if (!v) return;
      if (el.tagName === 'SELECT') {
        var n = parseInt(v, 10);
        for (var i = 0; i < el.options.length; i++) {
          var o = el.options[i];
          if (parseInt(o.value, 10) === n || parseInt(o.text, 10) === n) { el.selectedIndex = i; break; }
        }
      } else {
        var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        if (d && d.set) d.set.call(el, v); else el.value = v;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.addEventListener('focusin', function (e) {
      var t = e.target;
      if (offered || !e.isTrusted || !t || !t.getAttribute || !/^(INPUT|SELECT)$/.test(t.tagName) || !kindOf(t)) return;
      var labels = hookJson('/card/nick');
      if (!labels || !labels.length) return;
      offered = true;
      var a = ask('card', 'Fill in your saved card (' + labels[0] + ') on ' + location.host + '?\n\nThe site only receives it if you press OK. You will still type the security code yourself.');
      if (!a || !a.ok) return;
      var c = hookJson('/card/get?i=0');
      if (!c) return;
      var yy = String(c.year); if (yy.length === 4) yy = yy.slice(2);
      var mm = ('0' + c.month).slice(-2);
      var root = t.form || document;
      root.querySelectorAll('input,select').forEach(function (f) {
        var k = kindOf(f); if (!k || f.value && f.tagName === 'INPUT') return;
        if (k === 'number') put(f, c.number);
        else if (k === 'name') put(f, c.name);
        else if (k === 'month') put(f, f.tagName === 'SELECT' ? c.month : mm);
        else if (k === 'year') put(f, f.tagName === 'SELECT' ? (f.options.length && String(f.options[f.options.length - 1].value).length === 2 ? yy : c.year) : (f.maxLength === 2 ? yy : c.year));
        else if (k === 'exp') put(f, mm + '/' + ((f.maxLength > 0 && f.maxLength <= 5) || /yy(?!yy)/i.test(f.placeholder || '') ? yy : c.year));
      });
    }, true);
  })();

  if (TOP) (function () {
    var enc = encodeURIComponent;
    function userFieldFor(pw) {
      var root = pw.form || document, best = null;
      var c = root.querySelectorAll('input[type=text],input[type=email],input[type=tel],input:not([type])');
      for (var i = 0; i < c.length; i++) if (c[i].compareDocumentPosition(pw) & 4) best = c[i];
      return best;
    }
    function put(el, v) {
      var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      if (d && d.set) d.set.call(el, v); else el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    document.addEventListener('focusin', function (e) {
      var t = e.target;
      if (!t || t.tagName !== 'INPUT') return;
      var pw = t.type === 'password' ? t : null, uf = null;
      if (!pw) {
        var root = t.form || document, all = root.querySelectorAll('input[type=password]');
        for (var i = 0; i < all.length; i++) if (t.compareDocumentPosition(all[i]) & 4) { pw = all[i]; break; }
        if (!pw) return;
        uf = t;
      } else uf = userFieldFor(pw);
      if (pw.value) return;
      var list = hookJson('/pw/find');
      if (!list || !list.length) return;
      var hit = list[0];
      if (uf && !uf.value) put(uf, hit.user);
      put(pw, hit.pass);
    }, true);
    document.addEventListener('submit', function (e) {
      try {
        var f = e.target, pw = f && f.querySelector && f.querySelector('input[type=password]');
        if (!pw || !pw.value) return;
        var u = userFieldFor(pw), user = u ? u.value : '';
        var r = hookJson('/pw/can?u=' + enc(user) + '&p=' + enc(pw.value));
        if (!r || r.s === -1 || r.s === 1) return;
        var a = ask('confirm', (r.s === 2 ? 'Update' : 'Save') + ' the password for ' + (user || 'this account') + ' on ' +
          location.host + '?\n\nIt is kept encrypted on this computer only.');
        if (a && a.ok) hookJson('/pw/save?u=' + enc(user) + '&p=' + enc(pw.value));
      } catch (_) {}
    }, true);
  })();

  // ---- file inputs: Orbit's own picker ----------------------------------------------------
  var pickReq = 0, pickInputs = {};
  function pickFor(input) {
    if (!ipcPost) return;           // a frame without a link to the browser cannot pick
    var req = ++pickReq;
    pickInputs[req] = input;
    ipcPost('pick:' + MSGKEY + '\n' + JSON.stringify({
      req: req, multiple: !!input.multiple, accept: String(input.accept || ''), host: location.host || ''
    }));
  }
  try {
    Object.defineProperty(window, '__op' + SLOT, {
      enumerable: false,
      value: function (req, files) {
        var input = pickInputs[req];
        delete pickInputs[req];
        if (!input) return;
        if (!files || !files.length) { input.dispatchEvent(new Event('cancel', { bubbles: true })); return; }
        Promise.all(files.map(function (f) {
          return nativeFetch(HOOK + '/file?id=' + encodeURIComponent(f.id), { headers: { 'X-Orbit-K': TOKEN } })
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
  function post(m) { if (ipcPost) ipcPost(m); }

  // Web Install API (navigator.install and the <install> element), for engines without it.
  // The install goes through Orbit's own yes/no question, then lands in Orbit's Apps.
  if (TOP && !('HTMLInstallElement' in window)) (function () {
    function active() { return !navigator.userActivation || navigator.userActivation.isActive; }
    function install(url) {
      if (!active()) return Promise.reject(new DOMException('Installing needs a click or tap first.', 'NotAllowedError'));
      var u;
      try { u = new URL(url || location.href, location.href); } catch (e) { return Promise.reject(new TypeError('Not a valid address.')); }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return Promise.reject(new TypeError('Only web addresses can be installed.'));
      var same = u.origin === location.origin;
      var a = ask('confirm', (same ? 'Install this site as an app?' : (location.host || 'This page') + ' wants to install ' + u.host + ' as an app.') + '\n' + u.href);
      if (!a || !a.ok) return Promise.reject(new DOMException('The install was dismissed.', 'AbortError'));
      post('installapp:' + MSGKEY + '\n' + JSON.stringify({ url: u.href, title: same ? document.title : u.host }));
      return Promise.resolve();
    }
    try { Object.defineProperty(navigator, 'install', { value: install, configurable: true }); } catch (e) {}
    try { Object.defineProperty(window, 'HTMLInstallElement', { value: function HTMLInstallElement() {}, configurable: true }); } catch (e) {}
    function wire(el) {
      if (el.__orbitInstall) return;
      el.__orbitInstall = true;
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      var go = function (ev) {
        ev.preventDefault();
        install(el.getAttribute('installurl') || undefined).then(
          function () { el.dispatchEvent(new Event('promptaction')); },
          function () { el.dispatchEvent(new Event('promptdismiss')); });
      };
      el.addEventListener('click', go, true);
      el.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') go(ev); });
    }
    function scan(root) { [].forEach.call((root || document).querySelectorAll ? (root || document).querySelectorAll('install') : [], wire); }
    var style = document.createElement('style');
    style.textContent = 'install{display:inline-flex;align-items:center;gap:6px;padding:8px 16px;border-radius:18px;background:#1a62e6;color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer}install>*{display:none}install::before{content:"Install"}';
    (document.head || document.documentElement).appendChild(style);
    new MutationObserver(function () { scan(); }).observe(document.documentElement, { childList: true, subtree: true });
    scan();
  })();
  function speak(text) {
    try {
      var ss = window.speechSynthesis; ss.cancel();
      var i = 0;
      while (i < text.length) {
        var j = Math.min(text.length, i + 3000);
        if (j < text.length) { var k = text.lastIndexOf('. ', j); if (k > i + 400) j = k + 1; }
        ss.speak(new SpeechSynthesisUtterance(text.slice(i, j))); i = j;
      }
    } catch (e) {}
  }
  function saveAs(url, name) {
    var a = document.createElement('a');
    a.href = url; a.download = name || ''; a.rel = 'noopener';
    (document.body || document.documentElement).appendChild(a); a.click(); a.remove();
  }
  Object.defineProperty(window, '__orbitSavePage', { value: function () {
    try {
      var name = (document.title || location.hostname || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'page';
      var blob = new Blob(['<!doctype html>\n' + document.documentElement.outerHTML], { type: 'text/html' });
      var u = URL.createObjectURL(blob); saveAs(u, name + '.html'); setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
    } catch (e) {}
  } });
  function copyImage(img) {
    try {
      fetch(img.currentSrc || img.src).then(function (r) { return r.blob(); }).then(function (b) {
        var item = {}; item[b.type || 'image/png'] = b; return navigator.clipboard.write([new ClipboardItem(item)]);
      }).catch(function () { copyText(img.src); });
    } catch (x) { copyText(img.src); }
  }
  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    closeMenu();
    var t = (e.composedPath && e.composedPath()[0]) || e.target;
    var link = t && t.closest ? t.closest('a[href]') : null;
    var img = t && t.tagName === 'IMG' ? t : null;
    var media = t && t.closest ? t.closest('video,audio') : null;
    var editable = !!(t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(file|checkbox|radio|button|submit|range|color)$/.test(t.type))));
    var sel = String(window.getSelection ? window.getSelection() : '').trim();
    if (editable && t.selectionStart != null && t.selectionStart !== t.selectionEnd) sel = String(t.value).slice(t.selectionStart, t.selectionEnd);
    var items = [], KEY = /Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl';
    function add(label, fn, hint) { items.push([label, fn, hint || '']); }
    function sep() { if (items.length && items[items.length - 1]) items.push(null); }
    if (link) {
      var lh = link.href;
      add('Open link in new tab', function () { post('bgtab:' + MSGKEY + '\n' + lh); });
      add('Save link as…', function () { saveAs(lh); });
      add('Copy link address', function () { copyText(lh); });
      add('QR code for this link', function () { window.__orbitQr && window.__orbitQr(lh); });
      add('Save link to reading list', function () { post('later:' + MSGKEY + '\n' + JSON.stringify({ url: lh, title: (link.textContent || '').trim() })); });
      if ((link.textContent || '').trim()) add('Copy link text', function () { copyText(link.textContent.trim()); });
      sep();
    }
    if (img && (img.currentSrc || img.src)) {
      var is = img.currentSrc || img.src;
      add('Open image in new tab', function () { post('open:' + MSGKEY + '\n' + is); });
      add('Save image as…', function () { saveAs(is); });
      add('Copy image', function () { copyImage(img); });
      add('Copy image address', function () { copyText(is); });
      // ManyTweaks (when it is on) answers this private question and then handles the two items below.
      var mtq = { on: false };
      try { window.dispatchEvent(new CustomEvent(SLOT + 'mtq', { detail: mtq })); } catch (e) {}
      if (mtq.on) {
        add('Save as clean PNG', function () { window.dispatchEvent(new CustomEvent(SLOT + 'mts', { detail: { src: is, removeBg: false } })); });
        add('Save as PNG without flat background', function () { window.dispatchEvent(new CustomEvent(SLOT + 'mts', { detail: { src: is, removeBg: true } })); });
      }
      if (/^https?:/.test(is)) add('Search image with Google Lens', function () { post('open:' + MSGKEY + '\n' + 'https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(is)); });
      sep();
    }
    if (media) {
      var ms = media.currentSrc || media.src, vid = media.tagName === 'VIDEO';
      add(media.paused ? 'Play' : 'Pause', function () { media.paused ? media.play() : media.pause(); });
      add(media.muted ? 'Unmute' : 'Mute', function () { media.muted = !media.muted; });
      add(media.loop ? 'Stop looping' : 'Loop', function () { media.loop = !media.loop; });
      add(media.controls ? 'Hide controls' : 'Show controls', function () { media.controls = !media.controls; });
      if (vid && document.pictureInPictureEnabled && !media.disablePictureInPicture) add('Picture in picture', function () { try { document.pictureInPictureElement ? document.exitPictureInPicture() : media.requestPictureInPicture(); } catch (x) {} });
      if (ms && /^https?:/.test(ms)) {
        add('Open ' + (vid ? 'video' : 'audio') + ' in new tab', function () { post('open:' + MSGKEY + '\n' + ms); });
        add('Save ' + (vid ? 'video' : 'audio') + ' as…', function () { saveAs(ms); });
        add('Copy ' + (vid ? 'video' : 'audio') + ' address', function () { copyText(ms); });
      }
      sep();
    }
    if (editable) {
      add('Undo', function () { document.execCommand('undo'); }, KEY + '+Z');
      add('Redo', function () { document.execCommand('redo'); }, KEY + '+Shift+Z');
      sep();
      add('Cut', function () { document.execCommand('cut'); }, KEY + '+X');
      add('Copy', function () { document.execCommand('copy'); }, KEY + '+C');
      add('Paste', function () {
        var ok = false; try { ok = document.execCommand('paste'); } catch (x) {}
        if (!ok && navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (c) { document.execCommand('insertText', false, c); }, function () {});
      }, KEY + '+V');
      add('Paste as plain text', function () {
        if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (c) { document.execCommand('insertText', false, c); }, function () {});
      }, KEY + '+Shift+V');
      add('Select all', function () { try { t.select ? t.select() : document.execCommand('selectAll'); } catch (x) {} }, KEY + '+A');
      if (sel) { sep(); add('Search 360 for “' + (sel.length > 24 ? sel.slice(0, 24) + '…' : sel) + '”', function () { post('search:' + sel); }); }
    } else if (sel) {
      add('Copy', function () { copyText(sel); }, KEY + '+C');
      if (TOP) add('Translate selection', function () { window.__orbitTrSel && window.__orbitTrSel(sel); });
      if (TOP && /^https?:/.test(location.href) && sel.length < 400) add('Copy link to highlight', function () { var q = encodeURIComponent(sel.replace(/\s+/g, ' ').trim()).replace(/-/g, '%2D'); copyText(location.href.split('#')[0] + '#:~:text=' + q); });
      add('Search 360 for “' + (sel.length > 24 ? sel.slice(0, 24) + '…' : sel) + '”', function () { post('search:' + sel); });
      if (/^https?:\/\/\S+$/.test(sel)) add('Open selected link in new tab', function () { post('open:' + MSGKEY + '\n' + sel); });
      add('Select all', function () { document.execCommand('selectAll'); }, KEY + '+A');
    }
    if (!editable && 'speechSynthesis' in window) {
      sep();
      if (window.speechSynthesis.speaking) add('Stop reading aloud', function () { window.speechSynthesis.cancel(); });
      else if (sel) add('Read selection aloud', function () { speak(sel); });
      else if (TOP) add('Listen to this page', function () { var e = document.querySelector('article,main') || document.body; speak((e.innerText || '').replace(/\s+/g, ' ').slice(0, 60000)); });
    }
    if (!link && !img && !media && !editable && !sel && TOP) {
      add('Back', function () { post('back'); }, 'Alt+←');
      add('Forward', function () { post('forward'); }, 'Alt+→');
      add('Reload', function () { post('reload'); }, KEY + '+R');
      sep();
      add('Bookmark this page…', function () { post('bookmark'); }, KEY + '+D');
      add('QR code for this page', function () { window.__orbitQr && window.__orbitQr(location.href); });
      if (TOP) { add('Translate this page…', function () { window.__orbitTrBar && window.__orbitTrBar(); }); add('Send page to your devices', function () { post('sendtab:' + MSGKEY + '\n{}'); }); }
      add('Save to reading list', function () { post('later:' + MSGKEY + '\n' + JSON.stringify({ url: location.href, title: document.title })); });
      add('Copy page address', function () { copyText(location.href); });
      add('Save page as…', function () { window.__orbitSavePage && window.__orbitSavePage(); });
      add('Print…', function () { window.print(); }, KEY + '+P');
      add('Select all', function () { document.execCommand('selectAll'); }, KEY + '+A');
      sep();
      add('Reader mode', function () { post('reader'); }, KEY + '+Alt+R');
      add('Dark pages on / off', function () { post('dark'); }, KEY + '+Alt+D');
      add('Open in split view', function () { post('split'); }, KEY + '+Shift+S');
      add('Install this site as an app', function () { post('install_app'); });
      sep();
      add('View page source', function () { post('view_source'); }, KEY + '+U');
      add('Inspect', function () { window.dispatchEvent(new CustomEvent('orbit-devtools', { detail: 'elements' })); }, 'F12');
    } else if (TOP && (link || img || media || editable || sel)) {
      sep();
      add('Inspect', function () { window.dispatchEvent(new CustomEvent('orbit-devtools', { detail: 'elements' })); }, 'F12');
    }
    while (items.length && !items[items.length - 1]) items.pop();
    var host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0';
    var root = host.attachShadow ? host.attachShadow({ mode: 'closed' }) : host;
    var st = document.createElement('style');
    st.textContent = '.m{position:fixed;min-width:220px;max-height:calc(100vh - 12px);overflow:auto;padding:6px;border:1px solid #cdd7e8;border-radius:12px;background:#fff;color:#1b2433;box-shadow:0 8px 28px rgba(16,32,70,.22);font:14px system-ui,-apple-system,"Segoe UI",sans-serif;animation:p .12s ease}' +
      '@keyframes p{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}' +
      '.m button{display:flex;width:100%;padding:7px 12px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;text-align:left;cursor:default;gap:24px}' +
      '.m button span{margin-left:auto;opacity:.5;font-size:12px;white-space:nowrap}' +
      '.m button:hover{background:rgba(26,98,230,.12);color:#1a62e6}.m hr{border:0;height:1px;margin:5px 4px;background:#cdd7e8}' +
      __od('@media (prefers-color-scheme:dark){.m{background:#1f2735;color:#e8edf7;border-color:#2c3649}.m button:hover{background:rgba(111,163,255,.16);color:#6fa3ff}.m hr{background:#2c3649}}');
    var m = document.createElement('div');
    m.className = 'm';
    items.forEach(function (it) {
      if (!it) { m.appendChild(document.createElement('hr')); return; }
      var b = document.createElement('button');
      b.appendChild(document.createTextNode(it[0]));
      if (it[2]) { var h = document.createElement('span'); h.textContent = it[2]; b.appendChild(h); }
      b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      b.addEventListener('click', function () { closeMenu(); it[1](); });
      m.appendChild(b);
    });
    root.appendChild(st); root.appendChild(m);
    (document.body || document.documentElement).appendChild(host);
    var w = m.offsetWidth, h2 = m.offsetHeight;
    m.style.left = Math.max(4, Math.min(e.clientX, window.innerWidth - w - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(e.clientY, window.innerHeight - h2 - 4)) + 'px';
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
      __od('@media (prefers-color-scheme:dark){.f{background:#1f2735;color:#e8edf7;border-color:#2c3649}input[type=text]{background:#161c27;border-color:#2c3649}.c,label{color:#aab4c8}}');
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
      Object.defineProperty(window, '__om' + SLOT, {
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
    // The page gets the key first, like in other browsers: if it handles the key itself (a game
    // using Ctrl, W or Tab), the browser shortcut does not fire. The built-in games get none.
    var GAME = location.hostname === '127.0.0.1' && /^\/games(\/|$)/.test(location.pathname);
    // Tab and window shortcuts that a page can never take over (Chrome reserves the same ones:
    // new/close tab and window, reopen tab, next/previous tab, private window). This listener
    // runs before the page's own, so a page that handles every key (an editor, a terminal, a
    // game with its own Tab handling) cannot stop them.
    var RESERVED = { newtab: 1, newwindow: 1, closetab: 1, closewindow: 1, private: 1, reopen_tab: 1, next_tab: 1, prev_tab: 1 };
    window.addEventListener('keydown', function (e) {
      if (GAME || !ipcPost || !e.isTrusted) return;
      var rk = orbitKeyCmd(e);
      if (rk && RESERVED[rk]) {
        e.preventDefault();
        e.stopImmediatePropagation();
        ipcPost(MSGKEY + '\n' + rk);
      }
    }, true);
    window.addEventListener('keydown', function (e) {
      // Only real key presses count: a page script cannot fake Ctrl+W to close the person's tabs.
      if (e.defaultPrevented || !e.isTrusted) return;
      var mod = e.ctrlKey || e.metaKey, fk = String(e.key || '').toLowerCase();
      if (GAME && (mod || e.altKey)) return;
      if (mod && !e.altKey && !e.shiftKey && fk === 'f') { e.preventDefault(); openFind(); return; }
      if (findHost && (e.key === 'F3' || (mod && fk === 'g'))) { e.preventDefault(); findGo(e.shiftKey); return; }
      if (!findHost && (e.key === 'F3' || (mod && fk === 'g'))) { e.preventDefault(); openFind(); return; }
      var k = orbitKeyCmd(e);
      if (k && ipcPost) {
        e.preventDefault();
        ipcPost(MSGKEY + '\n' + k);
      }
    }, false);
  }
})();
/* Orbit QR code: encoder (byte mode, error correction M, versions 1 to 10) and a small on-page viewer.
   Written for Orbit; follows the QR Code Model 2 standard (ISO/IEC 18004). */
;(function () {
  if (window.__orbitQr) return;
  var CAP = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213], TOT = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346],
      ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], NB = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
      ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; }
  function rsDiv(n) {
    var r = []; for (var i = 0; i < n; i++) r.push(0); r[n - 1] = 1; var root = 1;
    for (var a = 0; a < n; a++) { for (var j = 0; j < n; j++) { r[j] = mul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = mul(root, 2); }
    return r;
  }
  function rsRem(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) { var f = b ^ r.shift(); r.push(0); div.forEach(function (c, i) { r[i] ^= mul(c, f); }); });
    return r;
  }
  function encode(text) {
    var s = unescape(encodeURIComponent(text)), bytes = [], i, j;
    for (i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    var v = -1; for (i = 0; i < CAP.length; i++) if (bytes.length <= CAP[i]) { v = i; break; }
    if (v < 0) return null;
    var ver = v + 1, size = 17 + 4 * ver, bits = [];
    function push(val, len) { for (var k = len - 1; k >= 0; k--) bits.push((val >>> k) & 1); }
    push(4, 4); push(bytes.length, ver >= 10 ? 16 : 8); bytes.forEach(function (b) { push(b, 8); });
    var dataCw = TOT[v] - ECC[v] * NB[v];
    push(0, Math.min(4, dataCw * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    var cw = []; for (i = 0; i < bits.length; i += 8) { var x = 0; for (j = 0; j < 8; j++) x = (x << 1) | bits[i + j]; cw.push(x); }
    for (var pad = 0xEC; cw.length < dataCw; pad ^= 0xEC ^ 0x11) cw.push(pad);
    var nb = NB[v], el = ECC[v], numShort = nb - TOT[v] % nb, shortLen = Math.floor(TOT[v] / nb), div = rsDiv(el), blocks = [], k = 0;
    for (i = 0; i < nb; i++) {
      var dat = cw.slice(k, k + shortLen - el + (i < numShort ? 0 : 1)); k += dat.length;
      var ecc = rsRem(dat, div); if (i < numShort) dat.push(0); blocks.push(dat.concat(ecc));
    }
    var all = [];
    for (i = 0; i < blocks[0].length; i++) for (j = 0; j < nb; j++) if (i !== shortLen - el || j >= numShort) all.push(blocks[j][i]);
    var m = [], fn = [];
    for (i = 0; i < size; i++) { m.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setF(x, y, d) { if (x >= 0 && x < size && y >= 0 && y < size) { m[y][x] = d; fn[y][x] = true; } }
    for (i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) { var d = Math.max(Math.abs(dx), Math.abs(dy)); setF(c[0] + dx, c[1] + dy, d !== 2 && d !== 4); }
    });
    var ap = ALIGN[v], n = ap.length;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (var ay = -2; ay <= 2; ay++) for (var ax = -2; ax <= 2; ax++) setF(ap[i] + ax, ap[j] + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
    }
    function fmt(mask) {
      var d = mask, r = d; for (var q = 0; q < 10; q++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      var b = ((d << 10) | r) ^ 0x5412, t;
      function bit(q) { return ((b >>> q) & 1) !== 0; }
      for (t = 0; t <= 5; t++) setF(8, t, bit(t));
      setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
      for (t = 9; t < 15; t++) setF(14 - t, 8, bit(t));
      for (t = 0; t < 8; t++) setF(size - 1 - t, 8, bit(t));
      for (t = 8; t < 15; t++) setF(8, size - 15 + t, bit(t));
      setF(8, size - 8, true);
    }
    fmt(0);
    if (ver >= 7) {
      var rem = ver; for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (ver << 12) | rem;
      for (i = 0; i < 18; i++) { var bt = ((vb >>> i) & 1) !== 0, a = size - 11 + i % 3, b2 = Math.floor(i / 3); setF(a, b2, bt); setF(b2, a, bt); }
    }
    var bi = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
        var xx = right - j, up = ((right + 1) & 2) === 0, yy = up ? size - 1 - vert : vert;
        if (!fn[yy][xx] && bi < all.length * 8) { m[yy][xx] = ((all[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0; bi++; }
      }
    }
    function mask(mk) {
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
        if (fn[y][x]) continue;
        var inv = [(x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0, (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
                   x * y % 2 + x * y % 3 === 0, (x * y % 2 + x * y % 3) % 2 === 0, ((x + y) % 2 + x * y % 3) % 2 === 0][mk];
        if (inv) m[y][x] = !m[y][x];
      }
    }
    function penalty() {
      var p = 0, y, x, run, dark = 0;
      for (var dir = 0; dir < 2; dir++) for (y = 0; y < size; y++) {
        run = 1;
        for (x = 1; x < size; x++) {
          var a = dir ? m[x][y] : m[y][x], b = dir ? m[x - 1][y] : m[y][x - 1];
          if (a === b) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
        }
      }
      for (y = 0; y < size; y++) for (x = 0; x < size; x++) {
        if (m[y][x]) dark++;
        if (x > 0 && y > 0 && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) p += 3;
      }
      return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    }
    var best = 0, bp = 1e9;
    for (var mk = 0; mk < 8; mk++) { mask(mk); fmt(mk); var pe = penalty(); if (pe < bp) { bp = pe; best = mk; } mask(mk); }
    mask(best); fmt(best);
    return m;
  }
  function show(text) {
    var old = document.getElementById('orbit-qr-layer'); if (old) old.remove();
    var m = null; try { m = encode(text); } catch (e) {}
    var layer = document.createElement('div'); layer.id = 'orbit-qr-layer';
    layer.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(10,14,24,.55);display:flex;align-items:center;justify-content:center;font:14px system-ui,sans-serif';
    var card = document.createElement('div');
    card.style.cssText = 'background:#fff;color:#1b2433;border-radius:18px;padding:18px 18px 14px;max-width:min(92vw,340px);box-shadow:0 12px 40px rgba(0,0,0,.35);text-align:center';
    var t = document.createElement('div'); t.textContent = 'Scan to open on your phone'; t.style.cssText = 'font-weight:700;margin-bottom:10px';
    card.appendChild(t);
    if (m) {
      var q = 4, n = m.length + q * 2, px = Math.max(2, Math.floor(280 / n)), cv = document.createElement('canvas');
      cv.width = cv.height = n * px; cv.style.cssText = 'width:' + n * px + 'px;height:' + n * px + 'px;max-width:100%;image-rendering:pixelated;display:block;margin:0 auto';
      var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000';
      for (var y = 0; y < m.length; y++) for (var x = 0; x < m.length; x++) if (m[y][x]) g.fillRect((x + q) * px, (y + q) * px, px, px);
      card.appendChild(cv);
    } else {
      var w = document.createElement('div'); w.textContent = 'This address is too long for a QR code.'; w.style.cssText = 'padding:20px 8px'; card.appendChild(w);
    }
    var u = document.createElement('div'); u.textContent = text.length > 70 ? text.slice(0, 70) + '…' : text;
    u.style.cssText = 'font-size:12px;color:#55607a;margin-top:8px;word-break:break-all'; card.appendChild(u);
    var c = document.createElement('button'); c.textContent = 'Close';
    c.style.cssText = 'margin-top:12px;padding:8px 22px;border:0;border-radius:18px;background:#1a62e6;color:#fff;font-weight:600;font-size:14px'; card.appendChild(c);
    layer.appendChild(card); (document.body || document.documentElement).appendChild(layer);
    function close() { layer.remove(); document.removeEventListener('keydown', key, true); }
    function key(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    c.addEventListener('click', close); layer.addEventListener('click', function (e) { if (e.target === layer) close(); });
    document.addEventListener('keydown', key, true);
  }
  Object.defineProperty(window, '__orbitQr', { value: show });
  Object.defineProperty(window, '__orbitQrMatrix', { value: encode });
})();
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
/* Desktop: the translate bar and the calls to Orbit, which relays them to 360's AI Translator. */
;(function () {
  if (window.top !== window || window.__orbitTrBar) return;
  var LANGS = ['English', 'Spanish', 'French', 'German', 'Italian', 'Portuguese', 'Dutch', 'Russian', 'Polish', 'Ukrainian', 'Turkish', 'Greek', 'Arabic', 'Hebrew', 'Hindi', 'Chinese (Simplified)', 'Chinese (Traditional)', 'Japanese', 'Korean', 'Vietnamese', 'Thai', 'Indonesian', 'Swedish'];
  var calls = {}, nid = 0, lastLang = '';
  window.__orbitTrDone = function (id, r) { var f = calls[id]; if (f) { delete calls[id]; f(r); } };
  function call(text, to) {
    return new Promise(function (res) {
      var id = ++nid; calls[id] = res;
      setTimeout(function () { if (calls[id]) { delete calls[id]; res({ error: 'Timed out' }); } }, 40000);
      try { window.ipc.postMessage('tr:' + JSON.stringify({ id: id, from: '', to: to, text: text })); } catch (e) { delete calls[id]; res({ error: 'Translation is not available here' }); }
    });
  }
  function myLang() {
    if (lastLang) return lastLang;
    if (window.__orbitLang && LANGS.indexOf(window.__orbitLang) >= 0) return window.__orbitLang;
    try { var n = new Intl.DisplayNames(['en'], { type: 'language' }).of((navigator.language || 'en').split('-')[0]); if (LANGS.indexOf(n) >= 0) return n; } catch (e) {}
    return 'English';
  }
  function bar() {
    var old = document.getElementById('orbit-tr-bar'); if (old) { old.remove(); return; }
    var d = document.createElement('div'); d.id = 'orbit-tr-bar';
    d.style.cssText = 'position:fixed;top:14px;right:14px;z-index:2147483647;background:#fff;color:#1b2433;border-radius:16px;padding:12px 14px;font:14px system-ui,sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:8px;min-width:250px';
    var t = document.createElement('div'); t.textContent = 'Translate this page'; t.style.cssText = 'font-weight:700;color:#1a62e6';
    var row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;align-items:center';
    var sel = document.createElement('select'); sel.style.cssText = 'flex:1;padding:6px 8px;border:1px solid #cdd7e8;border-radius:10px;background:#fff;color:#1b2433;font:inherit';
    LANGS.forEach(function (l) { var o = document.createElement('option'); o.textContent = l; sel.appendChild(o); });
    sel.value = myLang();
    var go = document.createElement('button'); go.textContent = 'Translate';
    go.style.cssText = 'padding:7px 16px;border:0;border-radius:16px;background:#1a62e6;color:#fff;font-weight:600;font:inherit;font-weight:600';
    row.appendChild(sel); row.appendChild(go);
    var st = document.createElement('div'); st.style.cssText = 'font-size:12px;color:#55607a;min-height:16px';
    var foot = document.createElement('div'); foot.style.cssText = 'display:flex;gap:8px';
    var orig = document.createElement('button'); orig.textContent = 'Show original';
    var cl = document.createElement('button'); cl.textContent = 'Close';
    [orig, cl].forEach(function (b) { b.style.cssText = 'padding:5px 12px;border:1px solid #cdd7e8;border-radius:14px;background:#fff;color:#1b2433;font:inherit;font-size:13px'; foot.appendChild(b); });
    d.appendChild(t); d.appendChild(row); d.appendChild(st); d.appendChild(foot); (document.body || document.documentElement).appendChild(d);
    cl.addEventListener('click', function () { d.remove(); });
    orig.addEventListener('click', function () { window.__orbitTr.restore(); st.textContent = 'Showing the original text'; });
    go.addEventListener('click', function () {
      lastLang = sel.value; go.disabled = true; st.textContent = 'Reading the page…';
      var chunks = JSON.parse(window.__orbitTr.begin()), next = 0, finished = 0, placed = 0, err = '';
      if (!chunks.length) { st.textContent = 'There is no text to translate on this page.'; go.disabled = false; return; }
      function worker() {
        if (next >= chunks.length) return Promise.resolve();
        var c = chunks[next++];
        return call(c.t, lastLang).then(function (r) {
          finished++;
          if (r && r.translated) placed += window.__orbitTr.done(c.s, c.n, r.translated); else if (!err) err = (r && r.error) || 'Translation failed';
          st.textContent = 'Translating… ' + finished + ' of ' + chunks.length;
          return worker();
        });
      }
      Promise.all([worker(), worker(), worker()]).then(function () {
        go.disabled = false;
        st.textContent = placed ? 'Translated to ' + lastLang + (err ? ' (some parts failed: ' + err + ')' : '') : 'Could not translate: ' + (err || 'nothing came back');
      });
    });
  }
  function selection(text) {
    text = (text || '').trim().slice(0, 4000); if (!text) return;
    window.__orbitTr.toast('Translating…');
    call(text, myLang()).then(function (r) { if (r && r.translated) window.__orbitTr.card('Translated to ' + myLang(), r.translated); else window.__orbitTr.toast('Could not translate: ' + ((r && r.error) || 'no answer')); });
  }
  // Chrome's offer: a small prompt when a page is written in a language other than yours.
  var CODES = { English: 'en', Spanish: 'es', French: 'fr', German: 'de', Italian: 'it', Portuguese: 'pt', Dutch: 'nl', Russian: 'ru', Polish: 'pl', Ukrainian: 'uk', Turkish: 'tr', Greek: 'el', Arabic: 'ar', Hebrew: 'he', Hindi: 'hi', 'Chinese (Simplified)': 'zh', Japanese: 'ja', Korean: 'ko', Vietnamese: 'vi', Thai: 'th', Indonesian: 'id', Swedish: 'sv' };
  function offer() {
    try {
      if (!/^https?:/.test(location.href) || document.getElementById('orbit-tr-bar') || document.getElementById('orbit-tr-offer')) return;
      var pl = (document.documentElement.lang || '').toLowerCase().split('-')[0], mine = CODES[myLang()], from = '';
      Object.keys(CODES).forEach(function (n) { if (CODES[n] === pl) from = n; });
      if (!pl || !mine || !from || pl === mine) return;
      if (localStorage.getItem('orbit-tr-never') === '1' || sessionStorage.getItem('orbit-tr-offered')) return;
      if (((document.body && document.body.innerText) || '').length < 600) return;
      sessionStorage.setItem('orbit-tr-offered', '1');
      var d = document.createElement('div'); d.id = 'orbit-tr-offer';
      d.style.cssText = 'position:fixed;top:14px;right:14px;z-index:2147483647;background:#fff;color:#1b2433;border-radius:16px;padding:12px 14px;font:14px system-ui,sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:10px;max-width:290px';
      var t = document.createElement('div'); t.textContent = 'This page is in ' + from + '. Translate it to ' + myLang() + '?';
      var r = document.createElement('div'); r.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
      function b(label, primary, fn) { var x = document.createElement('button'); x.type = 'button'; x.textContent = label; x.style.cssText = 'border:0;border-radius:18px;padding:8px 14px;font:600 13px system-ui,sans-serif;cursor:pointer;background:' + (primary ? '#1a62e6' : '#e8eefb') + ';color:' + (primary ? '#fff' : '#1a62e6'); x.addEventListener('click', function () { d.remove(); fn(); }); r.appendChild(x); }
      b('Translate', true, function () { bar(); });
      b('Not now', false, function () {});
      b('Never for this site', false, function () { try { localStorage.setItem('orbit-tr-never', '1'); } catch (e) {} });
      d.appendChild(t); d.appendChild(r); (document.body || document.documentElement).appendChild(d);
      setTimeout(function () { if (d.parentNode) d.remove(); }, 20000);
    } catch (e) {}
  }
  if (document.readyState === 'complete') setTimeout(offer, 900); else window.addEventListener('load', function () { setTimeout(offer, 900); });
  Object.defineProperty(window, '__orbitTrBar', { value: bar });
  Object.defineProperty(window, '__orbitTrSel', { value: selection });
})();
