function (mode, D) {
  // Orbit's page-level uBlock-style engine. The filter syntax and scriptlet names follow
  // uBlock Origin by Raymond Hill and contributors (GPL-3.0). This is not their code; see
  // CREDITS.md. Everything here runs inside the page, so it can hide and stub things but
  // cannot cancel a request the page's own parser has already started.
  'use strict';
  var host = String(location.hostname || '').toLowerCase();
  if (!host || host === '127.0.0.1' || host === 'localhost') return;

  function hostMatches(list) {
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (host === d || host.endsWith('.' + d)) return true;
    }
    return false;
  }
  function suffixes(h) {
    var out = [h], i;
    while ((i = h.indexOf('.')) >= 0) { h = h.slice(i + 1); if (h.indexOf('.') >= 0) out.push(h); }
    return out;
  }

  // ---------------------------------------------------------------- scriptlets
  if (mode === 'early') {
    var picked = [];
    var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
    // One blocking request to Orbit: the scriptlets for this site. Nothing from the lists is
    // kept in the page.
    try {
      var q0 = new XMLHttpRequest();
      XO.call(q0, 'GET', D.hook + '/ubo/start?k=' + D.token + '&h=' + encodeURIComponent(host), false);
      XS.call(q0);
      if (q0.status === 200) {
        JSON.parse(q0.responseText).scr.forEach(function (s) { if (!s.x.length || !hostMatches(s.x)) picked.push(s); });
      }
    } catch (e) {}

    var noop = function () {};
    function val(v) {
      switch (v) {
        case 'undefined': return undefined;
        case 'false': return false;
        case 'true': return true;
        case 'null': return null;
        case 'noopFunc': return noop;
        case 'trueFunc': return function () { return true; };
        case 'falseFunc': return function () { return false; };
        case "''": case '': return '';
        case 'emptyObj': return {};
        case 'emptyArr': return [];
      }
      if (/^-?\d+$/.test(v)) return parseInt(v, 10);
      return v;
    }
    function needleRe(n) {
      if (!n) return null;
      if (n.length > 2 && n[0] === '/' && n[n.length - 1] === '/') { try { return new RegExp(n.slice(1, -1)); } catch (e) { return null; } }
      return { test: function (s) { return String(s).indexOf(n) !== -1; } };
    }
    // Defines a trap at the end of a dotted chain, waiting for owners that do not exist yet.
    function trap(chain, make) {
      var parts = chain.split('.');
      (function walk(owner, i) {
        var k = parts[i];
        if (i === parts.length - 1) { make(owner, k); return; }
        var cur = owner[k];
        if (cur && typeof cur === 'object') { walk(cur, i + 1); return; }
        var desc = Object.getOwnPropertyDescriptor(owner, k);
        if (desc && desc.configurable === false) return;
        var store = cur;
        try {
          Object.defineProperty(owner, k, {
            configurable: true,
            get: function () { return store; },
            set: function (v) {
              store = v;
              if (v && typeof v === 'object') walk(v, i + 1);
            }
          });
        } catch (e) {}
      })(window, 0);
    }
    var S = {
      'set-constant': function (a) {
        var chain = a[0], v = val(a[1]);
        trap(chain, function (o, k) {
          try { Object.defineProperty(o, k, { configurable: true, get: function () { return v; }, set: function () {} }); } catch (e) {}
        });
      },
      'abort-on-property-read': function (a) {
        trap(a[0], function (o, k) {
          try { Object.defineProperty(o, k, { configurable: true, get: function () { throw new ReferenceError(k); }, set: function () {} }); } catch (e) {}
        });
      },
      'abort-on-property-write': function (a) {
        trap(a[0], function (o, k) {
          var cur = o[k];
          try { Object.defineProperty(o, k, { configurable: true, get: function () { return cur; }, set: function () { throw new ReferenceError(k); } }); } catch (e) {}
        });
      },
      'abort-current-script': function (a) {
        var re = needleRe(a[1]);
        trap(a[0], function (o, k) {
          var cur = o[k];
          try {
            Object.defineProperty(o, k, {
              configurable: true,
              get: function () {
                var cs = document.currentScript;
                if (cs && (!re || re.test(cs.textContent || cs.src || ''))) throw new ReferenceError(k);
                return cur;
              },
              set: function (v) { cur = v; }
            });
          } catch (e) {}
        });
      },
      'nowoif': function () { window.open = function () { return null; }; },
      'no-setTimeout-if': function (a) { wrapTimer('setTimeout', a[0]); },
      'no-setInterval-if': function (a) { wrapTimer('setInterval', a[0]); },
      'prevent-addEventListener': function (a) {
        var type = needleRe(a[0]), fn = needleRe(a[1]);
        var orig = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function (t, f) {
          try {
            if ((!type || type.test(t)) && (!fn || fn.test(String(f)))) return;
          } catch (e) {}
          return orig.apply(this, arguments);
        };
      },
      'json-prune': function (a) {
        var paths = (a[0] || '').split(/\s+/).filter(Boolean);
        function prune(o) {
          if (!o || typeof o !== 'object') return o;
          paths.forEach(function (p) {
            var seg = p.split('.'), cur = o;
            for (var i = 0; i < seg.length - 1 && cur; i++) cur = cur[seg[i]];
            if (cur && typeof cur === 'object') delete cur[seg[seg.length - 1]];
          });
          return o;
        }
        var parse = JSON.parse;
        JSON.parse = function () { return prune(parse.apply(this, arguments)); };
        if (window.Response && Response.prototype.json) {
          var rj = Response.prototype.json;
          Response.prototype.json = function () { return rj.apply(this, arguments).then(prune); };
        }
      },
      'remove-attr': function (a) { later(function () { each(a[1] || '[' + a[0] + ']', function (n) { n.removeAttribute(a[0]); }); }); },
      'remove-class': function (a) { later(function () { each(a[1] || '.' + a[0], function (n) { n.classList.remove(a[0]); }); }); }
    };
    S.acs = S['abort-current-script'];
    S['abort-current-inline-script'] = S['abort-current-script'];
    S['prevent-window-open'] = function () { window.open = function () { return null; }; };
    S.aopr = S['abort-on-property-read'];
    S.aopw = S['abort-on-property-write'];
    S.set = S['set-constant'];
    S.aeld = S['prevent-addEventListener'];
    S['no-setTimeout-if'] = S['no-setTimeout-if'];
    S.nostif = S['no-setTimeout-if'];
    S.nosiif = S['no-setInterval-if'];
    S['window.open-defuser'] = S.nowoif;
    S.nowebrtc = function () {
      ['RTCPeerConnection', 'webkitRTCPeerConnection'].forEach(function (n) { try { window[n] = undefined; } catch (e) {} });
    };

    function wrapTimer(name, needle) {
      var re = needleRe(needle), orig = window[name];
      window[name] = function (f) {
        try { if (!re || re.test(typeof f === 'function' ? f.toString() : String(f))) return 0; } catch (e) {}
        return orig.apply(this, arguments);
      };
    }
    function each(sel, fn) { try { document.querySelectorAll(sel).forEach(fn); } catch (e) {} }
    function later(fn) {
      var run = function () { fn(); new MutationObserver(fn).observe(document.documentElement, { childList: true, subtree: true, attributes: true }); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
    }
    picked.forEach(function (s) {
      var f = S[s.n.replace(/\.js$/, '')];
      if (f) { try { f(s.a); } catch (e) {} }
    });

    // ---- network: every request the page makes from script, or adds to the page, is checked
    // with Orbit, which holds the whole rule set and answers in well under a millisecond.
    var T = { SCRIPT: 1, IMAGE: 2, XHR: 4, SUB: 8, OTHER: 16 };
    var cache = Object.create(null);
    var blocked = function (u, rtype) {
      var x;
      try { x = new URL(u, location.href); } catch (e) { return false; }
      if (x.protocol !== 'http:' && x.protocol !== 'https:') return false;
      if (x.href.indexOf(D.hook) === 0) return false;
      var key = rtype + ' ' + x.href;
      var c = cache[key];
      if (c !== undefined) return c;
      var r = false;
      try {
        var q = new XMLHttpRequest();
        XO.call(q, 'GET', D.hook + '/ubo/check?k=' + D.token + '&t=' + rtype + '&h=' + encodeURIComponent(host) + '&u=' + encodeURIComponent(x.href), false);
        XS.call(q);
        r = q.status === 200 && q.responseText === '1';
      } catch (e) { r = false; }
      cache[key] = r;
      return r;
    };
    var of = window.fetch;
    if (of) window.fetch = function (i) {
      var u = typeof i === 'string' ? i : (i && i.url) || '';
      if (blocked(u, T.XHR)) return Promise.reject(new TypeError('Failed to fetch'));
      return of.apply(this, arguments);
    };
    XMLHttpRequest.prototype.open = function (m, u) {
      if (blocked(String(u), T.XHR)) arguments[1] = 'about:blank';
      return XO.apply(this, arguments);
    };
    if (navigator.sendBeacon) {
      var ob = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function (u, d) { return blocked(String(u), T.OTHER) ? true : ob(u, d); };
    }
    var typeOf = { SCRIPT: T.SCRIPT, IMG: T.IMAGE, IFRAME: T.SUB, FRAME: T.SUB, EMBED: T.OTHER, OBJECT: T.OTHER, SOURCE: T.OTHER, LINK: T.OTHER };
    var inspect = function (n) {
      if (!n || n.nodeType !== 1) return;
      var t = typeOf[n.tagName];
      if (!t) return;
      var u = n.src || n.getAttribute('src') || (n.tagName === 'LINK' && n.getAttribute('rel') === 'stylesheet' ? n.href : '');
      if (u && blocked(u, t)) { n.removeAttribute('src'); n.remove(); }
    };
    ['HTMLScriptElement', 'HTMLImageElement', 'HTMLIFrameElement'].forEach(function (cn) {
      var C = window[cn];
      if (!C) return;
      var d = Object.getOwnPropertyDescriptor(C.prototype, 'src');
      if (!d || !d.set) return;
      Object.defineProperty(C.prototype, 'src', {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set: function (v) { if (!blocked(String(v), typeOf[this.tagName])) d.set.call(this, v); }
      });
    });
    var oa = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (String(name).toLowerCase() === 'src' && typeOf[this.tagName] && blocked(String(value), typeOf[this.tagName])) return;
      return oa.call(this, name, value);
    };
    new MutationObserver(function (rs) {
      rs.forEach(function (r) {
        r.addedNodes.forEach(function (n) {
          inspect(n);
          if (n.querySelectorAll) n.querySelectorAll('script[src],img[src],iframe[src],embed[src],object[src]').forEach(inspect);
        });
      });
    }).observe(document, { childList: true, subtree: true });
    return;
  }

  // ---------------------------------------------------------- late: cosmetics
  function usable(entry) {
    if (entry.charAt(0) !== '\u0001') return entry;
    var p = entry.split('\u0001');
    return hostMatches(p[1].split(',')) ? null : p[2];
  }
  var unhide = {};
  D.unhide.forEach(function (s) { unhide[s] = 1; });
  var css = '';
  D.hide.forEach(function (e) {
    var s = usable(e);
    if (s && !unhide[s]) css += s + '{display:none!important}\n';
  });
  if (css) {
    var go = function () {
      var st = document.createElement('style');
      st.textContent = css;
      (document.head || document.documentElement).appendChild(st);
    };
    if (document.documentElement) go(); else document.addEventListener('DOMContentLoaded', go);
  }

  // Procedural filters: base selector, then :has-text / :upward / :xpath steps.
  var OPS = /:(has-text|-abp-contains|contains|upward|xpath|min-text-length|nth-ancestor)\(/g;
  function parseProc(s) {
    var m, first = -1;
    OPS.lastIndex = 0;
    var ops = [];
    var base = null;
    var idx = [];
    while ((m = OPS.exec(s))) idx.push({ at: m.index, name: m[1], from: OPS.lastIndex });
    if (!idx.length) return { base: s, ops: [] };
    base = s.slice(0, idx[0].at) || '*';
    for (var i = 0; i < idx.length; i++) {
      var end = i + 1 < idx.length ? idx[i + 1].at : s.length;
      var chunk = s.slice(idx[i].from, end);
      var close = chunk.lastIndexOf(')');
      ops.push({ n: idx[i].name, v: close >= 0 ? chunk.slice(0, close) : chunk });
    }
    return { base: base, ops: ops };
  }
  function textRe(v) {
    if (v.length > 2 && v[0] === '/' && /\/[a-z]*$/.test(v)) {
      var last = v.lastIndexOf('/');
      try { return new RegExp(v.slice(1, last), v.slice(last + 1)); } catch (e) { return null; }
    }
    return { test: function (t) { return t.indexOf(v) !== -1; } };
  }
  var procs = [];
  D.proc.forEach(function (e) {
    var s = usable(e);
    if (!s || unhide[s]) return;
    var p = parseProc(s);
    p.ops.forEach(function (o) { if (o.n === 'has-text' || o.n === '-abp-contains' || o.n === 'contains') o.re = textRe(o.v); });
    procs.push(p);
  });
  function runProcs() {
    procs.forEach(function (p) {
      var nodes;
      try { nodes = Array.prototype.slice.call(document.querySelectorAll(p.base)); } catch (e) { return; }
      p.ops.forEach(function (o) {
        var next = [];
        nodes.forEach(function (n) {
          if (o.n === 'has-text' || o.n === '-abp-contains' || o.n === 'contains') {
            if (o.re && o.re.test(n.textContent || '')) next.push(n);
          } else if (o.n === 'min-text-length') {
            if ((n.textContent || '').length >= parseInt(o.v, 10)) next.push(n);
          } else if (o.n === 'upward' || o.n === 'nth-ancestor') {
            var k = parseInt(o.v, 10), t = n;
            if (!isNaN(k)) { while (k-- > 0 && t) t = t.parentElement; }
            else { try { t = n.parentElement && n.parentElement.closest(o.v); } catch (e) { t = null; } }
            if (t) next.push(t);
          } else if (o.n === 'xpath') {
            try {
              var r = document.evaluate(o.v, n, null, 7, null);
              for (var i = 0; i < r.snapshotLength; i++) next.push(r.snapshotItem(i));
            } catch (e) {}
          }
        });
        nodes = next;
      });
      nodes.forEach(function (n) { if (n.style) n.style.setProperty('display', 'none', 'important'); });
    });
  }
  if (procs.length) {
    var timer = 0;
    var kick = function () { if (timer) return; timer = setTimeout(function () { timer = 0; runProcs(); }, 120); };
    var start = function () { runProcs(); new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }
}
