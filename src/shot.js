// Takes a picture of the page it runs in. Orbit calls this inside the page being looked at, with
// the picture library (html-to-image, MIT) passed in as `lib`, and the page sends the result back
// to Orbit with the run's secret. It is built from the page's own text and styles, so it is an
// approximation: pictures from other sites that forbid copying, and some web fonts, can be missing.
(function (lib, mode, key) {
  'use strict';
  var post = function (m) { try { window.ipc.postMessage(m); } catch (e) {} };
  var full = mode === 'full';
  var MAX_SIDE = 16000, MAX_PIXELS = 60e6;
  var de = document.documentElement;
  var vw = window.innerWidth, vh = window.innerHeight;
  var sx = window.scrollX, sy = window.scrollY;
  var w = full ? Math.min(MAX_SIDE, Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0, vw)) : vw;
  var h = full ? Math.min(MAX_SIDE, Math.max(de.scrollHeight, document.body ? document.body.scrollHeight : 0, vh)) : vh;
  var ratio = Math.min(window.devicePixelRatio || 1, 2);
  while (w * h * ratio * ratio > MAX_PIXELS && ratio > 0.25) ratio -= 0.25;
  var bg = '#ffffff';
  try {
    var c = getComputedStyle(document.body).backgroundColor;
    var c2 = getComputedStyle(de).backgroundColor;
    var clear = function (x) { return !x || x === 'transparent' || /rgba\(.*,\s*0\)$/.test(x); };
    bg = !clear(c2) ? c2 : (!clear(c) ? c : '#ffffff');
  } catch (e) {}
  var opts = {
    width: w, height: h, pixelRatio: ratio, backgroundColor: bg, cacheBust: false,
    imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
    // A visible-area picture shows the part of the page that is on screen, not the top of it.
    style: full ? {} : { transform: 'translate(' + (-sx) + 'px,' + (-sy) + 'px)', transformOrigin: '0 0' },
    filter: function (n) {
      if (!n || n.nodeType !== 1) return true;
      var id = n.id || '';
      // Orbit's own overlays are not part of the page.
      return id.indexOf('__orbit') !== 0;
    }
  };
  var done = function (png, why) {
    if (!png || png.indexOf('data:image/png;base64,') !== 0 || png.length > 24e6) {
      post('shot:' + key + '\n' + JSON.stringify({ error: why || 'This page could not be captured.' }));
      return;
    }
    post('shot:' + key + '\n' + JSON.stringify({ png: png, w: Math.round(w * ratio), h: Math.round(h * ratio), title: document.title || '', url: location.href, full: full }));
  };
  var run = function (o) { return lib.toPng(de, o); };
  var o1 = Object.assign({}, opts);
  if (!full) { o1.width = w; o1.height = h; }
  run(o1).then(function (png) { done(png); }, function () {
    var o2 = Object.assign({}, opts, { skipFonts: true });
    run(o2).then(function (png) { done(png); }, function (e) { done(null, 'This page could not be captured' + (e && e.message ? ' (' + e.message + ')' : '') + '.'); });
  });
})
