(function () {
  'use strict';
  // Orbit's own dropdown list, colour picker, date and time pickers. They replace the ones the
  // web engine draws, so every popup in Orbit looks the same and none of them is an operating
  // system or engine window. Each lives in a closed shadow root.
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
  var open = null;

  function dark() {
    var m = window.__orbitScheme;
    return m === 'dark' || (m !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fire(input) {
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function close() {
    if (!open) return;
    window.removeEventListener('mousedown', open.out, true);
    window.removeEventListener('keydown', open.key, true);
    window.removeEventListener('resize', close, true);
    window.removeEventListener('scroll', open.scroll, true);
    open.host.remove();
    open = null;
  }
  function popup(anchor, build, width) {
    close();
    var d = dark();
    var host = el('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0';
    var root = host.attachShadow({ mode: 'closed' });
    var st = el('style');
    st.textContent =
      '*{box-sizing:border-box}.p{position:fixed;font:13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;border-radius:12px;padding:6px;' +
      'background:' + (d ? '#1f2735' : '#fff') + ';color:' + (d ? '#e8edf7' : '#1b2433') + ';border:1px solid ' + (d ? '#2c3649' : '#d3dcec') + ';' +
      'box-shadow:0 10px 30px rgba(0,0,0,.3);animation:in .12s ease-out}' +
      '@keyframes in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}' +
      '.o{padding:7px 10px;border-radius:8px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.o:hover,.o.h{background:' + (d ? '#2b3a55' : '#e6eefc') + '}.o.s{color:' + (d ? '#6fa3ff' : '#1a62e6') + ';font-weight:600}.o.x{opacity:.45;cursor:default}' +
      '.g{padding:6px 10px 2px;font-size:11px;opacity:.6;text-transform:uppercase;letter-spacing:.05em}' +
      '.l{max-height:320px;overflow:auto}' +
      '.grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}.c{height:30px;display:flex;align-items:center;justify-content:center;border-radius:8px;cursor:pointer}' +
      '.c:hover{background:' + (d ? '#2b3a55' : '#e6eefc') + '}.c.t{outline:1px solid ' + (d ? '#6fa3ff' : '#1a62e6') + '}.c.s{background:' + (d ? '#6fa3ff' : '#1a62e6') + ';color:#fff}.c.x{opacity:.3;cursor:default}' +
      '.hd{display:flex;align-items:center;justify-content:space-between;padding:4px 4px 8px;font-weight:600}.hd button,.bt{border:0;border-radius:8px;padding:5px 10px;cursor:pointer;background:' + (d ? '#2b3a55' : '#e6eefc') + ';color:inherit;font:inherit}' +
      '.sw{display:grid;grid-template-columns:repeat(8,1fr);gap:6px;padding:4px}.sw i{width:24px;height:24px;border-radius:50%;cursor:pointer;border:2px solid transparent}.sw i:hover{border-color:' + (d ? '#fff' : '#1b2433') + '}' +
      '.row{display:flex;gap:8px;align-items:center;padding:6px 4px 2px}input,select{font:inherit;color:inherit;background:' + (d ? '#141a26' : '#f4f7fd') + ';border:1px solid ' + (d ? '#2c3649' : '#d3dcec') + ';border-radius:8px;padding:5px 8px;width:100%}';
    root.appendChild(st);
    var box = el('div', 'p');
    box.style.width = (width || Math.max(anchor.getBoundingClientRect().width, 160)) + 'px';
    root.appendChild(box);
    build(box, root);
    (document.documentElement || document.body).appendChild(host);
    var r = anchor.getBoundingClientRect(), bh = box.offsetHeight, bw = box.offsetWidth;
    var y = r.bottom + 4;
    if (y + bh > innerHeight - 6) y = Math.max(6, r.top - bh - 4);
    box.style.top = y + 'px';
    box.style.left = Math.max(6, Math.min(r.left, innerWidth - bw - 6)) + 'px';
    open = {
      host: host, root: root, box: box,
      out: function (e) { if (e.composedPath().indexOf(host) < 0) close(); },
      key: function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } },
      scroll: function (e) { if (e.composedPath().indexOf(host) < 0) close(); }
    };
    window.addEventListener('mousedown', open.out, true);
    window.addEventListener('keydown', open.key, true);
    window.addEventListener('resize', close, true);
    window.addEventListener('scroll', open.scroll, true);
    return box;
  }

  // ---- <select> ---------------------------------------------------------------------------
  function openSelect(sel) {
    var items = [];
    Array.prototype.forEach.call(sel.children, function (c) {
      if (c.tagName === 'OPTGROUP') {
        items.push({ g: c.label });
        Array.prototype.forEach.call(c.children, function (o) { items.push({ o: o, off: c.disabled || o.disabled }); });
      } else if (c.tagName === 'OPTION') items.push({ o: c, off: c.disabled });
    });
    var cur = 0;
    popup(sel, function (box) {
      var list = el('div', 'l'); box.appendChild(list);
      var rows = [];
      items.forEach(function (it, i) {
        if (it.g != null) { list.appendChild(el('div', 'g', it.g)); return; }
        var row = el('div', 'o' + (it.o.selected ? ' s' : '') + (it.off ? ' x' : ''), it.o.text);
        rows.push({ row: row, it: it });
        if (it.o.selected) cur = rows.length - 1;
        row.addEventListener('mousedown', function (e) { e.preventDefault(); });
        row.addEventListener('click', function () { if (it.off) return; pick(it.o); });
        list.appendChild(row);
      });
      function pick(o) {
        var changed = sel.selectedIndex !== o.index;
        sel.selectedIndex = o.index;
        close();
        if (changed) fire(sel);
        sel.focus();
      }
      function mark() { rows.forEach(function (r, i) { r.row.classList.toggle('h', i === cur); }); if (rows[cur]) rows[cur].row.scrollIntoView({ block: 'nearest' }); }
      mark();
      var onKey = function (e) {
        if (!open) { window.removeEventListener('keydown', onKey, true); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); do { cur = Math.min(rows.length - 1, cur + 1); } while (rows[cur].it.off && cur < rows.length - 1); mark(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); do { cur = Math.max(0, cur - 1); } while (rows[cur].it.off && cur > 0); mark(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (rows[cur] && !rows[cur].it.off) pick(rows[cur].it.o); }
      };
      window.addEventListener('keydown', onKey, true);
    });
  }

  // ---- colour -----------------------------------------------------------------------------
  var SW = ['#000000', '#5f6368', '#9aa0a6', '#ffffff', '#d93025', '#e8590c', '#f9ab00', '#fbbc04',
    '#188038', '#0e9aa7', '#1a62e6', '#7a4cd8', '#d6336c', '#a52714', '#b06000', '#ea8600',
    '#0b8043', '#007b83', '#174ea6', '#5e35b1', '#ad1457', '#f28b82', '#fdd663', '#81c995'];
  function openColor(inp) {
    popup(inp, function (box) {
      var grid = el('div', 'sw');
      SW.forEach(function (c) {
        var i = el('i'); i.style.background = c; if (c === '#ffffff') i.style.borderColor = '#ccd3e0';
        i.addEventListener('click', function () { inp.value = c; fire(inp); close(); });
        grid.appendChild(i);
      });
      box.appendChild(grid);
      var row = el('div', 'row'); var hex = el('input'); hex.value = inp.value; hex.maxLength = 7;
      var ok = el('button', 'bt', 'Set');
      ok.addEventListener('click', function () { if (/^#[0-9a-fA-F]{6}$/.test(hex.value)) { inp.value = hex.value.toLowerCase(); fire(inp); close(); } });
      row.appendChild(hex); row.appendChild(ok); box.appendChild(row);
    }, 252);
  }

  // ---- date and time ----------------------------------------------------------------------
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function parseDate(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function openDate(inp, withTime) {
    var cur = parseDate(inp.value) || new Date();
    var view = new Date(cur.getFullYear(), cur.getMonth(), 1);
    var tm = /T(\d{2}):(\d{2})/.exec(inp.value || '');
    var hh = tm ? +tm[1] : 12, mm = tm ? +tm[2] : 0;
    var min = parseDate(inp.min), max = parseDate(inp.max);
    popup(inp, function (box) {
      function draw() {
        box.textContent = '';
        var hd = el('div', 'hd');
        var prev = el('button', '', '‹'), next = el('button', '', '›');
        prev.addEventListener('click', function () { view.setMonth(view.getMonth() - 1); draw(); });
        next.addEventListener('click', function () { view.setMonth(view.getMonth() + 1); draw(); });
        hd.appendChild(prev); hd.appendChild(el('span', '', MONTHS[view.getMonth()] + ' ' + view.getFullYear())); hd.appendChild(next);
        box.appendChild(hd);
        var g = el('div', 'grid');
        ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(function (d) { var h = el('div', 'c x', d); g.appendChild(h); });
        var start = new Date(view.getFullYear(), view.getMonth(), 1 - view.getDay());
        var today = new Date();
        for (var i = 0; i < 42; i++) {
          (function (day) {
            var inMonth = day.getMonth() === view.getMonth();
            var off = (min && day < min) || (max && day > max);
            var c = el('div', 'c' + (!inMonth ? ' x' : '') + (off ? ' x' : '') +
              (day.toDateString() === today.toDateString() ? ' t' : '') + (day.toDateString() === cur.toDateString() && inp.value ? ' s' : ''), String(day.getDate()));
            if (!off) c.addEventListener('click', function () {
              cur = day;
              var ds = day.getFullYear() + '-' + p2(day.getMonth() + 1) + '-' + p2(day.getDate());
              inp.value = withTime ? ds + 'T' + p2(hh) + ':' + p2(mm) : ds;
              fire(inp);
              if (!withTime) close(); else draw();
            });
            g.appendChild(c);
          })(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
        }
        box.appendChild(g);
        if (withTime) box.appendChild(timeRow());
        var row = el('div', 'row');
        var t = el('button', 'bt', 'Today'); t.addEventListener('click', function () { var n = new Date(); inp.value = n.getFullYear() + '-' + p2(n.getMonth() + 1) + '-' + p2(n.getDate()) + (withTime ? 'T' + p2(hh) + ':' + p2(mm) : ''); fire(inp); close(); });
        var c = el('button', 'bt', 'Clear'); c.addEventListener('click', function () { inp.value = ''; fire(inp); close(); });
        row.appendChild(t); row.appendChild(c); box.appendChild(row);
      }
      function timeRow() {
        var r = el('div', 'row');
        var h = el('input'); h.type = 'number'; h.min = 0; h.max = 23; h.value = hh;
        var m = el('input'); m.type = 'number'; m.min = 0; m.max = 59; m.value = mm;
        var apply = function () {
          hh = Math.max(0, Math.min(23, +h.value || 0)); mm = Math.max(0, Math.min(59, +m.value || 0));
          var d = parseDate(inp.value) || cur;
          inp.value = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(hh) + ':' + p2(mm); fire(inp);
        };
        h.addEventListener('change', apply); m.addEventListener('change', apply);
        r.appendChild(h); r.appendChild(el('span', '', ':')); r.appendChild(m);
        return r;
      }
      draw();
    }, 264);
  }
  function openTime(inp) {
    var m0 = /^(\d{2}):(\d{2})/.exec(inp.value || '');
    popup(inp, function (box) {
      var row = el('div', 'row');
      var h = el('input'); h.type = 'number'; h.min = 0; h.max = 23; h.value = m0 ? +m0[1] : 12;
      var m = el('input'); m.type = 'number'; m.min = 0; m.max = 59; m.value = m0 ? +m0[2] : 0;
      row.appendChild(h); row.appendChild(el('span', '', ':')); row.appendChild(m);
      box.appendChild(row);
      var r2 = el('div', 'row');
      var ok = el('button', 'bt', 'Set'); ok.addEventListener('click', function () { inp.value = p2(Math.max(0, Math.min(23, +h.value || 0))) + ':' + p2(Math.max(0, Math.min(59, +m.value || 0))); fire(inp); close(); });
      var cl = el('button', 'bt', 'Clear'); cl.addEventListener('click', function () { inp.value = ''; fire(inp); close(); });
      r2.appendChild(ok); r2.appendChild(cl); box.appendChild(r2);
    }, 200);
  }

  // ---- month and week ---------------------------------------------------------------------
  function openMonth(inp) {
    var m0 = /^(\d{4})-(\d{2})$/.exec(inp.value || ''), now = new Date();
    var year = m0 ? +m0[1] : now.getFullYear(), cur = m0 ? +m0[2] : 0;
    var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    popup(inp, function (box) {
      var hd = el('div', 'hd'), prev = el('button', '', '\u2039'), next = el('button', '', '\u203a'), yr = el('span', '', String(year));
      hd.appendChild(prev); hd.appendChild(yr); hd.appendChild(next); box.appendChild(hd);
      var g = el('div', 'grid'); g.style.gridTemplateColumns = 'repeat(4,1fr)'; box.appendChild(g);
      function paint() {
        yr.textContent = String(year); g.textContent = '';
        names.forEach(function (n, i) {
          var c = el('div', 'c' + (cur === i + 1 && m0 && +m0[1] === year ? ' s' : ''), n);
          c.addEventListener('click', function () { inp.value = String(year).padStart(4, '0') + '-' + p2(i + 1); fire(inp); close(); });
          g.appendChild(c);
        });
      }
      prev.addEventListener('click', function () { year--; paint(); });
      next.addEventListener('click', function () { year++; paint(); });
      paint();
    }, 240);
  }
  function openWeek(inp) {
    var m0 = /^(\d{4})-W(\d{2})$/.exec(inp.value || '');
    popup(inp, function (box) {
      var row = el('div', 'row');
      var y = el('input'); y.type = 'number'; y.min = 1; y.max = 9999; y.value = m0 ? +m0[1] : new Date().getFullYear();
      var w = el('input'); w.type = 'number'; w.min = 1; w.max = 53; w.value = m0 ? +m0[2] : 1;
      row.appendChild(y); row.appendChild(el('span', '', 'week')); row.appendChild(w); box.appendChild(row);
      var r2 = el('div', 'row');
      var ok = el('button', 'bt', 'Set'); ok.addEventListener('click', function () { inp.value = String(Math.max(1, +y.value || 1)).padStart(4, '0') + '-W' + p2(Math.max(1, Math.min(53, +w.value || 1))); fire(inp); close(); });
      var cl = el('button', 'bt', 'Clear'); cl.addEventListener('click', function () { inp.value = ''; fire(inp); close(); });
      r2.appendChild(ok); r2.appendChild(cl); box.appendChild(r2);
    }, 240);
  }

  // ---- <datalist> suggestions -------------------------------------------------------------
  // The engine draws its own suggestion list for these. The list attribute is taken off while
  // the field has focus so only Orbit's list shows.
  var DL = /^(text|search|url|tel|email|number)$/;
  function dlOptions(inp, id) {
    var dl = id && document.getElementById(id), out = [];
    if (!dl) return out;
    Array.prototype.forEach.call(dl.options || [], function (o) { if (!o.disabled) out.push({ v: o.value, l: o.label || (o.textContent || '').trim() }); });
    return out;
  }
  function showDatalist(inp) {
    var id = inp.__orbitList;
    var q = (inp.value || '').toLowerCase();
    var items = dlOptions(inp, id).filter(function (o) { return !q || o.v.toLowerCase().indexOf(q) >= 0 || (o.l && o.l.toLowerCase().indexOf(q) >= 0); }).slice(0, 12);
    if (!items.length) { if (open && open.dl === inp) close(); return; }
    popup(inp, function (box) {
      var l = el('div', 'l');
      items.forEach(function (o) {
        var r = el('div', 'o', o.v + (o.l && o.l !== o.v ? ' \u2014 ' + o.l : ''));
        r.addEventListener('mousedown', function (e) { e.preventDefault(); inp.value = o.v; fire(inp); close(); });
        l.appendChild(r);
      });
      box.appendChild(l);
    });
    if (open) open.dl = inp;
  }
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (t && t.tagName === 'INPUT' && DL.test(t.type) && t.hasAttribute && t.hasAttribute('list')) {
      t.__orbitList = t.getAttribute('list'); t.removeAttribute('list');
    }
  }, true);
  document.addEventListener('focusout', function (e) {
    var t = e.target;
    if (t && t.__orbitList) { t.setAttribute('list', t.__orbitList); t.__orbitList = null; if (open && open.dl === t) close(); }
  }, true);
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.__orbitList && e.isTrusted) showDatalist(t);
  }, true);

  function handle(t) {
    if (!t || t.disabled || t.readOnly) return false;
    if (t.tagName === 'SELECT' && !t.multiple && (!t.size || t.size <= 1)) { openSelect(t); return true; }
    if (t.tagName === 'INPUT') {
      if (t.type === 'color') { openColor(t); return true; }
      if (t.type === 'date') { openDate(t, false); return true; }
      if (t.type === 'datetime-local') { openDate(t, true); return true; }
      if (t.type === 'time') { openTime(t); return true; }
      if (t.type === 'month') { openMonth(t); return true; }
      if (t.type === 'week') { openWeek(t); return true; }
    }
    return false;
  }
  window.addEventListener('mousedown', function (e) {
    var t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (e.button !== 0 || !t) return;
    if (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && /^(color|date|datetime-local|time|month|week)$/.test(t.type))) {
      if (handle(t)) { e.preventDefault(); e.stopPropagation(); }
    }
  }, true);
  window.addEventListener('keydown', function (e) {
    if (open) return;
    var t = e.target;
    if (!t || !t.tagName) return;
    if ((e.key === ' ' || (e.key === 'ArrowDown' && e.altKey)) && t.tagName === 'SELECT') { if (handle(t)) { e.preventDefault(); e.stopPropagation(); } }
  }, true);
  try {
    var sp = HTMLInputElement.prototype.showPicker;
    HTMLInputElement.prototype.showPicker = function () {
      if (/^(color|date|datetime-local|time|month|week)$/.test(this.type)) { handle(this); return; }
      return sp ? sp.apply(this, arguments) : undefined;
    };
  } catch (e) {}
})();
