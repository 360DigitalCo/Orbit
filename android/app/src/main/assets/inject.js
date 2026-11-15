(function () {
  if (window.top !== window || window.__orbitInject) return;
  window.__orbitInject = true;
  var TOKEN = '\u0001orbit:%TOKEN%';
  function ask(c, data) {
    try { var o = data || {}; o.c = c; var r = window.prompt(TOKEN, JSON.stringify(o)); return r && r !== 'null' ? JSON.parse(r) : null; } catch (e) { return null; }
  }
  var offered = { save: false, addr: false, card: false };
  function vis(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  function setVal(e, v) {
    var d = Object.getOwnPropertyDescriptor(e.constructor.prototype, 'value');
    if (d && d.set) d.set.call(e, v); else e.value = v;
    e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function pwFields() { return Array.prototype.filter.call(document.querySelectorAll('input[type=password]'), vis); }
  function userFor(p) {
    var f = p.form || document, c = f.querySelectorAll('input[type=text],input[type=email],input[type=tel],input:not([type])'), u = null;
    for (var i = 0; i < c.length; i++) { if (!vis(c[i])) continue; if (c[i].compareDocumentPosition(p) & 4) u = c[i]; }
    return u;
  }
  // ---- saved logins
  function tryFill() {
    if (offered.save) return; var pw = pwFields(); if (!pw.length) return;
    offered.save = true; var r = ask('find'); if (!r) return;
    var u = userFor(pw[0]); if (u && r.u) setVal(u, r.u); setVal(pw[0], r.p);
  }
  function watchSubmit() {
    document.addEventListener('submit', function (e) {
      var f = e.target, p = f && f.querySelector && f.querySelector('input[type=password]');
      if (p && p.value) { var u = userFor(p); ask('save', { u: u ? u.value : '', p: p.value }); }
    }, true);
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button,input[type=submit]'); if (!b) return;
      var p = pwFields()[0]; if (p && p.value) { var u = userFor(p); ask('save', { u: u ? u.value : '', p: p.value }); }
    }, true);
  }
  // ---- addresses and cards
  function ac(e) { return ((e.autocomplete || '') + ' ' + (e.name || '') + ' ' + (e.id || '') + ' ' + (e.placeholder || '')).toLowerCase(); }
  function kind(e) {
    var s = ac(e);
    if (/cc-number|card.?num|cardnumber/.test(s)) return 'number';
    if (/cc-name|name.?on.?card|card.?holder/.test(s)) return 'ccname';
    if (/cc-exp-month|exp.?month/.test(s)) return 'month';
    if (/cc-exp-year|exp.?year/.test(s)) return 'year';
    if (/cc-exp\b|expir|mm.?\/?.?yy/.test(s)) return 'exp';
    if (/postal|zip/.test(s)) return 'zip';
    if (/address-line1|street|address1|addr/.test(s)) return 'street';
    if (/address-line2|address2|apt|suite/.test(s)) return 'street2';
    if (/city|locality/.test(s)) return 'city';
    if (/region|state|province/.test(s)) return 'state';
    if (/country/.test(s)) return 'country';
    if (/tel|phone/.test(s)) return 'phone';
    if (/organization|company/.test(s)) return 'org';
    if (/e.?mail/.test(s) || e.type === 'email') return 'email';
    if (/\bname\b|full.?name|given|family/.test(s)) return 'name';
    return '';
  }
  function fields() { return Array.prototype.filter.call(document.querySelectorAll('input,select'), function (e) { return vis(e) && !/password|hidden|checkbox|radio|submit|button/.test(e.type); }); }
  function fillSet(map, list) {
    list.forEach(function (e) { var k = kind(e); if (k && map[k] != null && map[k] !== '') { if (e.tagName === 'SELECT') { Array.prototype.some.call(e.options, function (o) { if (o.value.toLowerCase() === String(map[k]).toLowerCase() || o.text.toLowerCase() === String(map[k]).toLowerCase()) { e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); return true; } }); } else setVal(e, map[k]); } });
  }
  function onFocus(ev) {
    var t = ev.target; if (!t || t.tagName !== 'INPUT' || t.type === 'password') return;
    var k = kind(t); if (!k) return; var all = fields();
    if (/^(number|ccname|month|year|exp)$/.test(k)) {
      if (offered.card) return; offered.card = true; var c = ask('card'); if (!c) return;
      var mm = String(c.month).padStart(2, '0'), yy = String(c.year);
      fillSet({ number: c.number, ccname: c.name, month: mm, year: yy, exp: mm + '/' + yy.slice(-2) }, all);
    } else {
      if (offered.addr) return; offered.addr = true; var a = ask('addr'); if (!a) return; fillSet(a, all);
    }
  }
  document.addEventListener('focusin', onFocus, true);
  watchSubmit();
  setTimeout(tryFill, 300); setTimeout(tryFill, 1500);
  new MutationObserver(function () { if (!offered.save) tryFill(); }).observe(document.documentElement, { childList: true, subtree: true });
})();
