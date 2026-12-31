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

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && siteNav.classList.contains("is-open")) {
      setNavigation(false);
      navToggle.focus();
    }
  });
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const storyScenes = Array.from(document.querySelectorAll("[data-story-scene]"));
const heroContours = document.querySelector(".hero-contours");

if (heroContours) {
  if (reducedMotion.matches) {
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

const revealTargets = Array.from(document.querySelectorAll(
  "[data-scroll-item], [data-reveal], .detail-rows article, .platform-engine, " +
  ".privacy-ledger-row, .resource-list a, .build-steps > p, .explore-intro > *, " +
  ".demo-explainer > *, .feature-overview-grid, .feature-detail-heading, .source-intro > *"
));

function showAllMotionTargets() {
  revealTargets.forEach(function (target) {
    target.classList.add("is-visible");
  });
}

let revealObserver = null;

if (!reducedMotion.matches && "IntersectionObserver" in window && revealTargets.length) {
  revealObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      entry.target.classList.toggle("is-visible", entry.isIntersecting);
    });
  }, {
    threshold: 0.04,
    rootMargin: "0px 0px -8% 0px"
  });

  revealTargets.forEach(function (target, index) {
    const siblingIndex = Array.prototype.indexOf.call(target.parentElement.children, target);
    target.style.setProperty("--reveal-delay", (Math.min(siblingIndex, 4) * 70) + "ms");
    revealObserver.observe(target);
  });

  document.documentElement.classList.add("motion-ready");
} else {
  showAllMotionTargets();
}

let storyFrame = 0;

function updateStoryScenes() {
  storyFrame = 0;

  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const headerHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-height")) || 76;

  storyScenes.forEach(function (scene) {
    const panel = scene.querySelector(".story-panel");
    if (!panel) return;

    const rect = scene.getBoundingClientRect();
    const panelHeight = panel.getBoundingClientRect().height;
    const travel = Math.max(1, rect.height - panelHeight + viewportHeight - headerHeight);
    const progress = Math.max(0, Math.min(1, (viewportHeight - rect.top - headerHeight) / travel));
    scene.style.setProperty("--story-progress", progress.toFixed(4));
    scene.style.setProperty("--story-image-y", ((.5 - progress) * 42).toFixed(2) + "px");
    scene.style.setProperty("--story-image-scale", (1.12 - progress * .055).toFixed(4));
    scene.style.setProperty("--story-copy-y", ((1 - progress) * 24).toFixed(2) + "px");
    scene.style.setProperty("--story-copy-opacity", (.78 + progress * .22).toFixed(4));
    scene.style.setProperty("--story-frame-y", ((.5 - progress) * 26).toFixed(2) + "px");
  });
}

function scheduleStoryUpdate() {
  if (!storyFrame && !reducedMotion.matches && storyScenes.length) {
    storyFrame = requestAnimationFrame(updateStoryScenes);
  }
}

if (!reducedMotion.matches && storyScenes.length) {
  window.addEventListener("scroll", scheduleStoryUpdate, { passive: true });
  window.addEventListener("resize", scheduleStoryUpdate);
  scheduleStoryUpdate();
}

if (typeof reducedMotion.addEventListener === "function") {
  reducedMotion.addEventListener("change", function (event) {
    if (event.matches) {
      document.documentElement.classList.remove("motion-ready");
      showAllMotionTargets();
      storyScenes.forEach(function (scene) {
        scene.style.setProperty("--story-progress", "0");
      });
      window.removeEventListener("scroll", scheduleStoryUpdate);
      window.removeEventListener("resize", scheduleStoryUpdate);
    } else {
      if (revealObserver) {
        revealTargets.forEach(function (target) {
          target.classList.remove("is-visible");
          revealObserver.observe(target);
        });
        document.documentElement.classList.add("motion-ready");
      } else {
        document.documentElement.classList.remove("motion-ready");
        showAllMotionTargets();
      }
      window.addEventListener("scroll", scheduleStoryUpdate, { passive: true });
      window.addEventListener("resize", scheduleStoryUpdate);
      scheduleStoryUpdate();
    }
  });
}
