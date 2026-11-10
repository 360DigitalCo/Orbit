// Orbit glue for TraceGlyph's tech-detect.js. Runs in the top frame of web pages when the
// experimental TraceGlyph switch is on. It runs tech-detect.js a moment after the page loads and
// forwards its two reports to the browser. Page scripts can post the same messages, so treat
// the result as a hint, not as proof.
(function () {
  'use strict';
  if (window.top !== window || !window.ipc) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window || !d || (d.type !== '__FPG_TECH__' && d.type !== '__FPG_GLOBALS__')) return;
    try { window.ipc.postMessage('tg:' + JSON.stringify(d)); } catch (x) {}
  });
  function run() {
    try {
/*__TECH__*/
    } catch (x) {}
  }
  window.addEventListener('load', function () { setTimeout(run, 1500); });
})();
