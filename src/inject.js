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

  // ---- alert(): drawn by Orbit instead of the system's dialog ----------------
  // alert() is the one pop-up that can be replaced safely. It no longer blocks the page.
  // confirm() and prompt() must return a value at once, so they stay as the system draws them.
  if (TOP) {
    window.alert = function (msg) {
      var show = function () {
        var host = document.createElement('div');
        host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;display:flex;align-items:flex-start;justify-content:center;padding-top:14vh;background:rgba(10,20,40,.35);font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif';
        var root = host.attachShadow ? host.attachShadow({ mode: 'closed' }) : host;
        var box = document.createElement('div');
        box.style.cssText = 'min-width:280px;max-width:min(440px,90vw);padding:18px 20px;border-radius:14px;background:#fff;color:#1b2433;box-shadow:0 12px 40px rgba(16,32,70,.35)';
        var h = document.createElement('div');
        h.textContent = location.hostname + ' says';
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
    };
  }

  // ---- keyboard shortcuts forwarded to the browser ---------------------------
  if (TOP) {
    window.addEventListener('keydown', function (e) {
      var mod = e.ctrlKey || e.metaKey;
      var kk = String(e.key || '').toLowerCase();
      var k = null;
      if (mod && !e.shiftKey && !e.altKey) {
        if (kk === 't') k = 'newtab';
        else if (kk === 'w') k = 'closetab';
        else if (kk === 'e') k = 'focus_addr';
        else if (kk === 'r') k = 'reload';
        else if (kk === 'd') k = 'bookmark';
        else if (kk === 'h') k = 'history';
        else if (kk === 'j') k = 'downloads';
      } else if (mod && e.shiftKey && !e.altKey && (e.key === 'N' || kk === 'n')) {
        k = 'private';
      } else if (e.altKey && !mod) {
        if (e.key === 'ArrowLeft') k = 'back';
        else if (e.key === 'ArrowRight') k = 'forward';
      }
      if (k && window.ipc) {
        e.preventDefault();
        window.ipc.postMessage(k);
      }
    }, true);
  }
})();
