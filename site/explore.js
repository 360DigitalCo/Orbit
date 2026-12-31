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

const browser = document.querySelector("#demo-browser");
const tabStrip = document.querySelector("#demo-tabs");
const internalFrame = document.querySelector("#interface-preview");
const externalFrame = document.querySelector("#external-preview");
const externalNote = document.querySelector("#external-note");
const addressForm = document.querySelector("#demo-address-form");
const addressInput = document.querySelector("#demo-address");
const backButton = document.querySelector("#demo-back");
const forwardButton = document.querySelector("#demo-forward");
const bookmarkButton = document.querySelector("#demo-bookmark");
const menuButton = document.querySelector("#demo-menu-button");
const menu = document.querySelector("#demo-menu");
const statusText = document.querySelector("#demo-status");
const undoButton = document.querySelector("#demo-undo");

let nextTabId = 2;
let activeTabId = 1;
let lastInternalTabId = null;
let lastInternalPage = "";
let pendingHint = "";
const bookmarks = readBookmarks();
const tabs = [{
  id: 1,
  title: "New tab",
  url: "orbit://newtab",
  kind: "internal",
  page: "newtab",
  history: ["orbit://newtab"],
  historyIndex: 0
}];

function readBookmarks() {
  try {
    const value = JSON.parse(localStorage.getItem("orbit-demo-bookmarks") || "[]");
    return Array.isArray(value) ? value.filter(function (item) { return typeof item === "string"; }) : [];
  } catch (error) {
    return [];
  }
}

function saveBookmarks() {
  try {
    localStorage.setItem("orbit-demo-bookmarks", JSON.stringify(bookmarks));
  } catch (error) {
    setStatus("Bookmarks could not be saved in this browser.");
  }
}

function activeTab() {
  return tabs.find(function (tab) { return tab.id === activeTabId; }) || tabs[0];
}

function setStatus(message) {
  statusText.textContent = message;
  undoButton.hidden = true;
  undoButton.onclick = null;
}

function showFeedback(message, undoAction) {
  setStatus(message);
  undoButton.hidden = typeof undoAction !== "function";
  undoButton.onclick = typeof undoAction === "function" ? function () {
    undoAction();
    undoButton.hidden = true;
    undoButton.onclick = null;
  } : null;

  const statusBar = document.querySelector(".browser-status");
  statusBar.classList.remove("status-pulse");
  void statusBar.offsetWidth;
  statusBar.classList.add("status-pulse");
}

function parseAddress(text) {
  const value = String(text || "").trim();
  if (!value) return null;

  if (/^orbit:\/\//i.test(value)) {
    const page = value.slice(8).split(/[/?#]/)[0].toLowerCase();
    if (page === "newtab" || page === "settings") {
      return { url: "orbit://" + page, kind: "internal", page: page };
    }
    return { url: value, kind: "unsupported", page: page };
  }

  let candidate = value;
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(candidate);
  if (!hasScheme && !/\s/.test(candidate) && /^[a-z0-9.-]+\.[a-z]{2,}([/:?#]|$)/i.test(candidate)) {
    candidate = "https://" + candidate;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return { url: parsed.href, kind: "external", page: "" };
    }
  } catch (error) {
    // Search terms are handled below.
  }

  return {
    url: "https://360-search.com/search?q=" + encodeURIComponent(value),
    kind: "external",
    page: ""
  };
}

function renderTabs() {
  tabStrip.textContent = "";

  tabs.forEach(function (tab) {
    const wrap = document.createElement("div");
    wrap.className = "browser-tab-wrap" + (tab.id === activeTabId ? " is-active" : "");

    const select = document.createElement("button");
    select.type = "button";
    select.className = "browser-tab";
    select.setAttribute("role", "tab");
    select.setAttribute("aria-selected", String(tab.id === activeTabId));
    select.textContent = tab.title;
    select.title = tab.url;
    select.addEventListener("click", function () {
      activeTabId = tab.id;
      renderActiveTab(false);
    });
    wrap.appendChild(select);

    if (tabs.length > 1) {
      const close = document.createElement("button");
      close.type = "button";
      close.className = "browser-tab-close";
      close.setAttribute("aria-label", "Close " + tab.title);
      close.title = "Close tab";
      close.textContent = "×";
      close.addEventListener("click", function (event) {
        event.stopPropagation();
        closeTab(tab.id);
      });
      wrap.appendChild(close);
    }

    tabStrip.appendChild(wrap);
  });
}

function createTab() {
  const tab = {
    id: nextTabId++,
    title: "New tab",
    url: "orbit://newtab",
    kind: "internal",
    page: "newtab",
    history: ["orbit://newtab"],
    historyIndex: 0
  };
  tabs.push(tab);
  activeTabId = tab.id;
  renderActiveTab(false);
}

function closeTab(tabId) {
  const index = tabs.findIndex(function (tab) { return tab.id === tabId; });
  if (index < 0) return;

  const closedTab = tabs[index];
  const previousActiveTabId = activeTabId;
  let replacementTabId = null;

  tabs.splice(index, 1);
  if (!tabs.length) {
    createTab();
    replacementTabId = activeTabId;
  } else {
    if (activeTabId === tabId) {
      activeTabId = tabs[Math.max(0, index - 1)].id;
    }
    renderActiveTab(false);
  }

  showFeedback("Closed " + closedTab.title, function () {
    if (replacementTabId !== null) {
      const replacementIndex = tabs.findIndex(function (tab) {
        return tab.id === replacementTabId;
      });
      if (replacementIndex !== -1) tabs.splice(replacementIndex, 1);
    }

    tabs.splice(Math.min(index, tabs.length), 0, closedTab);
    activeTabId = previousActiveTabId === tabId ? tabId : previousActiveTabId;
    renderActiveTab(false);
    setStatus("Tab restored");
  });
}

function navigate(tab, value, addToHistory) {
  const route = parseAddress(value);
  if (!route) return false;

  if (route.kind === "unsupported") {
    showFeedback("That internal page is not included in this website preview.");
    return false;
  }

  if (addToHistory) {
    tab.history = tab.history.slice(0, tab.historyIndex + 1);
    if (tab.history[tab.history.length - 1] !== route.url) {
      tab.history.push(route.url);
    }
    tab.historyIndex = tab.history.length - 1;
  }

  tab.url = route.url;
  tab.kind = route.kind;
  tab.page = route.page;

  if (route.kind === "internal") {
    tab.title = route.page === "settings" ? "Settings" : "New tab";
  } else {
    try {
      tab.title = new URL(route.url).hostname.replace(/^www\./, "");
    } catch (error) {
      tab.title = "Website";
    }
  }

  renderActiveTab(false);
  return true;
}

function renderActiveTab(forceReload) {
  const tab = activeTab();
  if (!tab) return;

  addressInput.value = tab.url;
  backButton.disabled = tab.historyIndex <= 0;
  forwardButton.disabled = tab.historyIndex >= tab.history.length - 1;
  bookmarkButton.setAttribute("aria-pressed", String(bookmarks.indexOf(tab.url) !== -1));

  if (tab.kind === "internal") {
    externalFrame.hidden = true;
    externalNote.hidden = true;
    internalFrame.hidden = false;

    const page = tab.page === "settings" ? "settings" : "newtab";
    const shouldLoad = forceReload || tab.id !== lastInternalTabId || page !== lastInternalPage;
    if (shouldLoad) {
      const suffix = forceReload ? "?preview-reload=" + Date.now() : "";
      internalFrame.src = "previews/" + page + ".html" + suffix;
      internalFrame.title = page === "settings" ? "Orbit's actual Settings page" : "Orbit's actual new-tab page";
      lastInternalTabId = tab.id;
      lastInternalPage = page;
    }

    try {
      const storedTheme = localStorage.getItem("orbit-demo:theme") || "blue";
      browser.dataset.theme = /^(blue|teal|violet|rose|amber|graphite)$/.test(storedTheme) ? storedTheme : "blue";
    } catch (error) {
      browser.dataset.theme = "blue";
    }

    setStatus((page === "settings" ? "Settings" : "New tab") + " · Interactive preview");
  } else {
    internalFrame.hidden = true;
    externalFrame.hidden = false;
    externalNote.hidden = false;

    if (externalFrame.dataset.currentUrl !== tab.url || forceReload) {
      externalFrame.src = tab.url;
      externalFrame.dataset.currentUrl = tab.url;
    }

    externalFrame.title = "Website preview for " + tab.url;
    setStatus("Website preview · Some sites block embedded pages");
  }

  renderTabs();
}

function moveHistory(step) {
  const tab = activeTab();
  const nextIndex = tab.historyIndex + step;
  if (nextIndex < 0 || nextIndex >= tab.history.length) return;

  const route = parseAddress(tab.history[nextIndex]);
  if (!route || route.kind === "unsupported") return;

  tab.historyIndex = nextIndex;
  tab.url = route.url;
  tab.kind = route.kind;
  tab.page = route.page;
  if (route.kind === "internal") {
    tab.title = route.page === "settings" ? "Settings" : "New tab";
  } else {
    tab.title = new URL(route.url).hostname.replace(/^www\./, "");
  }
  renderActiveTab(false);
}

addressForm.addEventListener("submit", function (event) {
  event.preventDefault();
  navigate(activeTab(), addressInput.value, true);
  addressInput.blur();
});
addressInput.addEventListener("focus", function () {
  addressInput.select();
});

document.querySelector("#demo-new-tab").addEventListener("click", createTab);
document.querySelector("#demo-home").addEventListener("click", function () {
  navigate(activeTab(), "orbit://newtab", true);
});
document.querySelector("#demo-settings").addEventListener("click", function () {
  navigate(activeTab(), "orbit://settings", true);
});
document.querySelector("#demo-back").addEventListener("click", function () {
  moveHistory(-1);
});
document.querySelector("#demo-forward").addEventListener("click", function () {
  moveHistory(1);
});
document.querySelector("#demo-reload").addEventListener("click", function () {
  renderActiveTab(true);
  showFeedback("Preview reloaded");
});

bookmarkButton.addEventListener("click", function () {
  const tab = activeTab();
  const index = bookmarks.indexOf(tab.url);

  const wasBookmarked = index !== -1;

  if (!wasBookmarked) {
    bookmarks.push(tab.url);
  } else {
    bookmarks.splice(index, 1);
  }

  saveBookmarks();
  bookmarkButton.setAttribute("aria-pressed", String(bookmarks.indexOf(tab.url) !== -1));
  showFeedback(
    wasBookmarked ? "Removed from demo bookmarks" : "Added to demo bookmarks",
    function () {
      const currentIndex = bookmarks.indexOf(tab.url);
      if (wasBookmarked && currentIndex === -1) bookmarks.push(tab.url);
      if (!wasBookmarked && currentIndex !== -1) bookmarks.splice(currentIndex, 1);
      saveBookmarks();
      bookmarkButton.setAttribute("aria-pressed", String(bookmarks.indexOf(tab.url) !== -1));
      setStatus("Bookmark change undone");
    }
  );
});

function setMenu(open) {
  menu.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
  if (open) {
    const firstAction = menu.querySelector("button, a");
    if (firstAction) firstAction.focus();
  } else if (menu.contains(document.activeElement)) {
    menuButton.focus();
  }
}
menuButton.addEventListener("click", function () {
  setMenu(menu.hidden);
});
menu.addEventListener("click", function (event) {
  const action = event.target.closest("[data-demo-action]");
  if (!action) return;
  setMenu(false);
  menuButton.focus();
  if (action.dataset.demoAction === "new-tab") createTab();
  if (action.dataset.demoAction === "settings") navigate(activeTab(), "orbit://settings", true);
});
document.addEventListener("pointerdown", function (event) {
  if (!menu.hidden && !menu.contains(event.target) && !menuButton.contains(event.target)) {
    setMenu(false);
  }
});

document.querySelector("#demo-open-external").addEventListener("click", function () {
  const tab = activeTab();
  if (tab && tab.kind === "external") {
    window.open(tab.url, "_blank", "noopener,noreferrer");
  }
});

window.addEventListener("message", function (event) {
  if (event.source !== internalFrame.contentWindow || event.origin !== window.location.origin) return;
  const message = event.data;
  if (!message || message.source !== "orbit-preview" || !message.command) return;

  const command = message.command;
  if (command.cmd === "go" && command.text) {
    navigate(activeTab(), command.text, true);
  } else if (command.cmd === "theme") {
    try {
      const storedTheme = localStorage.getItem("orbit-demo:theme") || "blue";
      browser.dataset.theme = /^(blue|teal|violet|rose|amber|graphite)$/.test(storedTheme) ? storedTheme : "blue";
    } catch (error) {}
    showFeedback("Theme updated in the local preview");
  } else if (command.cmd === "pref" || command.cmd === "feature") {
    showFeedback("Setting saved in the local preview");
  } else {
    showFeedback("This action requires the installed Orbit browser.");
  }
});

function runHint(action) {
  try {
    const previewDocument = internalFrame.contentDocument;
    if (action === "calculator") previewDocument.querySelector("#val").scrollIntoView({ block: "center" });
    if (action === "todo") previewDocument.querySelector("#todo").focus();
    if (action === "customize") previewDocument.querySelector("#cust").click();
  } catch (error) {
    showFeedback("Use the controls inside the new-tab preview.");
  }
}

internalFrame.addEventListener("load", function () {
  const tab = activeTab();
  if (tab && tab.kind === "internal" && !internalFrame.hidden) {
    setStatus((tab.page === "settings" ? "Settings" : "New tab") + " · Local preview ready");
  }
  if (!pendingHint) return;
  const action = pendingHint;
  pendingHint = "";
  runHint(action);
});

document.querySelectorAll("[data-demo-hint]").forEach(function (button) {
  button.addEventListener("click", function () {
    const action = button.dataset.demoHint;
    if (action === "settings") {
      navigate(activeTab(), "orbit://settings", true);
      return;
    }

    if (activeTab().kind !== "internal" || activeTab().page !== "newtab") {
      pendingHint = action;
      navigate(activeTab(), "orbit://newtab", true);
      return;
    }

    runHint(action);
  });
});

document.addEventListener("keydown", function (event) {
  if (event.key !== "Escape") return;
  if (!menu.hidden) {
    setMenu(false);
    menuButton.focus();
  }
  if (siteNav && siteNav.classList.contains("is-open")) {
    setNavigation(false);
    navToggle.focus();
  }
});



renderTabs();
renderActiveTab(false);

if ("IntersectionObserver" in window) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!reduceMotion) {
    const revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

    document.querySelectorAll(".feature-card, .privacy-row, .platform-item, .project-links > a, .feature-footnote").forEach(function (element, index) {
      const siblingIndex = Array.prototype.indexOf.call(element.parentElement.children, element);
      element.style.transitionDelay = Math.min(siblingIndex % 3, 2) * 85 + "ms";
      element.classList.add("reveal");
      revealObserver.observe(element);
    });
  }

  const sectionLinks = Array.from(document.querySelectorAll('.site-nav a[href^="#"]'));
  const sections = document.querySelectorAll("main section[id]");
  if (sectionLinks.length && sections.length) {
    const sectionObserver = new IntersectionObserver(function (entries) {
      const visible = entries.filter(function (entry) { return entry.isIntersecting; });
      if (!visible.length) return;

      visible.sort(function (a, b) { return b.intersectionRatio - a.intersectionRatio; });
      const currentId = visible[0].target.id;
      sectionLinks.forEach(function (link) {
        if (link.hash === "#" + currentId) {
          link.setAttribute("aria-current", "location");
        } else {
          link.removeAttribute("aria-current");
        }
      });
    }, { rootMargin: "-18% 0px -68% 0px", threshold: [0, 0.12, 0.3, 0.55] });

    sections.forEach(function (section) { sectionObserver.observe(section); });
  }
}

// Draw the contour map once, then move only the nearby landscape layers.
const landscapeSections = Array.from(document.querySelectorAll(
  ".hero, .demo-section, .feature-section, .privacy-section, .platform-section, .project-section"
));
const heroContours = document.querySelector(".hero-contours");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

if (heroContours) {
  if (motionPreference.matches) {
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

if (landscapeSections.length && "IntersectionObserver" in window) {
  const activeLandscapeSections = new Set();
  let landscapeFrame = 0;

  function updateLandscapeDepth() {
    landscapeFrame = 0;

    if (motionPreference.matches) {
      activeLandscapeSections.forEach(function (section) {
        section.style.setProperty("--landscape-shift", "0px");
      });
      return;
    }

    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;

    activeLandscapeSections.forEach(function (section) {
      const rect = section.getBoundingClientRect();
      const midpoint = rect.top + rect.height / 2;
      const range = (viewportHeight + rect.height) / 2;
      const progress = Math.max(-1, Math.min(1, (midpoint - viewportHeight / 2) / range));
      const shift = -progress * 9;

      section.style.setProperty("--landscape-shift", shift.toFixed(2) + "px");
    });
  }

  function scheduleLandscapeDepth() {
    if (!landscapeFrame) {
      landscapeFrame = requestAnimationFrame(updateLandscapeDepth);
    }
  }

  const landscapeObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        activeLandscapeSections.add(entry.target);
        entry.target.classList.add("is-landscape-active");
      } else {
        activeLandscapeSections.delete(entry.target);
        entry.target.classList.remove("is-landscape-active");
        entry.target.style.setProperty("--landscape-shift", "0px");
      }
    });

    scheduleLandscapeDepth();
  }, { rootMargin: "140px 0px" });

  landscapeSections.forEach(function (section) {
    landscapeObserver.observe(section);
  });

  window.addEventListener("scroll", scheduleLandscapeDepth, { passive: true });
  window.addEventListener("resize", scheduleLandscapeDepth);

  function handleMotionPreferenceChange() {
    if (motionPreference.matches) {
      activeLandscapeSections.forEach(function (section) {
        section.style.setProperty("--landscape-shift", "0px");
      });
    } else {
      scheduleLandscapeDepth();
    }
  }

  if (typeof motionPreference.addEventListener === "function") {
    motionPreference.addEventListener("change", handleMotionPreferenceChange);
  } else if (typeof motionPreference.addListener === "function") {
    motionPreference.addListener(handleMotionPreferenceChange);
  }

  scheduleLandscapeDepth();
}
