const navToggle = document.querySelector(".nav-toggle");
const siteNav = document.querySelector(".site-nav");

function setNavigation(open) {
  if (!navToggle || !siteNav) return;
  siteNav.classList.toggle("is-open", open);
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
}

if (navToggle && siteNav) {
  navToggle.addEventListener("click", function () {
    setNavigation(!siteNav.classList.contains("is-open"));
  });

  siteNav.querySelectorAll("a").forEach(function (link) {
    link.addEventListener("click", function () {
      setNavigation(false);
    });
  });

  document.addEventListener("pointerdown", function (event) {
    if (siteNav.classList.contains("is-open") &&
        !siteNav.contains(event.target) &&
        !navToggle.contains(event.target)) {
      setNavigation(false);
    }
  });
}

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && siteNav && siteNav.classList.contains("is-open")) {
    setNavigation(false);
    navToggle.focus();
  }
});

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const heroContours = document.querySelector(".hero-contours");

if (heroContours) {
  if (reduceMotion.matches) {
    heroContours.classList.add("is-drawn");
  } else {
    document.documentElement.classList.add("has-motion");
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        heroContours.classList.add("is-drawn");
      });
    });
  }
}

if ("IntersectionObserver" in window && !reduceMotion.matches) {
  const revealObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -5% 0px" });

  document.querySelectorAll("[data-reveal]").forEach(function (element, index) {
    element.style.setProperty("--reveal-delay", Math.min(index % 4, 3) * 70 + "ms");
    element.classList.add("reveal");
    revealObserver.observe(element);
  });
}

function revealEverything() {
  document.querySelectorAll("[data-reveal]").forEach(function (element) {
    element.classList.add("is-visible");
  });
}

if (reduceMotion.matches || !("IntersectionObserver" in window)) {
  revealEverything();
}

if (typeof reduceMotion.addEventListener === "function") {
  reduceMotion.addEventListener("change", function (event) {
    if (event.matches) {
      revealEverything();
      if (heroContours) heroContours.classList.add("is-drawn");
    }
  });
}
