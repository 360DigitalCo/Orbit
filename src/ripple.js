/* Orbit's button ripple. Written for Orbit (AGPL-3.0-only).
   One listener for the whole page: a soft circle grows from where the pointer went down and fades.
   The toolbar buttons that already use the 360 ripple component on Windows are left alone. */
(function () {
  var SEL = 'button,.btn,.opt,.tile,.row,.tab,.nb,.sw,.it,.c-dropdown__item,[role="button"],[role="menuitem"]';
  document.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || !e.target || !e.target.closest) return;
    var t = e.target.closest(SEL);
    if (!t || t.disabled || t.classList.contains('c-ripple-btn') || t.hasAttribute('data-no-ripple')) return;
    if (document.documentElement.dataset.motion === 'off' || !t.animate) return;
    var r = t.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    if (getComputedStyle(t).position === 'static') t.style.position = 'relative';
    var host = document.createElement('span');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden;border-radius:inherit;pointer-events:none;z-index:1';
    var d = Math.max(r.width, r.height) * 2.2, dot = document.createElement('span');
    dot.style.cssText = 'position:absolute;border-radius:50%;background:currentColor;pointer-events:none;opacity:0;width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px';
    host.appendChild(dot); t.appendChild(host);
    var a = dot.animate([{ transform: 'scale(0)', opacity: 0.26 }, { transform: 'scale(1)', opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.2,.7,.3,1)' });
    a.onfinish = a.oncancel = function () { host.remove(); };
  }, true);
})();
