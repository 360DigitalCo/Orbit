// Orbit's own glue (AGPL-3.0). Windows builds only.
// The toolbar buttons no longer use the 360 template's hover fill. The ripple from that template is
// applied to every button by src/ripple.js, so nothing needs hooking up here.

// Ripple length by object size (Orbit's own rule, the template's ripple node is untouched): 1.2s up to a
// 48px control, 0.25s more for every further 100px, at most 2.6s. Matches src/ripple.js.
new MutationObserver(function (muts) {
  muts.forEach(function (m) {
    Array.prototype.forEach.call(m.addedNodes, function (n) {
      if (n.nodeType === 1 && n.classList.contains('c-ripple-btn__ripple') && n.parentElement) {
        var r = n.parentElement.getBoundingClientRect(), side = Math.max(r.width, r.height);
        n.style.animationDuration = Math.min(2.6, 1.2 + Math.max(0, side - 48) / 100 * 0.25).toFixed(2) + 's';
      }
    });
  });
}).observe(document.documentElement, { childList: true, subtree: true });
