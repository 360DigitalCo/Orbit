/* Button ripple for every button in Orbit's own interface and pages.
   The ripple itself is the one from the 360 button template
   (https://github.com/360DigitalCo/360, .templates/buttonTemplate.html, commit ef186e8,
   (c) 2026 360Digital, Co., AGPL-3.0): a circle sized to twice the button's longer side starts
   where the pointer goes down (or where it enters with the button held), grows to 2.3 times and
   fades on the same easing, over 1.2 seconds for small controls and longer for larger ones. Only that effect is used here, not the template's
   hover fill or colours. Orbit adds the one listener that applies it to all buttons, and a clipping
   layer so the button's own styling is left alone. It also lets a switch knob glide when a page
   redraws it in its new position. */
(function () {
  var SEL = 'button,.btn,.c-btn,.opt,.tile,.row,.c-list__row,.tab,.nb,.sw,.c-switch,[role="switch"],.it,.c-dropdown__item,[role="button"],[role="menuitem"]';
  var st = document.createElement('style');
  st.textContent = '.c-ripple-btn__ripple{position:absolute;border-radius:50%;transform:translate(-50%,-50%) scale(0);animation:rippleBurst 1.2s cubic-bezier(0.1,0.8,0.3,1) forwards;pointer-events:none;z-index:2}' +
    '@keyframes rippleBurst{to{transform:translate(-50%,-50%) scale(2.3);opacity:0}}' +
    '.orbit-ripple-layer{position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;border-radius:inherit;pointer-events:none;z-index:1}';
  (document.head || document.documentElement).appendChild(st);

  function ripple(t, e) {
    if (document.documentElement.dataset.motion === 'off') return;
    var rect = t.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    if (getComputedStyle(t).position === 'static') t.style.position = 'relative';
    var layer = t.querySelector(':scope > .orbit-ripple-layer');
    if (!layer) { layer = document.createElement('span'); layer.className = 'orbit-ripple-layer'; layer.setAttribute('aria-hidden', 'true'); t.appendChild(layer); }
    var node = document.createElement('span');
    node.className = 'c-ripple-btn__ripple';
    var size = Math.max(rect.width, rect.height) * 2;
    node.style.width = node.style.height = size + 'px';
    // Slower for bigger things: 1.2s up to a 48px control, then 0.25s more for every 100px, at most 2.6s.
    // A wave crossing a wide row should take longer than one on a small switch or icon button.
    var side = Math.max(rect.width, rect.height);
    node.style.animationDuration = Math.min(2.6, 1.2 + Math.max(0, side - 48) / 100 * 0.25).toFixed(2) + 's';
    node.style.left = (e.clientX - rect.left) + 'px';
    node.style.top = (e.clientY - rect.top) + 'px';
    var m = (getComputedStyle(t).backgroundColor || '').match(/[\d.]+/g), dark = m && (m.length < 4 || +m[3] > 0.5) && (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) < 150;
    node.style.background = dark ? 'rgba(255,255,255,0.35)' : 'rgba(127,127,127,0.35)';
    layer.appendChild(node);
    node.addEventListener('animationend', function () { node.remove(); if (!layer.firstChild) layer.remove(); });
  }
  function target(e) {
    var t = e.target && e.target.closest && e.target.closest(SEL);
    return t && !t.disabled && !t.classList.contains('c-ripple-btn') && !t.hasAttribute('data-no-ripple') ? t : null;
  }
  document.addEventListener('mousedown', function (e) { if (e.button === 0) { var t = target(e); if (t) ripple(t, e); } }, true);
  document.addEventListener('mouseover', function (e) {
    if (e.buttons !== 1) return;
    var t = target(e); if (t && !(e.relatedTarget && t.contains(e.relatedTarget))) ripple(t, e);
  }, true);

  // A page that redraws a switch builds a new element already in its final position, so the knob
  // would jump. Remember each switch by its row's label and start the new one where the old one was.
  var last = {};
  function key(sw, i) { var r = sw.closest('.row, .c-list__row'), b = r && r.querySelector('b'); return (b ? b.textContent : '') + '#' + i; }
  new MutationObserver(function (muts) {
    var seen = 0;
    muts.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes, function (n) {
        if (n.nodeType !== 1) return;
        var SW = '.sw, .c-switch, [role="switch"]';
        var list = n.matches && n.matches(SW) ? [n] : (n.querySelectorAll ? Array.prototype.slice.call(n.querySelectorAll(SW)) : []);
        list.forEach(function (sw) {
          var k = key(sw, 0), now = sw.getAttribute('aria-checked') === 'true', prev = last[k];
          last[k] = now;
          if (prev !== undefined && prev !== now) {
            sw.setAttribute('aria-checked', prev ? 'true' : 'false');
            void sw.offsetWidth;
            requestAnimationFrame(function () { sw.setAttribute('aria-checked', now ? 'true' : 'false'); });
          }
          seen++;
        });
      });
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
