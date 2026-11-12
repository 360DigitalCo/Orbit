// Orbit Writing Assistant (experimental). Checks what you type in text boxes for spelling
// slips and common grammar mistakes, and offers one-click fixes.
//
// It works entirely inside the page, with fixed rules and a short word list. Nothing you type
// leaves your computer. It is much simpler than a cloud grammar service, so it finds fewer
// problems and sometimes flags text that is fine.
(function () {
  'use strict';
  function __od(s) { var m = window.__orbitScheme; if (m === 'light') return ''; if (m === 'dark') return s.replace(/^@media \(prefers-color-scheme:dark\)\{/, '').replace(/\}$/, ''); return s; }
  if (window.top !== window || window.__orbitWrite) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  try { Object.defineProperty(window, '__orbitWrite', { value: true }); } catch (e) { return; }

  var SPELL = {
    teh: 'the', adn: 'and', taht: 'that', thier: 'their', recieve: 'receive', recieved: 'received', wich: 'which',
    becuase: 'because', becasue: 'because', definately: 'definitely', definitly: 'definitely', seperate: 'separate',
    occured: 'occurred', occurence: 'occurrence', untill: 'until', alot: 'a lot', accomodate: 'accommodate',
    acheive: 'achieve', adress: 'address', agressive: 'aggressive', apparant: 'apparent', arguement: 'argument',
    beleive: 'believe', buisness: 'business', calender: 'calendar', collegue: 'colleague', comming: 'coming',
    committment: 'commitment', concious: 'conscious', curiousity: 'curiosity', decieve: 'deceive', dilemna: 'dilemma',
    embarass: 'embarrass', enviroment: 'environment', existance: 'existence', experiance: 'experience',
    foriegn: 'foreign', freind: 'friend', goverment: 'government', grammer: 'grammar', gaurd: 'guard',
    harrass: 'harass', immediatly: 'immediately', independant: 'independent', interupt: 'interrupt',
    knowlege: 'knowledge', liason: 'liaison', libary: 'library', maintainance: 'maintenance', neccessary: 'necessary',
    necesary: 'necessary', noticable: 'noticeable', occassion: 'occasion', persistant: 'persistent', posession: 'possession',
    prefered: 'preferred', probly: 'probably', publically: 'publicly', realy: 'really', reccomend: 'recommend',
    refered: 'referred', relevent: 'relevant', religous: 'religious', remeber: 'remember', resistence: 'resistance',
    responsability: 'responsibility', rythm: 'rhythm', sieze: 'seize', succesful: 'successful', suprise: 'surprise',
    tommorow: 'tomorrow', tomorow: 'tomorrow', truely: 'truly', unforseen: 'unforeseen', wierd: 'weird', whereever: 'wherever',
    writting: 'writing', youre: "you're", dont: "don't", cant: "can't", wont: "won't", didnt: "didn't", doesnt: "doesn't",
    isnt: "isn't", wasnt: "wasn't", havent: "haven't", shouldnt: "shouldn't", couldnt: "couldn't", wouldnt: "wouldn't",
    im: "I'm", ive: "I've", thats: "that's", whats: "what's", theres: "there's", lets: "let's", beggining: 'beginning',
    begining: 'beginning', diffrent: 'different', finaly: 'finally', fourty: 'forty', gonna: 'going to', wanna: 'want to',
    irregardless: 'regardless', supposably: 'supposedly', tounge: 'tongue', vaccum: 'vacuum', wensday: 'Wednesday'
  };
  // Only flagged when the apostrophe-less form is clearly a typo; "its", "lets", "wont" are real words
  // in other uses, so the ambiguous ones are left out of automatic flagging.
  ['lets', 'wont', 'im', 'ive', 'whats', 'thats', 'theres', 'gonna', 'wanna'].forEach(function (k) { delete SPELL[k]; });

  var PHRASES = [
    [/\b(could|should|would|must) of\b/gi, function (m, a) { return a + ' have'; }, 'Use "have", not "of"'],
    [/\byour welcome\b/gi, function () { return "you're welcome"; }, '"You\'re" means "you are"'],
    [/\bshould of\b/gi, function () { return 'should have'; }, 'Use "have", not "of"'],
    [/\ba lot of of\b/gi, function () { return 'a lot of'; }, 'Repeated word'],
    [/\bfor all intensive purposes\b/gi, function () { return 'for all intents and purposes'; }, 'Common mix-up'],
    [/\bI could care less\b/gi, function () { return "I couldn't care less"; }, 'Usually means the opposite'],
    [/\bthe the\b/gi, function () { return 'the'; }, 'Repeated word']
  ];

  function check(text) {
    var out = [], m;
    // repeated words
    var rep = /\b([A-Za-z']+)\s+\1\b/gi;
    while ((m = rep.exec(text))) out.push({ start: m.index, end: m.index + m[0].length, msg: 'Repeated word', fix: m[1], kind: 'grammar' });
    // spelling
    var w = /[A-Za-z']+/g;
    while ((m = w.exec(text))) {
      var low = m[0].toLowerCase(), fix = SPELL[low];
      if (fix) {
        var cap = m[0].charAt(0) === m[0].charAt(0).toUpperCase() && m[0].length > 1;
        out.push({ start: m.index, end: m.index + m[0].length, msg: 'Possible spelling mistake', fix: cap ? fix.charAt(0).toUpperCase() + fix.slice(1) : fix, kind: 'spelling' });
      }
    }
    // a / an
    var an = /\b(a|an)\s+([A-Za-z]+)/gi;
    while ((m = an.exec(text))) {
      var next = m[2].toLowerCase(), vowel = /^[aeiou]/.test(next);
      if (/^(hour|honest|honor|heir)/.test(next)) vowel = true;
      if (/^(uni|use|usu|eu|one|once|ubiq)/.test(next)) vowel = false;
      var want = vowel ? 'an' : 'a', have = m[1].toLowerCase();
      if (have !== want && next.length > 1) {
        var fixed = (m[1].charAt(0) === 'A' ? want.charAt(0).toUpperCase() + want.slice(1) : want) + ' ' + m[2];
        out.push({ start: m.index, end: m.index + m[0].length, msg: 'Use "' + want + '" before "' + m[2] + '"', fix: fixed, kind: 'grammar' });
      }
    }
    // phrases
    PHRASES.forEach(function (p) {
      var re = new RegExp(p[0].source, p[0].flags);
      while ((m = re.exec(text))) out.push({ start: m.index, end: m.index + m[0].length, msg: p[2], fix: p[1].apply(null, m), kind: 'grammar' });
    });
    // lone "i"
    var i = /(^|[\s(])i(?=[\s'.,!?)]|$)/g;
    while ((m = i.exec(text))) out.push({ start: m.index + m[1].length, end: m.index + m[1].length + 1, msg: 'Capitalise "I"', fix: 'I', kind: 'grammar' });
    // double spaces and space before punctuation
    var sp = /[^\S\n]{2,}/g;
    while ((m = sp.exec(text))) if (m.index > 0 && text.charAt(m.index - 1) !== '\n') out.push({ start: m.index, end: m.index + m[0].length, msg: 'Extra spaces', fix: ' ', kind: 'style' });
    var bp = /\s+([,.!?;:])/g;
    while ((m = bp.exec(text))) out.push({ start: m.index, end: m.index + m[0].length, msg: 'Remove the space before "' + m[1] + '"', fix: m[1], kind: 'style' });
    // sentence start
    var st = /(^|[.!?]\s+)([a-z])([a-z]+\s+[A-Za-z]+)/g;
    while ((m = st.exec(text))) {
      var pos = m.index + m[1].length;
      out.push({ start: pos, end: pos + 1, msg: 'Start the sentence with a capital letter', fix: m[2].toUpperCase(), kind: 'grammar' });
    }
    // remove overlaps (keep the first)
    out.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    var res = [], lastEnd = -1;
    out.forEach(function (o) { if (o.start >= lastEnd) { res.push(o); lastEnd = o.end; } });
    return res;
  }

  // ---- the badge and panel --------------------------------------------------------------------
  var host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483640;display:none';
  var root = host.attachShadow({ mode: 'closed' });
  var style = document.createElement('style');
  style.textContent = '*{box-sizing:border-box}.badge{width:26px;height:26px;border-radius:50%;border:0;background:#1a62e6;color:#fff;font:700 12px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(16,32,70,.35);transition:transform .12s}.badge:hover{transform:scale(1.1)}.badge.ok{background:#1b7f3a}' +
    '.panel{position:absolute;right:0;bottom:32px;width:300px;max-height:320px;overflow:auto;background:#fff;color:#1b2433;border:1px solid #cdd7e8;border-radius:12px;box-shadow:0 10px 32px rgba(16,32,70,.28);font:13px/1.4 system-ui,sans-serif;padding:8px}' +
    '.item{padding:8px;border-radius:8px}.item:hover{background:#eef2fa}.item b{display:block}.item small{color:#55607a}.item button{margin-top:6px;border:0;border-radius:14px;padding:4px 12px;background:#1a62e6;color:#fff;font:inherit;cursor:pointer}' +
    '.hd{padding:4px 8px 8px;font-weight:600}.hd span{float:right;color:#55607a;font-weight:400}.empty{padding:12px;color:#55607a}' +
    __od('@media (prefers-color-scheme:dark){.panel{background:#1f2735;color:#e8edf7;border-color:#2c3649}.item:hover{background:#273248}.item small,.hd span,.empty{color:#aab4c8}}');
  var badge = document.createElement('button');
  badge.className = 'badge'; badge.type = 'button'; badge.textContent = '✓';
  badge.title = 'Orbit Writing Assistant (experimental)';
  var panel = document.createElement('div');
  panel.className = 'panel'; panel.style.display = 'none';
  root.appendChild(style); root.appendChild(badge); root.appendChild(panel);

  var target = null, issues = [], timer = 0;
  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') return /^(text|search|)$/.test(el.type) && el.type !== 'password';
    return el.isContentEditable;
  }
  function textOf(el) { return el.value !== undefined ? el.value : el.innerText || ''; }
  function place() {
    if (!target) { host.style.display = 'none'; return; }
    var r = target.getBoundingClientRect();
    if (r.width < 90 || r.height < 20 || r.bottom < 0 || r.top > window.innerHeight) { host.style.display = 'none'; return; }
    host.style.display = 'block';
    host.style.left = Math.max(4, Math.min(window.innerWidth - 34, r.right - 32)) + 'px';
    host.style.top = Math.max(4, Math.min(window.innerHeight - 34, r.bottom - 32)) + 'px';
  }
  function update() {
    if (!target) return;
    var t = textOf(target);
    issues = t.length > 20000 ? [] : check(t);
    badge.textContent = issues.length ? String(Math.min(issues.length, 99)) : '✓';
    badge.className = 'badge' + (issues.length ? '' : ' ok');
    if (panel.style.display !== 'none') paint();
    place();
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(update, 400); }

  function apply(it) {
    var el = target;
    if (!el) return;
    if (el.value !== undefined) {
      el.focus();
      el.setRangeText(it.fix, it.start, it.end, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      // contenteditable: find the text nodes that hold the characters
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), pos = 0, n, sn, so, en, eo;
      while ((n = walker.nextNode())) {
        var len = n.nodeValue.length;
        if (!sn && it.start < pos + len) { sn = n; so = it.start - pos; }
        if (sn && it.end <= pos + len) { en = n; eo = it.end - pos; break; }
        pos += len;
      }
      if (!sn || !en) return;
      var range = document.createRange(); range.setStart(sn, so); range.setEnd(en, eo);
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      document.execCommand('insertText', false, it.fix);
    }
    update();
  }
  function paint() {
    panel.textContent = '';
    var hd = document.createElement('div');
    hd.className = 'hd'; hd.textContent = issues.length ? issues.length + ' suggestion' + (issues.length === 1 ? '' : 's') : 'No problems found';
    var sm = document.createElement('span'); sm.textContent = 'experimental'; hd.appendChild(sm);
    panel.appendChild(hd);
    if (!issues.length) { var e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Checks spelling slips, repeated words, a/an, capital letters and spacing, on this computer only.'; panel.appendChild(e); }
    issues.slice(0, 30).forEach(function (it) {
      var d = document.createElement('div'); d.className = 'item';
      var b = document.createElement('b'); b.textContent = it.msg;
      var s = document.createElement('small'); s.textContent = '“' + textOf(target).slice(it.start, it.end).trim() + '” → “' + it.fix.trim() + '”';
      var bt = document.createElement('button'); bt.type = 'button'; bt.textContent = 'Fix';
      bt.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      bt.addEventListener('click', function () { apply(it); });
      d.appendChild(b); d.appendChild(s); d.appendChild(document.createElement('br')); d.appendChild(bt);
      panel.appendChild(d);
    });
  }
  badge.addEventListener('mousedown', function (e) { e.preventDefault(); });
  badge.addEventListener('click', function () {
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    if (panel.style.display === 'block') { update(); paint(); }
  });

  document.addEventListener('focusin', function (e) {
    var el = e.target;
    if (el === host) return;
    if (isEditable(el)) { target = el; (document.body || document.documentElement).appendChild(host); update(); }
  }, true);
  document.addEventListener('focusout', function () {
    setTimeout(function () {
      if (document.activeElement && isEditable(document.activeElement)) return;
      target = null; panel.style.display = 'none'; place();
    }, 150);
  }, true);
  document.addEventListener('input', function (e) { if (e.target === target) schedule(); }, true);
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
})();
