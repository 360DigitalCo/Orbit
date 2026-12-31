const navToggle = document.querySelector(".nav-toggle");
const siteNav = document.querySelector(".site-nav");

if (navToggle && siteNav) {
  navToggle.addEventListener("click", function () {
    const open = siteNav.classList.toggle("is-open");
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  });

  siteNav.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", function () {
      siteNav.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "Open navigation");
    });
  });
}

const preview = document.querySelector("#interface-preview");
const previewButtons = Array.from(document.querySelectorAll("[data-preview]"));
const previewSource = document.querySelector("#preview-source");

const previewPages = {
  newtab: {
    path: "previews/newtab.html",
    title: "Orbit's actual new tab page",
    source: "https://github.com/360DigitalCo/Orbit/blob/master/src/pages/newtab.html"
  },
  settings: {
    path: "previews/settings.html",
    title: "Orbit's actual settings page",
    source: "https://github.com/360DigitalCo/Orbit/blob/master/src/pages/settings.html"
  }
};

previewButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    const selected = previewPages[button.dataset.preview];
    if (!selected) return;

    previewButtons.forEach(function (item) {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-selected", String(active));
    });

    preview.src = selected.path;
    preview.title = selected.title;
    previewSource.href = selected.source;
  });
});
