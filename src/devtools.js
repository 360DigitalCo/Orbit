// Orbit DevTools: written for Orbit, not copied from any browser. Injected into the top frame
// of web pages. F12 or Ctrl/Cmd+Shift+I opens it, Ctrl/Cmd+Shift+J opens the console and
// Ctrl/Cmd+Shift+C starts the element picker.
//
// Panels: Elements, Console, Network, Sources, Storage, Performance. Console messages and
// network requests are recorded from the start of the page, so opening the tools late still
// shows what happened.
(function () {
  'use strict';
  function __od(s) { var m = window.__orbitScheme; if (m === 'light') return ''; if (m === 'dark') return s.replace(/^@media \(prefers-color-scheme:dark\)\{/, '').replace(/\}$/, ''); return s; }
  if (window.top !== window || window.__orbitDT) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  if (location.hostname === '127.0.0.1' && /^\/games(\/|$)/.test(location.pathname)) return;   // built-in games run untouched
  try { Object.defineProperty(window, '__orbitDT', { value: true }); } catch (e) { return; }

  var MAX_LOG = 1000, MAX_NET = 500, MAX_BODY = 200000;
  var logs = [], nets = [], blockedUrls = [], timers = {}, counts = {}, groupDepth = 0;
  var ui = null;            // built on first open
  var open = false, tab = 'console';
  var tick = function () { if (ui) ui.refresh(); };

  // ---- recording: console -----------------------------------------------------------------
  function addLog(level, args, extra) {
    logs.push({ level: level, args: args, time: Date.now(), depth: groupDepth, extra: extra });
    if (logs.length > MAX_LOG) logs.shift();
    tick();
  }
  var origConsole = {};
  ['log', 'info', 'warn', 'error', 'debug', 'dir', 'table', 'trace'].forEach(function (m) {
    origConsole[m] = console[m];
    console[m] = function () {
      var a = Array.prototype.slice.call(arguments);
      var lvl = m === 'dir' || m === 'table' || m === 'trace' ? 'log' : m;
      addLog(lvl, a, m === 'table' ? 'table' : m === 'trace' ? String(new Error().stack || '') : null);
      return origConsole[m].apply(console, arguments);
    };
  });
  ['group', 'groupCollapsed'].forEach(function (m) {
    var o = console[m];
    console[m] = function () { addLog('log', Array.prototype.slice.call(arguments), 'group'); groupDepth++; return o && o.apply(console, arguments); };
  });
  var oGE = console.groupEnd;
  console.groupEnd = function () { groupDepth = Math.max(0, groupDepth - 1); return oGE && oGE.apply(console, arguments); };
  var oClear = console.clear;
  console.clear = function () { logs.length = 0; tick(); return oClear && oClear.apply(console, arguments); };
  var oAssert = console.assert;
  console.assert = function (c) { if (!c) addLog('error', ['Assertion failed:'].concat(Array.prototype.slice.call(arguments, 1))); return oAssert && oAssert.apply(console, arguments); };
  var oCount = console.count;
  console.count = function (l) { l = l === undefined ? 'default' : String(l); counts[l] = (counts[l] || 0) + 1; addLog('log', [l + ': ' + counts[l]]); return oCount && oCount.apply(console, arguments); };
  var oTime = console.time, oTimeEnd = console.timeEnd;
  console.time = function (l) { l = l === undefined ? 'default' : String(l); timers[l] = performance.now(); return oTime && oTime.apply(console, arguments); };
  console.timeEnd = function (l) { l = l === undefined ? 'default' : String(l); if (timers[l] != null) { addLog('log', [l + ': ' + (performance.now() - timers[l]).toFixed(2) + ' ms']); delete timers[l]; } return oTimeEnd && oTimeEnd.apply(console, arguments); };
  window.addEventListener('error', function (e) {
    if (e.target && e.target !== window && e.target.tagName) {
      addLog('error', ['Failed to load ' + (e.target.src || e.target.href || e.target.tagName)]);
    } else {
      addLog('error', [e.message + (e.filename ? '\n    at ' + e.filename + ':' + e.lineno + ':' + e.colno : '')]);
    }
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    addLog('error', ['Uncaught (in promise) ' + (r && r.stack ? r.stack : String(r))]);
  });

  // ---- recording: network -----------------------------------------------------------------
  function typeOf(url, initiator, ctype) {
    var u = String(url).split('?')[0].toLowerCase(), c = String(ctype || '').toLowerCase();
    if (initiator === 'fetch' || initiator === 'xmlhttprequest' || initiator === 'xhr') {
      if (/javascript/.test(c) || /\.m?js$/.test(u)) return 'js';
      return 'fetch';
    }
    if (initiator === 'script' || /\.m?js$/.test(u)) return 'js';
    if (initiator === 'css' || initiator === 'link' && /\.css$/.test(u) || /\.css$/.test(u)) return 'css';
    if (initiator === 'img' || initiator === 'image' || /\.(png|jpe?g|gif|webp|svg|ico|avif)$/.test(u)) return 'img';
    if (/\.(mp4|webm|mp3|ogg|wav|m4a)$/.test(u) || initiator === 'video' || initiator === 'audio') return 'media';
    if (/\.(woff2?|ttf|otf)$/.test(u)) return 'font';
    if (initiator === 'iframe' || initiator === 'navigation') return 'doc';
    return 'other';
  }
  function isBlocked(url) {
    var s = String(url);
    return blockedUrls.some(function (p) { return s.indexOf(p) >= 0; });
  }
  function headersToObj(h) {
    var o = {};
    try { if (h && h.forEach) h.forEach(function (v, k) { o[k] = v; }); else if (h) Object.keys(h).forEach(function (k) { o[k] = h[k]; }); } catch (e) {}
    return o;
  }
  function addNet(n) {
    nets.push(n);
    if (nets.length > MAX_NET) nets.shift();
    tick();
    return n;
  }
  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url, method = 'GET', reqHeaders = {}, body = null;
      try {
        url = typeof input === 'string' ? input : (input && input.url) || String(input);
        url = new URL(url, location.href).href;
        method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        reqHeaders = headersToObj((init && init.headers) || (input && input.headers));
        body = init && typeof init.body === 'string' ? init.body : null;
      } catch (e) {}
      var n = addNet({ id: nets.length + 1, kind: 'fetch', method: method, url: url, status: 0, state: 'pending', type: 'fetch', reqHeaders: reqHeaders, resHeaders: {}, body: null, reqBody: body, size: 0, start: performance.now(), time: 0 });
      if (isBlocked(url)) { n.state = 'blocked'; n.time = 0; tick(); return Promise.reject(new TypeError('Blocked by Orbit DevTools')); }
      return nativeFetch.apply(this, arguments).then(function (res) {
        n.status = res.status; n.state = res.ok ? 'done' : 'error'; n.resHeaders = headersToObj(res.headers);
        n.type = typeOf(url, 'fetch', res.headers.get('content-type'));
        n.time = performance.now() - n.start;
        try {
          res.clone().text().then(function (t) { n.size = t.length; n.body = t.slice(0, MAX_BODY); tick(); }).catch(function () {});
        } catch (e) {}
        tick();
        return res;
      }, function (err) { n.state = 'failed'; n.time = performance.now() - n.start; tick(); throw err; });
    };
  }
  var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send, XH = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (m, u) {
    try { this.__odt = { method: String(m).toUpperCase(), url: new URL(String(u), location.href).href, headers: {} }; } catch (e) {}
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) { if (this.__odt) this.__odt.headers[k] = v; return XH.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    var meta = this.__odt, xhr = this;
    if (meta) {
      var n = addNet({ id: nets.length + 1, kind: 'xhr', method: meta.method, url: meta.url, status: 0, state: 'pending', type: 'fetch', reqHeaders: meta.headers, resHeaders: {}, body: null, reqBody: typeof body === 'string' ? body : null, size: 0, start: performance.now(), time: 0 });
      if (isBlocked(meta.url)) { n.state = 'blocked'; try { xhr.abort(); } catch (e) {} tick(); return; }
      xhr.addEventListener('loadend', function () {
        n.status = xhr.status; n.state = xhr.status >= 200 && xhr.status < 400 ? 'done' : (xhr.status ? 'error' : 'failed');
        n.time = performance.now() - n.start;
        var h = {};
        try { (xhr.getAllResponseHeaders() || '').trim().split(/\r?\n/).forEach(function (l) { var i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }); } catch (e) {}
        n.resHeaders = h; n.type = typeOf(meta.url, 'xhr', h['content-type']);
        try { if (xhr.responseType === '' || xhr.responseType === 'text') { n.body = String(xhr.responseText).slice(0, MAX_BODY); n.size = xhr.responseText.length; } } catch (e) {}
        tick();
      });
    }
    return XS.apply(this, arguments);
  };
  try {
    new PerformanceObserver(function (list) {
      list.getEntries().forEach(function (e) {
        if (e.initiatorType === 'fetch' || e.initiatorType === 'xmlhttprequest') return;
        addNet({ id: nets.length + 1, kind: 'resource', method: 'GET', url: e.name, status: 200, state: 'done', type: typeOf(e.name, e.initiatorType), reqHeaders: {}, resHeaders: {}, body: null, size: e.transferSize || e.encodedBodySize || 0, start: e.startTime, time: e.duration });
      });
    }).observe({ type: 'resource', buffered: true });
  } catch (e) {}

  // ---- helpers ------------------------------------------------------------------------------
  function h(tag, props) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'class') e.className = props[k];
      else if (k === 'text') e.textContent = props[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), props[k]);
      else e.setAttribute(k, props[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return e;
  }
  function copy(text) {
    try { navigator.clipboard.writeText(text); return; } catch (e) {}
    var a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;left:-999px';
    document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove();
  }
  function bytes(n) { return !n ? '-' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
  function ms(n) { return n ? (n < 1000 ? n.toFixed(0) + ' ms' : (n / 1000).toFixed(2) + ' s') : '-'; }
  function short(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function selectorOf(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.documentElement) {
      var p = el.tagName.toLowerCase();
      if (el.id) { parts.unshift('#' + CSS.escape(el.id)); break; }
      var sib = el.parentElement ? Array.prototype.filter.call(el.parentElement.children, function (c) { return c.tagName === el.tagName; }) : [];
      if (sib.length > 1) p += ':nth-of-type(' + (sib.indexOf(el) + 1) + ')';
      parts.unshift(p); el = el.parentElement;
    }
    return parts.join(' > ') || 'html';
  }
  function curl(n) {
    var s = "curl '" + n.url + "'";
    if (n.method !== 'GET') s += ' -X ' + n.method;
    Object.keys(n.reqHeaders || {}).forEach(function (k) { s += " -H '" + k + ': ' + String(n.reqHeaders[k]).replace(/'/g, "'\\''") + "'"; });
    if (n.reqBody) s += " --data-raw '" + String(n.reqBody).replace(/'/g, "'\\''") + "'";
    return s;
  }

  // Values in the console: primitives inline, objects expandable.
  function preview(v, deep) {
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    var t = typeof v;
    if (t === 'string') return deep ? JSON.stringify(short(v, 60)) : v;
    if (t === 'function') return 'ƒ ' + (v.name || '(anonymous)') + '()';
    if (t !== 'object') return String(v);
    if (v instanceof Error) return v.stack || String(v);
    if (v instanceof Element) return '<' + v.tagName.toLowerCase() + (v.id ? ' id="' + v.id + '"' : '') + (v.className && typeof v.className === 'string' ? ' class="' + v.className + '"' : '') + '>';
    if (Array.isArray(v)) return 'Array(' + v.length + ')' + (deep ? '' : ' [' + v.slice(0, 5).map(function (x) { return preview(x, true); }).join(', ') + (v.length > 5 ? ', …' : '') + ']');
    var keys; try { keys = Object.keys(v); } catch (e) { keys = []; }
    var name = (v.constructor && v.constructor.name) || 'Object';
    return name + (deep ? '' : ' {' + keys.slice(0, 4).map(function (k) { var x; try { x = v[k]; } catch (e) { x = '(error)'; } return k + ': ' + preview(x, true); }).join(', ') + (keys.length > 4 ? ', …' : '') + '}');
  }
  function valueEl(v) {
    var isObj = v && (typeof v === 'object') && !(v instanceof Error) && !(v instanceof Element) || (typeof v === 'function');
    var box = h('span', { class: 'val ' + (typeof v) });
    if (!isObj) { box.textContent = preview(v, false); return box; }
    var caret = h('span', { class: 'caret', text: '▶' }), kids = null;
    var label = h('span', { text: preview(v, false) });
    box.appendChild(caret); box.appendChild(label);
    caret.addEventListener('click', function () {
      if (kids) { kids.remove(); kids = null; caret.textContent = '▶'; return; }
      kids = h('div', { class: 'kids' });
      var keys; try { keys = Object.getOwnPropertyNames(v); } catch (e) { keys = []; }
      keys.slice(0, 200).forEach(function (k) {
        var x; try { x = v[k]; } catch (e) { x = '(error)'; }
        kids.appendChild(h('div', null, h('span', { class: 'key', text: k + ': ' }), valueEl(x)));
      });
      box.appendChild(kids); caret.textContent = '▼';
    });
    return box;
  }

  // ---- the panel ----------------------------------------------------------------------------
  var CSS_TEXT = '' +
    ':host{all:initial}*{box-sizing:border-box}' +
    '.dt{position:fixed;left:0;right:0;bottom:0;height:var(--h,320px);display:flex;flex-direction:column;background:#fff;color:#1b2433;border-top:1px solid #cdd7e8;font:12px/1.45 ui-monospace,Consolas,Menlo,monospace;z-index:2147483646;box-shadow:0 -6px 24px rgba(16,32,70,.18)}' +
    '.dt.right{left:auto;top:0;width:var(--w,460px);height:auto;border-top:0;border-left:1px solid #cdd7e8}' +
    '.grip{height:5px;cursor:ns-resize;background:transparent;flex:none}.right .grip{position:absolute;left:0;top:0;bottom:0;width:5px;height:auto;cursor:ew-resize}' +
    '.bar{display:flex;flex-wrap:wrap;align-items:center;gap:2px;padding:3px 6px;border-bottom:1px solid #cdd7e8;background:#eef2fa;flex:none;font:12px system-ui,sans-serif}' +
    '.bar button{border:0;background:none;color:inherit;font:inherit;padding:4px 10px;border-radius:6px;cursor:pointer}.bar button:hover{background:rgba(26,98,230,.12)}' +
    '.bar button.on{background:#1a62e6;color:#fff}.bar .xbtn{font-size:15px;line-height:1;padding:4px 9px;margin-left:2px}.bar .xbtn:hover{background:#d93025;color:#fff}.sp{flex:1}.main{flex:1;min-height:0;display:flex;flex-direction:column}' +
    '.tools{display:flex;gap:6px;align-items:center;padding:4px 8px;border-bottom:1px solid #e1e7f2;flex:none;font:12px system-ui,sans-serif}' +
    '.tools input[type=text],.tools select,.cmd input{border:1px solid #cdd7e8;border-radius:6px;padding:3px 8px;font:inherit;background:#fff;color:inherit;min-width:0}' +
    '.tools button,.btn{border:1px solid #cdd7e8;background:#fff;color:inherit;border-radius:6px;padding:2px 8px;font:12px system-ui,sans-serif;cursor:pointer}.tools button:hover,.btn:hover{border-color:#1a62e6;color:#1a62e6}' +
    '.list{flex:1;min-height:0;overflow:auto}.split{flex:1;min-height:0;display:flex}.split>.l{flex:1;min-width:0;overflow:auto}.split>.r{width:45%;border-left:1px solid #e1e7f2;overflow:auto;padding:6px 8px}' +
    '.row{display:flex;gap:8px;padding:2px 8px;border-bottom:1px solid #f0f3f9;white-space:pre-wrap;word-break:break-word;align-items:flex-start}.row:hover{background:#f6f8fc}' +
    '.row.sel{background:#dbe7ff}.warn{background:#fff8e1;color:#7a5b00}.error{background:#fdecec;color:#b3261e}.info{color:#1a62e6}.debug{color:#6b7790}' +
    '.t{color:#6b7790;flex:none}.caret{cursor:pointer;color:#6b7790;margin-right:4px}.kids{margin-left:16px}.key{color:#8a2bb5}.val.string{color:#a31515}.val.number,.val.boolean{color:#1a62e6}.val.undefined,.val.object{color:inherit}' +
    '.cmd{display:flex;align-items:center;gap:6px;padding:4px 8px;border-top:1px solid #cdd7e8;flex:none}.cmd input{flex:1;font-family:inherit}' +
    'table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:2px 8px;border-bottom:1px solid #f0f3f9;white-space:nowrap;max-width:380px;overflow:hidden;text-overflow:ellipsis}th{position:sticky;top:0;background:#eef2fa;font:600 12px system-ui,sans-serif}' +
    'tr.sel td{background:#dbe7ff}tr:hover td{background:#f6f8fc}.bad{color:#b3261e}.ok{color:#1b7f3a}.wf{display:inline-block;height:6px;border-radius:3px;background:#1a62e6;vertical-align:middle}' +
    '.node{padding-left:14px;white-space:pre-wrap;word-break:break-all}.node .nh{cursor:default;padding:0 4px;border-radius:3px}.node .nh:hover{background:#eef2fa}.node .nh.sel{background:#dbe7ff}' +
    '.tag{color:#8a2bb5}.an{color:#a35200}.av{color:#1a62e6}.txt{color:#55607a}.cm{color:#2e7d32}h4{margin:8px 0 4px;font:600 12px system-ui,sans-serif}pre{margin:0;white-space:pre-wrap;word-break:break-all}' +
    '.kv{display:grid;grid-template-columns:140px 1fr;gap:2px 8px}.kv div:nth-child(odd){color:#6b7790}' +
    '.gauge{display:inline-block;min-width:150px;margin:6px 10px 6px 0;padding:8px 12px;border:1px solid #cdd7e8;border-radius:10px}.gauge b{display:block;font:600 18px system-ui,sans-serif}' +
    __od('@media (prefers-color-scheme:dark){.dt{background:#161c27;color:#e8edf7;border-color:#2c3649}.bar,th{background:#1f2735}.tools,.bar,.row,td,th,.cmd,.split>.r{border-color:#2c3649}') +
    '.tools input[type=text],.tools select,.cmd input,.tools button,.btn{background:#1a212d;color:#e8edf7;border-color:#2c3649}.row:hover,tr:hover td{background:#1d2533}.row.sel,tr.sel td,.node .nh.sel{background:#223a6b}' +
    '.warn{background:#2c2610;color:#f2c94c}.error{background:#321818;color:#ff8a80}.node .nh:hover{background:#1f2735}.gauge{border-color:#2c3649}}';

  function build() {
    var host = h('div');
    host.style.cssText = 'all:initial';
    var root = host.attachShadow({ mode: 'closed' });
    root.appendChild(h('style', { text: CSS_TEXT }));
    var panel = h('div', { class: 'dt right' });   // docked to the right by default
    var grip = h('div', { class: 'grip' });
    var bar = h('div', { class: 'bar' });
    var main = h('div', { class: 'main' });
    panel.appendChild(grip); panel.appendChild(bar); panel.appendChild(main);
    root.appendChild(panel);

    var tabs = [['elements', 'Elements'], ['console', 'Console'], ['network', 'Network'], ['sources', 'Sources'], ['storage', 'Storage'], ['perf', 'Performance']];
    var tabBtns = {};
    tabs.forEach(function (t) {
      tabBtns[t[0]] = h('button', { text: t[1], onclick: function () { show(t[0]); } });
      bar.appendChild(tabBtns[t[0]]);
    });
    bar.appendChild(h('span', { class: 'sp' }));
    var pickBtn = h('button', { text: 'Pick element', title: 'Ctrl+Shift+C', onclick: function () { startPick(); } });
    var dockBtn = h('button', { text: 'Dock bottom', onclick: function () { panel.classList.toggle('right'); dockBtn.textContent = panel.classList.contains('right') ? 'Dock bottom' : 'Dock right'; } });
    bar.appendChild(pickBtn); bar.appendChild(dockBtn);
    bar.appendChild(h('button', { text: '\u2715', title: 'Close', class: 'xbtn', onclick: function () { close(); } }));

    // drag to resize
    grip.addEventListener('mousedown', function (e) {
      e.preventDefault();
      var right = panel.classList.contains('right');
      var move = function (ev) {
        if (right) panel.style.setProperty('--w', Math.max(280, window.innerWidth - ev.clientX) + 'px');
        else panel.style.setProperty('--h', Math.max(120, window.innerHeight - ev.clientY) + 'px');
      };
      var up = function () { window.removeEventListener('mousemove', move, true); window.removeEventListener('mouseup', up, true); };
      window.addEventListener('mousemove', move, true); window.addEventListener('mouseup', up, true);
    });

    var state = { filter: '', level: 'all', preserve: true, net: 'all', netq: '', selNet: null, selNode: null, history: [], hpos: 0, last: undefined, st: 'local', fps: 0 };
    var highlight = null;
    var picking = false;

    // ---------- Console ----------
    function viewConsole() {
      main.textContent = '';
      var q = h('input', { type: 'text', placeholder: 'Filter', value: state.filter });
      q.addEventListener('input', function () { state.filter = q.value; paintLogs(); });
      var lv = h('select', null, h('option', { value: 'all', text: 'All levels' }), h('option', { value: 'error', text: 'Errors' }), h('option', { value: 'warn', text: 'Warnings' }), h('option', { value: 'info', text: 'Info' }), h('option', { value: 'log', text: 'Logs' }));
      lv.value = state.level; lv.addEventListener('change', function () { state.level = lv.value; paintLogs(); });
      var pl = h('label', null, h('input', { type: 'checkbox' }), ' Preserve log');
      pl.firstChild.checked = state.preserve; pl.firstChild.addEventListener('change', function () { state.preserve = pl.firstChild.checked; });
      main.appendChild(h('div', { class: 'tools' }, h('button', { text: 'Clear', onclick: function () { logs.length = 0; paintLogs(); } }), q, lv, pl,
        h('button', { text: 'Copy all', onclick: function () { copy(logs.map(function (l) { return l.args.map(function (a) { return preview(a, false); }).join(' '); }).join('\n')); } })));
      var list = h('div', { class: 'list' }); list.id = 'logs'; main.appendChild(list);
      var input = h('input', { type: 'text', placeholder: 'Run JavaScript. $0 is the selected element, $_ the last result.', spellcheck: 'false' });
      main.appendChild(h('div', { class: 'cmd' }, '›', input));
      input.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter' && input.value.trim()) {
          var code = input.value; input.value = '';
          state.history.push(code); state.hpos = state.history.length;
          runCode(code);
        } else if (e.key === 'ArrowUp') { if (state.hpos > 0) input.value = state.history[--state.hpos] || ''; e.preventDefault(); }
        else if (e.key === 'ArrowDown') { if (state.hpos < state.history.length) input.value = state.history[++state.hpos] || ''; e.preventDefault(); }
      });
      input.addEventListener('keyup', function (e) { e.stopPropagation(); });
      paintLogs();
      setTimeout(function () { input.focus(); }, 0);
    }
    function runCode(code) {
      addLog('log', [code], 'input');
      try {
        var res;
        if (/\$0|\$_|\$\$?\(|copy\(/.test(code)) {
          var $0 = state.selNode, $_ = state.last;
          var $ = window.$ || function (s) { return document.querySelector(s); };
          var $$ = window.$$ || function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
          var cp = copy;
          res = (function ($0, $_, $, $$, copy) { return eval(code); })($0, $_, $, $$, cp);
        } else {
          res = (0, eval)(code);
        }
        state.last = res;
        addLog('log', [res], 'result');
      } catch (err) { addLog('error', [err && err.stack ? err.stack : String(err)]); }
    }
    function paintLogs() {
      var list = main.querySelector('#logs');
      if (!list) return;
      var stick = list.scrollTop + list.clientHeight >= list.scrollHeight - 30;
      list.textContent = '';
      var q = state.filter.toLowerCase();
      logs.forEach(function (l) {
        if (state.level !== 'all' && l.level !== state.level) return;
        if (q && l.args.map(function (a) { return preview(a, false); }).join(' ').toLowerCase().indexOf(q) < 0) return;
        var row = h('div', { class: 'row ' + l.level });
        row.style.paddingLeft = (8 + l.depth * 14) + 'px';
        row.appendChild(h('span', { class: 't', text: l.extra === 'input' ? '›' : l.extra === 'result' ? '‹' : new Date(l.time).toTimeString().slice(0, 8) }));
        var body = h('span');
        if (l.extra === 'table' && l.args[0] && typeof l.args[0] === 'object') body.appendChild(tableEl(l.args[0]));
        else l.args.forEach(function (a, i) { if (i) body.appendChild(document.createTextNode(' ')); body.appendChild(valueEl(a)); });
        if (l.extra && l.extra.length > 12 && l.extra !== 'input' && l.extra !== 'result' && l.extra !== 'table' && l.extra !== 'group') body.appendChild(h('pre', { class: 'txt', text: l.extra }));
        row.appendChild(body);
        list.appendChild(row);
      });
      if (stick) list.scrollTop = list.scrollHeight;
    }
    function tableEl(data) {
      var rows = Array.isArray(data) ? data.map(function (v, i) { return [i, v]; }) : Object.keys(data).map(function (k) { return [k, data[k]]; });
      var cols = [];
      rows.forEach(function (r) { if (r[1] && typeof r[1] === 'object') Object.keys(r[1]).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); }); });
      var t = h('table'), head = h('tr', null, h('th', { text: '(index)' }));
      cols.forEach(function (c) { head.appendChild(h('th', { text: c })); });
      if (!cols.length) head.appendChild(h('th', { text: 'Value' }));
      t.appendChild(head);
      rows.slice(0, 100).forEach(function (r) {
        var tr = h('tr', null, h('td', { text: String(r[0]) }));
        if (cols.length) cols.forEach(function (c) { tr.appendChild(h('td', { text: r[1] && typeof r[1] === 'object' && c in r[1] ? preview(r[1][c], true) : '' })); });
        else tr.appendChild(h('td', { text: preview(r[1], true) }));
        t.appendChild(tr);
      });
      return t;
    }

    // ---------- Network ----------
    var NET_TYPES = [['all', 'All'], ['fetch', 'Fetch/XHR'], ['js', 'JS'], ['css', 'CSS'], ['img', 'Img'], ['media', 'Media'], ['font', 'Font'], ['doc', 'Doc'], ['other', 'Other']];
    function viewNetwork() {
      main.textContent = '';
      var q = h('input', { type: 'text', placeholder: 'Filter by URL', value: state.netq });
      q.addEventListener('input', function () { state.netq = q.value; paintNet(); });
      var types = h('select');
      NET_TYPES.forEach(function (t) { types.appendChild(h('option', { value: t[0], text: t[1] })); });
      types.value = state.net; types.addEventListener('change', function () { state.net = types.value; paintNet(); });
      main.appendChild(h('div', { class: 'tools' },
        h('button', { text: 'Clear', onclick: function () { nets.length = 0; state.selNet = null; paintNet(); } }), q, types,
        h('button', { text: 'Export HAR', onclick: exportHar }),
        h('span', { id: 'netinfo', class: 't' })));
      var sp = h('div', { class: 'split' }, h('div', { class: 'l', id: 'netl' }), h('div', { class: 'r', id: 'netr', style: 'display:none' }));
      main.appendChild(sp);
      paintNet();
    }
    function paintNet() {
      var l = main.querySelector('#netl'), r = main.querySelector('#netr');
      if (!l) return;
      var top = l.scrollTop;
      l.textContent = '';
      var t = h('table'), q = state.netq.toLowerCase(), total = 0, shown = 0, maxT = 1;
      t.appendChild(h('tr', null, h('th', { text: 'Name' }), h('th', { text: 'Status' }), h('th', { text: 'Method' }), h('th', { text: 'Type' }), h('th', { text: 'Size' }), h('th', { text: 'Time' }), h('th', { text: 'Waterfall' })));
      nets.forEach(function (n) { maxT = Math.max(maxT, n.start + n.time); });
      nets.forEach(function (n) {
        if (state.net !== 'all' && n.type !== state.net) return;
        if (q && n.url.toLowerCase().indexOf(q) < 0) return;
        shown++; total += n.size || 0;
        var name = n.url.split('/').filter(Boolean).pop() || n.url;
        var st = n.state === 'blocked' ? 'blocked' : n.state === 'failed' ? 'failed' : n.state === 'pending' ? '…' : String(n.status);
        var tr = h('tr', { class: state.selNet === n ? 'sel' : '' },
          h('td', { text: short(name, 40), title: n.url }),
          h('td', { class: n.state === 'error' || n.state === 'failed' || n.state === 'blocked' ? 'bad' : 'ok', text: st }),
          h('td', { text: n.method }), h('td', { text: n.type }), h('td', { text: bytes(n.size) }), h('td', { text: ms(n.time) }));
        var wf = h('span', { class: 'wf' }); wf.style.marginLeft = (n.start / maxT * 100) + 'px'; wf.style.width = Math.max(2, n.time / maxT * 100) + 'px';
        tr.appendChild(h('td', null, wf));
        tr.addEventListener('click', function () { state.selNet = n; paintNet(); });
        t.appendChild(tr);
      });
      l.appendChild(t); l.scrollTop = top;
      var info = main.querySelector('#netinfo');
      if (info) info.textContent = shown + ' requests, ' + bytes(total) + ' transferred';
      var n = state.selNet;
      if (!n) { r.style.display = 'none'; return; }
      r.style.display = ''; r.textContent = '';
      r.appendChild(h('div', null, h('button', { class: 'btn', text: 'Copy as cURL', onclick: function () { copy(curl(n)); } }), ' ',
        h('button', { class: 'btn', text: 'Copy URL', onclick: function () { copy(n.url); } }), ' ',
        h('button', { class: 'btn', text: isBlocked(n.url) ? 'Unblock URL' : 'Block URL', onclick: function () { var i = blockedUrls.indexOf(n.url); if (i >= 0) blockedUrls.splice(i, 1); else blockedUrls.push(n.url); paintNet(); } })));
      r.appendChild(h('h4', { text: 'General' }));
      var kv = h('div', { class: 'kv' });
      [['URL', n.url], ['Method', n.method], ['Status', n.state === 'blocked' ? 'Blocked by DevTools' : n.status], ['Type', n.type], ['Size', bytes(n.size)], ['Time', ms(n.time)]].forEach(function (p) { kv.appendChild(h('div', { text: p[0] })); kv.appendChild(h('div', { text: String(p[1]) })); });
      r.appendChild(kv);
      [['Request headers', n.reqHeaders], ['Response headers', n.resHeaders]].forEach(function (s) {
        var keys = Object.keys(s[1] || {});
        if (!keys.length) return;
        r.appendChild(h('h4', { text: s[0] }));
        var kv2 = h('div', { class: 'kv' });
        keys.forEach(function (k) { kv2.appendChild(h('div', { text: k })); kv2.appendChild(h('div', { text: String(s[1][k]) })); });
        r.appendChild(kv2);
      });
      if (n.reqBody) { r.appendChild(h('h4', { text: 'Request body' })); r.appendChild(h('pre', { text: short(n.reqBody, 4000) })); }
      if (n.body != null) {
        r.appendChild(h('h4', { text: 'Response' }));
        var body = n.body;
        try { if (/json/.test(n.resHeaders['content-type'] || '')) body = JSON.stringify(JSON.parse(n.body), null, 2); } catch (e) {}
        r.appendChild(h('pre', { text: short(body, 20000) }));
      }
    }
    function exportHar() {
      var har = { log: { version: '1.2', creator: { name: 'Orbit DevTools', version: '1' }, entries: nets.map(function (n) {
        return { startedDateTime: new Date(performance.timeOrigin + n.start).toISOString(), time: n.time, request: { method: n.method, url: n.url, headers: Object.keys(n.reqHeaders || {}).map(function (k) { return { name: k, value: String(n.reqHeaders[k]) }; }), queryString: [], headersSize: -1, bodySize: -1, httpVersion: 'HTTP/1.1', cookies: [] },
          response: { status: n.status, statusText: '', httpVersion: 'HTTP/1.1', headers: Object.keys(n.resHeaders || {}).map(function (k) { return { name: k, value: String(n.resHeaders[k]) }; }), cookies: [], content: { size: n.size, mimeType: n.resHeaders['content-type'] || '', text: n.body || '' }, redirectURL: '', headersSize: -1, bodySize: n.size }, cache: {}, timings: { send: 0, wait: n.time, receive: 0 } };
      }) } };
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(har)], { type: 'application/json' }));
      a.download = (location.hostname || 'page') + '.har';
      document.body.appendChild(a); a.click(); a.remove();
    }

    // ---------- Elements ----------
    function viewElements() {
      main.textContent = '';
      main.appendChild(h('div', { class: 'tools' },
        h('button', { text: 'Pick element', onclick: startPick }),
        h('button', { text: 'Refresh', onclick: viewElements }),
        h('span', { class: 't', text: 'Double-click text or an attribute value to edit. Delete removes the node.' })));
      var sp = h('div', { class: 'split' }, h('div', { class: 'l', id: 'tree' }), h('div', { class: 'r', id: 'sty' }));
      main.appendChild(sp);
      var tree = main.querySelector('#tree');
      tree.appendChild(nodeEl(document.documentElement, 0, true));
      if (state.selNode) selectNode(state.selNode, true);
    }
    function nodeEl(n, depth, open) {
      var wrap = h('div', { class: 'node' });
      if (n.nodeType === 3) {
        var tx = (n.nodeValue || '').trim();
        if (!tx) return null;
        var line = h('div', { class: 'nh txt', text: short(tx, 200) });
        line.addEventListener('dblclick', function () { var v = window.prompt('Edit text', n.nodeValue); if (v !== null) { n.nodeValue = v; line.textContent = short(v.trim(), 200); } });
        wrap.appendChild(line); return wrap;
      }
      if (n.nodeType === 8) { wrap.appendChild(h('div', { class: 'nh cm', text: '<!-- ' + short(n.nodeValue, 80) + ' -->' })); return wrap; }
      if (n.nodeType !== 1) return null;
      var kids = Array.prototype.filter.call(n.childNodes, function (c) { return c.nodeType === 1 || (c.nodeType === 3 && c.nodeValue.trim()) || c.nodeType === 8; });
      var head = h('div', { class: 'nh' });
      var caret = h('span', { class: 'caret', text: kids.length ? (open ? '▼' : '▶') : '  ' });
      head.appendChild(caret);
      head.appendChild(document.createTextNode('<'));
      head.appendChild(h('span', { class: 'tag', text: n.tagName.toLowerCase() }));
      Array.prototype.forEach.call(n.attributes, function (a) {
        head.appendChild(document.createTextNode(' '));
        head.appendChild(h('span', { class: 'an', text: a.name }));
        head.appendChild(document.createTextNode('="'));
        var av = h('span', { class: 'av', text: short(a.value, 80) });
        av.addEventListener('dblclick', function (e) { e.stopPropagation(); var v = window.prompt('Edit ' + a.name, a.value); if (v !== null) { n.setAttribute(a.name, v); av.textContent = short(v, 80); } });
        head.appendChild(av);
        head.appendChild(document.createTextNode('"'));
      });
      head.appendChild(document.createTextNode('>'));
      head.addEventListener('click', function () { selectNode(n); });
      wrap.appendChild(head);
      var box = null;
      var toggle = function (force) {
        if (!kids.length) return;
        if (box) { box.remove(); box = null; caret.textContent = '▶'; if (force !== true) return; }
        box = h('div'); caret.textContent = '▼';
        kids.forEach(function (c) { var e = nodeEl(c, depth + 1, depth < 1); if (e) box.appendChild(e); });
        wrap.appendChild(box);
      };
      caret.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
      if (open) toggle(true);
      wrap.__n = n; wrap.__toggle = function () { if (!box) toggle(true); };
      return wrap;
    }
    function selectNode(n, quiet) {
      state.selNode = n;
      var tree = main.querySelector('#tree'), sty = main.querySelector('#sty');
      if (!tree || !sty) return;
      // open the path down to the node
      var chain = [], c = n;
      while (c && c !== document.documentElement) { chain.unshift(c); c = c.parentNode; }
      var cur = tree.firstChild;
      chain.forEach(function (target) {
        if (!cur) return;
        if (cur.__toggle) cur.__toggle();
        var kids = cur.lastChild && cur.lastChild.childNodes ? Array.prototype.slice.call(cur.lastChild.childNodes) : [];
        cur = kids.filter(function (k) { return k.__n === target; })[0] || null;
      });
      Array.prototype.forEach.call(tree.querySelectorAll('.nh.sel'), function (x) { x.classList.remove('sel'); });
      var hdr = (cur || tree.firstChild) && (cur || tree.firstChild).firstChild;
      if (hdr && hdr.classList) { hdr.classList.add('sel'); if (!quiet) hdr.scrollIntoView({ block: 'nearest' }); }
      sty.textContent = '';
      if (n.nodeType !== 1) return;
      var btns = h('div', null,
        h('button', { class: 'btn', text: 'Copy selector', onclick: function () { copy(selectorOf(n)); } }), ' ',
        h('button', { class: 'btn', text: 'Copy HTML', onclick: function () { copy(n.outerHTML); } }), ' ',
        h('button', { class: 'btn', text: 'Scroll to', onclick: function () { n.scrollIntoView({ block: 'center' }); flash(n); } }), ' ',
        h('button', { class: 'btn', text: 'Hide', onclick: function () { n.style.setProperty('visibility', n.style.visibility === 'hidden' ? '' : 'hidden'); } }), ' ',
        h('button', { class: 'btn', text: 'Delete', onclick: function () { n.remove(); state.selNode = null; viewElements(); } }));
      sty.appendChild(btns);
      sty.appendChild(h('h4', { text: selectorOf(n) }));
      var r = n.getBoundingClientRect(), cs = getComputedStyle(n);
      sty.appendChild(h('h4', { text: 'Box model' }));
      var kv = h('div', { class: 'kv' });
      [['size', Math.round(r.width) + ' × ' + Math.round(r.height)], ['margin', cs.margin], ['padding', cs.padding], ['border', cs.borderWidth]].forEach(function (p) { kv.appendChild(h('div', { text: p[0] })); kv.appendChild(h('div', { text: p[1] })); });
      sty.appendChild(kv);
      sty.appendChild(h('h4', { text: 'Computed style' }));
      var kv2 = h('div', { class: 'kv' });
      ['display', 'position', 'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'z-index', 'opacity', 'overflow', 'flex', 'grid-template-columns', 'cursor'].forEach(function (p) {
        var v = cs.getPropertyValue(p); if (!v || v === 'auto' || v === 'none' && p !== 'display') return;
        kv2.appendChild(h('div', { text: p })); kv2.appendChild(h('div', { text: v }));
      });
      sty.appendChild(kv2);
      flash(n);
    }
    function flash(n) {
      if (!n || !n.getBoundingClientRect) return;
      if (!highlight) { highlight = document.createElement('div'); highlight.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483645;background:rgba(26,98,230,.25);outline:1px solid #1a62e6;transition:all .08s'; }
      var r = n.getBoundingClientRect();
      highlight.style.left = r.left + 'px'; highlight.style.top = r.top + 'px'; highlight.style.width = r.width + 'px'; highlight.style.height = r.height + 'px';
      (document.body || document.documentElement).appendChild(highlight);
      clearTimeout(flash.t); flash.t = setTimeout(function () { if (highlight && !picking) highlight.remove(); }, 1500);
    }
    function startPick() {
      show('elements');
      picking = true; host.style.pointerEvents = 'none';
      var move = function (e) { var t = document.elementFromPoint(e.clientX, e.clientY); if (t && t !== host) flash(t); };
      var done = function (e) {
        e.preventDefault(); e.stopPropagation();
        window.removeEventListener('mousemove', move, true); window.removeEventListener('click', done, true); window.removeEventListener('keydown', esc, true);
        picking = false; host.style.pointerEvents = '';
        var t = document.elementFromPoint(e.clientX, e.clientY);
        if (highlight) highlight.remove();
        if (t) { viewElements(); selectNode(t); }
      };
      var esc = function (e) { if (e.key === 'Escape') { window.removeEventListener('mousemove', move, true); window.removeEventListener('click', done, true); window.removeEventListener('keydown', esc, true); picking = false; host.style.pointerEvents = ''; if (highlight) highlight.remove(); } };
      window.addEventListener('mousemove', move, true); window.addEventListener('click', done, true); window.addEventListener('keydown', esc, true);
    }

    // ---------- Sources ----------
    function viewSources() {
      main.textContent = '';
      var list = h('div', { class: 'l' }), view = h('div', { class: 'r' });
      view.style.width = '60%';
      var urls = [];
      Array.prototype.forEach.call(document.scripts, function (s, i) { urls.push([s.src ? s.src : 'inline script #' + (i + 1), s.src ? null : s.textContent]); });
      Array.prototype.forEach.call(document.styleSheets, function (s) { if (s.href) urls.push([s.href, null]); });
      Array.prototype.forEach.call(document.querySelectorAll('style'), function (s, i) { urls.push(['inline style #' + (i + 1), s.textContent]); });
      urls.push([location.href + '  (page source)', null, true]);
      urls.forEach(function (u) {
        list.appendChild(h('div', { class: 'row', text: u[0], onclick: function () {
          view.textContent = 'Loading…';
          var show = function (t) { view.textContent = ''; var lines = String(t).split('\n').slice(0, 5000); var pre = h('pre'); pre.textContent = lines.map(function (l, i) { return String(i + 1).padStart(4, ' ') + '  ' + l; }).join('\n'); view.appendChild(pre); };
          if (u[1] != null) show(u[1]);
          else nativeFetch(u[2] ? location.href : u[0]).then(function (r) { return r.text(); }).then(show).catch(function () { view.textContent = 'This file could not be fetched (the site does not allow it).'; });
        } }));
      });
      main.appendChild(h('div', { class: 'split' }, list, view));
    }

    // ---------- Storage ----------
    function viewStorage() {
      main.textContent = '';
      var sel = h('select', null, h('option', { value: 'local', text: 'Local storage' }), h('option', { value: 'session', text: 'Session storage' }), h('option', { value: 'cookies', text: 'Cookies' }), h('option', { value: 'idb', text: 'IndexedDB' }));
      sel.value = state.st; sel.addEventListener('change', function () { state.st = sel.value; viewStorage(); });
      var tools = h('div', { class: 'tools' }, sel);
      main.appendChild(tools);
      var list = h('div', { class: 'list' }); main.appendChild(list);
      var store = state.st === 'local' ? 'localStorage' : state.st === 'session' ? 'sessionStorage' : null;
      if (store) {
        var S; try { S = window[store]; S.length; } catch (e) { list.textContent = 'Not available on this page.'; return; }
        tools.appendChild(h('button', { text: 'Add', onclick: function () { var k = window.prompt('Key'); if (k) { S.setItem(k, window.prompt('Value') || ''); viewStorage(); } } }));
        tools.appendChild(h('button', { text: 'Clear all', onclick: function () { S.clear(); viewStorage(); } }));
        var t = h('table'); t.appendChild(h('tr', null, h('th', { text: 'Key' }), h('th', { text: 'Value' }), h('th')));
        for (var i = 0; i < S.length; i++) (function (k) {
          var v = h('td', { text: short(S.getItem(k), 300), title: 'Double-click to edit' });
          v.addEventListener('dblclick', function () { var nv = window.prompt('Value for ' + k, S.getItem(k)); if (nv !== null) { S.setItem(k, nv); viewStorage(); } });
          t.appendChild(h('tr', null, h('td', { text: k }), v, h('td', null, h('button', { class: 'btn', text: 'Delete', onclick: function () { S.removeItem(k); viewStorage(); } }))));
        })(S.key(i));
        list.appendChild(t);
      } else if (state.st === 'cookies') {
        tools.appendChild(h('span', { class: 't', text: 'Cookies marked HttpOnly are hidden from page scripts and cannot be shown here.' }));
        var t2 = h('table'); t2.appendChild(h('tr', null, h('th', { text: 'Name' }), h('th', { text: 'Value' }), h('th')));
        document.cookie.split(';').map(function (c) { return c.trim(); }).filter(Boolean).forEach(function (c) {
          var i2 = c.indexOf('='), k = i2 < 0 ? c : c.slice(0, i2), v = i2 < 0 ? '' : c.slice(i2 + 1);
          t2.appendChild(h('tr', null, h('td', { text: k }), h('td', { text: short(v, 300) }), h('td', null, h('button', { class: 'btn', text: 'Delete', onclick: function () { document.cookie = k + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'; viewStorage(); } }))));
        });
        list.appendChild(t2);
      } else {
        if (indexedDB && indexedDB.databases) indexedDB.databases().then(function (dbs) {
          list.textContent = '';
          if (!dbs.length) list.textContent = 'No databases.';
          dbs.forEach(function (d) { list.appendChild(h('div', { class: 'row', text: d.name + '  (version ' + d.version + ')' })); });
        }).catch(function () { list.textContent = 'Not available.'; });
        else list.textContent = 'This engine cannot list IndexedDB databases.';
      }
    }

    // ---------- Performance ----------
    var perf = { lcp: 0, cls: 0, fcp: 0, long: 0, frames: 0, last: performance.now() };
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { perf.lcp = e.startTime; }); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (!e.hadRecentInput) perf.cls += e.value; }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { perf.fcp = e.startTime; }); }).observe({ type: 'paint', buffered: true }); } catch (e) {}
    try { new PerformanceObserver(function (l) { perf.long += l.getEntries().length; }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
    function frame(t) { perf.frames++; if (t - perf.last >= 1000) { state.fps = Math.round(perf.frames * 1000 / (t - perf.last)); perf.frames = 0; perf.last = t; if (open && tab === 'perf') viewPerf(); } if (open) requestAnimationFrame(frame); }
    function viewPerf() {
      main.textContent = '';
      var nav = (performance.getEntriesByType('navigation') || [])[0] || {};
      var total = nets.reduce(function (a, n) { return a + (n.size || 0); }, 0);
      var heap = performance.memory ? bytes(performance.memory.usedJSHeapSize) : 'n/a';
      var box = h('div', { class: 'list', style: 'padding:8px' });
      [['Frames per second', state.fps], ['First paint', ms(perf.fcp)], ['Largest paint', ms(perf.lcp)], ['Layout shift', perf.cls.toFixed(3)], ['Long tasks', perf.long],
        ['DOM ready', ms(nav.domContentLoadedEventEnd)], ['Load', ms(nav.loadEventEnd)], ['DOM nodes', document.getElementsByTagName('*').length], ['Requests', nets.length], ['Transferred', bytes(total)], ['JS heap', heap]].forEach(function (g) {
        box.appendChild(h('div', { class: 'gauge' }, h('b', { text: String(g[1]) }), g[0]));
      });
      main.appendChild(box);
    }

    function show(t) {
      tab = t;
      Object.keys(tabBtns).forEach(function (k) { tabBtns[k].classList.toggle('on', k === t); });
      ({ console: viewConsole, network: viewNetwork, elements: viewElements, sources: viewSources, storage: viewStorage, perf: viewPerf })[t]();
      if (t === 'perf') requestAnimationFrame(frame);
    }
    var pending = 0;
    return {
      host: host, show: show,
      refresh: function () {
        if (!open || pending) return;
        pending = setTimeout(function () { pending = 0; if (tab === 'console') paintLogs(); else if (tab === 'network') paintNet(); }, 120);
      },
      pick: startPick
    };
  }

  function openTools(which) {
    if (!ui) ui = build();
    if (!open) { open = true; (document.body || document.documentElement).appendChild(ui.host); }
    ui.show(which || tab);
  }
  function close() { open = false; if (ui) ui.host.remove(); }
  window.addEventListener('orbit-devtools', function (e) { openTools(e && e.detail ? String(e.detail) : tab); });
  window.addEventListener('keydown', function (e) {
    var mod = e.ctrlKey || e.metaKey, k = String(e.key || '').toLowerCase();
    var f12 = e.key === 'F12';
    if (f12 || (mod && e.shiftKey && (k === 'i' || k === 'j' || k === 'c'))) {
      e.preventDefault(); e.stopPropagation();
      if (open && (f12 || k === 'i')) { close(); return; }
      openTools(k === 'j' ? 'console' : k === 'c' ? 'elements' : tab);
      if (k === 'c') ui.pick();
    }
  }, true);
})();
