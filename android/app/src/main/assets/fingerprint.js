// Orbit for Android: fingerprint protection. Same script as desktop, except touch points are left
// alone (sites need them to show the phone layout). Injected before the page's own scripts run.
//
// Sites can recognise a browser without cookies by reading small differences in how it draws,
// plays audio and describes itself. This script makes those readings vary slightly (the same
// way for one site during one session, differently for other sites and other sessions) and
// reports common values for the rest. It reduces tracking; it cannot make you anonymous.
(function () {
  'use strict';
  if (window.__orbitFp) return;
  // Pages served from this computer (the built-in games) read their own pixels back; leave them alone.
  if (location.hostname === '127.0.0.1' || location.hostname === 'localhost' || location.hostname === 'orbit-games.local') return;
  try { Object.defineProperty(window, '__orbitFp', { value: true }); } catch (e) { return; }

  var SEED = __SEED__;

  // A small seeded generator: the same site and session always get the same noise.
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  var state = hash(SEED + '|' + (location.hostname || 'local')) || 1;
  function rnd() {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  }
  function def(obj, name, getter) {
    try { Object.defineProperty(obj, name, { configurable: true, enumerable: true, get: getter }); } catch (e) {}
  }

  // ---- canvas --------------------------------------------------------------------------
  function noisy(ctx, w, h) {
    try {
      var d = ctx.getImageData(0, 0, w, h);
      var px = d.data, n = Math.max(1, Math.floor(px.length / 4 / 600));
      for (var i = 0; i < n; i++) {
        var k = Math.floor(rnd() * (px.length / 4)) * 4;
        px[k] = px[k] ^ 1; px[k + 1] = px[k + 1] ^ 1; px[k + 2] = px[k + 2] ^ 1;
      }
      return d;
    } catch (e) { return null; }
  }
  var C2D = window.CanvasRenderingContext2D, origGet = C2D && C2D.prototype.getImageData;
  if (origGet) {
    C2D.prototype.getImageData = function () {
      var d = origGet.apply(this, arguments);
      try {
        var px = d.data, n = Math.max(1, Math.floor(px.length / 4 / 600));
        for (var i = 0; i < n; i++) {
          var k = Math.floor(rnd() * (px.length / 4)) * 4;
          px[k] = px[k] ^ 1; px[k + 1] = px[k + 1] ^ 1; px[k + 2] = px[k + 2] ^ 1;
        }
      } catch (e) {}
      return d;
    };
  }
  function withNoisyCopy(canvas, fn) {
    try {
      if (!canvas.width || !canvas.height) return fn(canvas);
      var c = document.createElement('canvas');
      c.width = canvas.width; c.height = canvas.height;
      var x = c.getContext('2d');
      x.drawImage(canvas, 0, 0);
      var d = noisy(x, c.width, c.height);
      if (d) x.putImageData(d, 0, 0);
      return fn(c);
    } catch (e) { return fn(canvas); }
  }
  var HC = window.HTMLCanvasElement;
  if (HC) {
    var oURL = HC.prototype.toDataURL, oBlob = HC.prototype.toBlob;
    HC.prototype.toDataURL = function () {
      var a = arguments, self = this;
      return withNoisyCopy(this, function (c) { return oURL.apply(c === self ? self : c, a); });
    };
    HC.prototype.toBlob = function () {
      var a = arguments, self = this;
      return withNoisyCopy(this, function (c) { return oBlob.apply(c === self ? self : c, a); });
    };
  }

  // ---- WebGL: report a generic graphics card -----------------------------------------------
  [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(function (G) {
    if (!G) return;
    var orig = G.prototype.getParameter;
    G.prototype.getParameter = function (p) {
      if (p === 37445) return 'Orbit';            // UNMASKED_VENDOR_WEBGL
      if (p === 37446) return 'Orbit Graphics';   // UNMASKED_RENDERER_WEBGL
      return orig.apply(this, arguments);
    };
  });

  // ---- audio -------------------------------------------------------------------------------
  if (window.AudioBuffer) {
    var oChan = AudioBuffer.prototype.getChannelData;
    var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
    AudioBuffer.prototype.getChannelData = function () {
      var a = oChan.apply(this, arguments);
      try {
        if (!seen || !seen.has(a)) {
          if (seen) seen.add(a);
          for (var i = 0; i < a.length; i += 100) a[i] += (rnd() - 0.5) * 1e-7;
        }
      } catch (e) {}
      return a;
    };
  }
  if (window.AnalyserNode) {
    var oF = AnalyserNode.prototype.getFloatFrequencyData;
    AnalyserNode.prototype.getFloatFrequencyData = function (arr) {
      oF.apply(this, arguments);
      try { for (var i = 0; i < arr.length; i += 7) arr[i] += (rnd() - 0.5) * 0.1; } catch (e) {}
    };
  }

  // ---- what the browser says about itself --------------------------------------------------
  var nav = Navigator.prototype;
  def(nav, 'hardwareConcurrency', function () { return 4; });
  def(nav, 'deviceMemory', function () { return 8; });
  def(nav, 'languages', function () { return Object.freeze(['en-US', 'en']); });
  def(nav, 'language', function () { return 'en-US'; });
  def(nav, 'plugins', function () { return []; });
  def(nav, 'mimeTypes', function () { return []; });
  try { if (navigator.getBattery) navigator.getBattery = function () { return Promise.reject(new DOMException('Not allowed', 'NotAllowedError')); }; } catch (e) {}
  try { if ('connection' in navigator) def(nav, 'connection', function () { return undefined; }); } catch (e) {}
  // The window and screen sizes are rounded so they stop being a precise identifier.
  var S = window.Screen && Screen.prototype;
  if (S) {
    ['width', 'availWidth'].forEach(function (k) { var o = Object.getOwnPropertyDescriptor(S, k); if (o && o.get) def(S, k, function () { return Math.round(o.get.call(this) / 100) * 100; }); });
    ['height', 'availHeight'].forEach(function (k) { var o = Object.getOwnPropertyDescriptor(S, k); if (o && o.get) def(S, k, function () { return Math.round(o.get.call(this) / 100) * 100; }); });
  }
  // Timer precision: coarse clocks cannot be used for timing attacks that reveal hardware.
  if (window.performance && performance.now) {
    var oNow = performance.now.bind(performance);
    performance.now = function () { return Math.round(oNow() * 10) / 10; };
  }
})();
