function (d) {
  // Hover card for a tab, drawn inside the page that is showing, because the page covers the
  // area under the toolbar. Closed shadow DOM so the site cannot read or style it.
  try {
    var old = document.getElementById('__orbit_tip');
    if (old) old.remove();
    if (!d) return;
    var host = document.createElement('div');
    host.id = '__orbit_tip';
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0;pointer-events:none';
    var root = host.attachShadow({ mode: 'closed' });
    var dark = !!d.dark;
    var st = document.createElement('style');
    st.textContent =
      '.c{position:fixed;width:300px;border-radius:12px;overflow:hidden;font:13px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;' +
      'background:' + (dark ? '#1f2735' : '#fff') + ';color:' + (dark ? '#e8edf7' : '#1b2433') + ';' +
      'border:1px solid ' + (dark ? '#2c3649' : '#d3dcec') + ';box-shadow:0 10px 30px rgba(0,0,0,.28);' +
      'animation:in .14s ease-out}' +
      '@keyframes in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}' +
      '.pv{height:112px;background:' + (dark ? '#141a26' : '#eaf0fb') + ' center/cover no-repeat;display:flex;align-items:center;justify-content:center;font-size:40px;font-weight:700;color:' + (dark ? '#6fa3ff' : '#1a62e6') + '}' +
      '.b{padding:10px 12px}.t{font-weight:600;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}' +
      '.h{margin-top:2px;color:' + (dark ? '#aab4c8' : '#55607a') + ';font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.s{margin-top:6px;font-size:11px;color:' + (dark ? '#6fa3ff' : '#1a62e6') + '}' +
      '.ds{margin-top:6px;font-size:12px;color:' + (dark ? '#aab4c8' : '#55607a') + ';overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}';
    var c = document.createElement('div');
    c.className = 'c';
    var w = Math.min(300, Math.max(160, window.innerWidth - 12));
    c.style.width = w + 'px';
    c.style.left = Math.max(6, Math.min(d.x, window.innerWidth - w - 6)) + 'px';
    c.style.top = Math.max(6, d.y) + 'px';
    var pv = document.createElement('div');
    pv.className = 'pv';
    pv.textContent = (d.title || d.host || '?').trim().charAt(0).toUpperCase();
    if (d.icon && /^https?:\/\//.test(d.icon)) {
      var fi = new Image();
      fi.onload = function () { if (!pv.style.backgroundImage) { pv.textContent = ''; var f = document.createElement('img'); f.src = d.icon; f.style.cssText = 'width:48px;height:48px;border-radius:10px'; pv.appendChild(f); } };
      fi.src = d.icon;
    }
    if (d.image && /^https?:\/\//.test(d.image)) {
      var im = new Image();
      im.onload = function () { pv.textContent = ''; pv.style.backgroundImage = 'url("' + d.image.replace(/"/g, '%22') + '")'; };
      im.src = d.image;
    }
    var b = document.createElement('div'); b.className = 'b';
    var t = document.createElement('div'); t.className = 't'; t.textContent = d.title || 'New tab';
    var h = document.createElement('div'); h.className = 'h'; h.textContent = d.host || '';
    b.appendChild(t); b.appendChild(h);
    var ram = document.createElement('div'); ram.className = 's';
    ram.textContent = d.mem > 0 ? 'Page memory about ' + d.mem + ' MB' : (d.status.indexOf('Sleeping') >= 0 ? 'Using no memory' : '');
    if (ram.textContent) b.appendChild(ram);
    if (d.status) { var s = document.createElement('div'); s.className = 's'; s.textContent = d.status; b.appendChild(s); }
    if (d.desc) { var ds = document.createElement('div'); ds.className = 'ds'; ds.textContent = d.desc; b.appendChild(ds); }
    c.appendChild(pv); c.appendChild(b);
    root.appendChild(st); root.appendChild(c);
    (document.documentElement || document.body).appendChild(host);
  } catch (e) {}
}
