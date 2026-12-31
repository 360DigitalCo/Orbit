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
const previewSource = document.querySelector("#preview-source");
const sourceLinks = {
  newtab: "https://github.com/360DigitalCo/Orbit/blob/master/src/pages/newtab.html",
  settings: "https://github.com/360DigitalCo/Orbit/blob/master/src/pages/settings.html"
};

let nextTabId = 2;
let activeTabId = 1;
let lastInternalTabId = null;
let lastInternalPage = "";
let pendingHint = "";
const bookmarks = loadBookmarks();
const tabs = [{
  id: 1,
  title: "New tab",
  url: "orbit://newtab",
  kind: "internal",
  page: "newtab",
  history: ["orbit://newtab"],
  historyIndex: 0
}];

function loadBookmarks() {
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

function currentTab() {
  return tabs.find(function (tab) { return tab.id === activeTabId; }) || tabs[0];
}

function setStatus(message) {
  statusText.textContent = message;
}

function toast(message) {
  setStatus(message);
  const bar = document.querySelector(".browser-status");
  bar.classList.remove("status-pulse");
  void bar.offsetWidth;
  bar.classList.add("status-pulse");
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
    // Search text is handled below.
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

function newTab() {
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

function closeTab(id) {
  const index = tabs.findIndex(function (tab) { return tab.id === id; });
  if (index < 0) return;

  tabs.splice(index, 1);
  if (!tabs.length) {
    newTab();
    return;
  }

  if (activeTabId === id) {
    activeTabId = tabs[Math.max(0, index - 1)].id;
  }
  renderActiveTab(false);
}

function navigate(tab, value, pushState) {
  const route = parseAddress(value);
  if (!route) return false;

  if (route.kind === "unsupported") {
    toast("That internal page is not included in this website preview.");
    return false;
  }

  if (pushState) {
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
  const tab = currentTab();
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
    const needsLoad = forceReload || tab.id !== lastInternalTabId || page !== lastInternalPage;
    if (needsLoad) {
      const suffix = forceReload ? "?preview-reload=" + Date.now() : "";
      internalFrame.src = "previews/" + page + ".html" + suffix;
      internalFrame.title = page === "settings" ? "Orbit's actual Settings page" : "Orbit's actual new tab page";
      lastInternalTabId = tab.id;
      lastInternalPage = page;
    }

    try {
      const theme = localStorage.getItem("orbit-demo:theme") || "blue";
      browser.dataset.theme = /^(blue|teal|violet|rose|amber|graphite)$/.test(theme) ? theme : "blue";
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
    setStatus("Website preview · Some websites block embedded pages");
  }

  renderTabs();
}

function goHistory(step) {
  const tab = currentTab();
  const index = tab.historyIndex + step;
  if (index < 0 || index >= tab.history.length) return;

  const route = parseAddress(tab.history[index]);
  if (!route || route.kind === "unsupported") return;
  tab.historyIndex = index;
  tab.url = route.url;
  tab.kind = route.kind;
  tab.page = route.page;
  if (route.kind === "internal") tab.title = route.page === "settings" ? "Settings" : "New tab";
  else tab.title = new URL(route.url).hostname.replace(/^www\./, "");
  renderActiveTab(false);
}

addressForm.addEventListener("submit", function (event) {
  event.preventDefault();
  navigate(currentTab(), addressInput.value, true);
  addressInput.blur();
});
addressInput.addEventListener("focus", function () { addressInput.select(); });

document.querySelector("#demo-new-tab").addEventListener("click", newTab);
document.querySelector("#demo-home").addEventListener("click", function () {
  navigate(currentTab(), "orbit://newtab", true);
});
document.querySelector("#demo-settings").addEventListener("click", function () {
  navigate(currentTab(), "orbit://settings", true);
});
document.querySelector("#demo-back").addEventListener("click", function () { goHistory(-1); });
document.querySelector("#demo-forward").addEventListener("click", function () { goHistory(1); });
document.querySelector("#demo-reload").addEventListener("click", function () {
  renderActiveTab(true);
  toast("Preview reloaded");
});

bookmarkButton.addEventListener("click", function () {
  const tab = currentTab();
  const index = bookmarks.indexOf(tab.url);
  if (index === -1) {
    bookmarks.push(tab.url);
    toast("Added to demo bookmarks");
  } else {
    bookmarks.splice(index, 1);
    toast("Removed from demo bookmarks");
  }
  saveBookmarks();
  bookmarkButton.setAttribute("aria-pressed", String(bookmarks.indexOf(tab.url) !== -1));
});

function setMenu(open) {
  menu.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
}
menuButton.addEventListener("click", function () {
  setMenu(menu.hidden);
});
menu.addEventListener("click", function (event) {
  const action = event.target.closest("[data-demo-action]");
  if (!action) return;
  setMenu(false);
  if (action.dataset.demoAction === "new-tab") newTab();
  if (action.dataset.demoAction === "settings") navigate(currentTab(), "orbit://settings", true);
});
document.addEventListener("click", function (event) {
  if (!menu.hidden && !menu.contains(event.target) && !menuButton.contains(event.target)) setMenu(false);
});

document.querySelector("#demo-open-external").addEventListener("click", function () {
  const tab = currentTab();
  if (tab.kind === "external") window.open(tab.url, "_blank", "noopener,noreferrer");
});

window.addEventListener("message", function (event) {
  if (event.source !== internalFrame.contentWindow || event.origin !== window.location.origin) return;
  const message = event.data;
  if (!message || message.source !== "orbit-preview" || !message.command) return;

  const command = message.command;
  if (command.cmd === "go" && command.text) {
    navigate(currentTab(), command.text, true);
  } else if (command.cmd === "theme") {
    try {
      const theme = localStorage.getItem("orbit-demo:theme") || "blue";
      browser.dataset.theme = theme;
    } catch (error) {}
    toast("Theme updated in the local preview");
  } else if (command.cmd === "pref" || command.cmd === "feature") {
    toast("Setting saved in the local preview");
  } else {
    toast("This action requires the installed Orbit browser.");
  }
});

function runHint(action) {
  try {
    const doc = internalFrame.contentDocument;
    if (action === "calculator") doc.querySelector("#val").scrollIntoView({ block: "center" });
    if (action === "todo") doc.querySelector("#todo").focus();
    if (action === "customize") doc.querySelector("#cust").click();
  } catch (error) {
    toast("Use the controls inside the new-tab preview.");
  }
}
internalFrame.addEventListener("load", function () {
  if (!pendingHint) return;
  const action = pendingHint;
  pendingHint = "";
  runHint(action);
});

document.querySelectorAll("[data-demo-hint]").forEach(function (button) {
  button.addEventListener("click", function () {
    const action = button.dataset.demoHint;
    if (action === "settings") {
      navigate(currentTab(), "orbit://settings", true);
      return;
    }
    if (currentTab().page !== "newtab" || currentTab().kind !== "internal") {
      pendingHint = action;
      navigate(currentTab(), "orbit://newtab", true);
      return;
    }
    runHint(action);
  });
});

renderTabs();
renderActiveTab(false);

if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });

  document.querySelectorAll(".feature, .privacy-grid, .platform-grid article, .intro-grid").forEach(function (element) {
    element.classList.add("reveal");
    observer.observe(element);
  });
}
