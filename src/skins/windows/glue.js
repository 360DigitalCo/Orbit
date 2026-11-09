// Orbit's own glue (AGPL-3.0). Hooks the 360 ripple component, which is defined
// in 360-ripple-button.js, onto the toolbar buttons. Windows builds only.
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('.nb, #newtab').forEach(function (el) {
    el.classList.add('c-ripple-btn');
    new RippleButtonComponent(el);
  });
});
