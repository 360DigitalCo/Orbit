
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
const scenes = Array.from(document.querySelectorAll("main > section[data-scroll-scene]"));
const revealItems = Array.from(document.querySelectorAll("[data-scroll-item]"));
const heroContours = document.querySelector(".hero-contours");
const privacyPhoto = document.querySelector(".privacy-photo");
let scrollFrame = 0;
let lastScrollY = window.scrollY;

function setAllVisible() {
  revealItems.forEach(function (item) {
    item.classList.add("is-visible");
  });
}

function updateScrollScenes() {
  scrollFrame = 0;
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const scrollY = window.scrollY;
  const direction = scrollY >= lastScrollY ? 1 : -1;
  lastScrollY = scrollY;

  scenes.forEach(function (scene) {
    const rect = scene.getBoundingClientRect();
    const travel = viewportHeight + rect.height;
    const progress = Math.max(0, Math.min(1, (viewportHeight - rect.top) / travel));
    const centered = (rect.top + rect.height * .5 - viewportHeight * .5) / viewportHeight;
    scene.style.setProperty("--scene-progress", progress.toFixed(4));
    scene.style.setProperty("--scene-shift", (centered * -34).toFixed(2) + "px");
    if (scene.classList.contains("page-hero")) {
      scene.style.setProperty("--hero-depth", (progress * 1.8).toFixed(3));
      scene.style.setProperty("--hero-lift", (progress * -28).toFixed(2) + "px");
      scene.style.setProperty("--hero-scale", (1 - progress * .055).toFixed(4));
    } else {
      scene.style.setProperty("--section-rise", (Math.sin(progress * Math.PI) * -32).toFixed(2) + "px");
    }
  });

  if (privacyPhoto) {
    const rect = privacyPhoto.getBoundingClientRect();
    const progress = Math.max(-1, Math.min(1, (viewportHeight - rect.top) / (viewportHeight + rect.height)));
    privacyPhoto.style.setProperty("--photo-shift", ((progress - .5) * -42).toFixed(2) + "px");
  }

  if (heroContours) {
    const hero = heroContours.closest(".page-hero");
    if (hero) {
      const rect = hero.getBoundingClientRect();
      heroContours.style.setProperty("--contour-shift", (Math.max(-1, Math.min(1, rect.top / viewportHeight)) * 34).toFixed(2) + "px");
    }
  }

  // Direction is intentionally read here so the scroll pass stays deterministic.
  document.documentElement.dataset.scrollDirection = direction > 0 ? "down" : "up";
}

function scheduleScrollUpdate() {
  if (!scrollFrame) {
    scrollFrame = requestAnimationFrame(updateScrollScenes);
  }
}

if (!reduceMotion.matches) {
  document.documentElement.classList.add("has-scroll-effects");
}

if (!reduceMotion.matches && "IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      entry.target.classList.toggle("is-visible", entry.isIntersecting);
    });
  }, { threshold: 0.08, rootMargin: "0px 0px -9% 0px" });

  revealItems.forEach(function (item, index) {
    const siblingIndex = Array.prototype.indexOf.call(item.parentElement.children, item);
    item.style.setProperty("--scroll-delay", Math.min(siblingIndex % 4, 3) * 115 + "ms");
    revealObserver.observe(item);
  });
} else {
  setAllVisible();
}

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

if (reduceMotion.matches) {
  setAllVisible();
} else {
  window.addEventListener("scroll", scheduleScrollUpdate, { passive: true });
  window.addEventListener("resize", scheduleScrollUpdate);
  scheduleScrollUpdate();
}

if (typeof reduceMotion.addEventListener === "function") {
  reduceMotion.addEventListener("change", function (event) {
    if (event.matches) {
      setAllVisible();
      document.documentElement.style.removeProperty("--scene-shift");
      window.removeEventListener("scroll", scheduleScrollUpdate);
      window.removeEventListener("resize", scheduleScrollUpdate);
    } else {
      window.addEventListener("scroll", scheduleScrollUpdate, { passive: true });
      window.addEventListener("resize", scheduleScrollUpdate);
      scheduleScrollUpdate();
    }
  });
}
