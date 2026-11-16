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
