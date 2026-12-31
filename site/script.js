const navToggle = document.querySelector(".nav-toggle");
const siteNav = document.querySelector(".site-nav");

if (navToggle && siteNav) {
  navToggle.addEventListener("click", function(){
    const isOpen = siteNav.classList.toggle("is-open");
    navToggle.setAttribute("aria-expanded", String(isOpen));
    navToggle.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
  });

  siteNav.querySelectorAll("a").forEach(function(link){
    link.addEventListener("click", function(){
      siteNav.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "Open navigation");
    });
  });
}

const showcaseButtons = Array.from(document.querySelectorAll("[data-showcase]"));
const showcaseScreen = document.querySelector("#showcase-screen");
const demoLabel = document.querySelector("#demo-label");
const demoTitle = document.querySelector("#demo-title");
const demoDescription = document.querySelector("#demo-description");
const demoStatus = document.querySelector("#demo-status");
const demoCards = document.querySelector("#demo-cards");

const showcaseContent = {
  work: {
    label: "WORKSPACE · 3 TABS",
    title: "Your work, in its own space.",
    description: "Keep separate sets of tabs for projects, study and everything else. Switch without losing your place.",
    status: "Work workspace selected",
    cards: [
      ["G", "Project notes", "docs.example.com", ""],
      ["F", "Design file", "figma.com", "violet"],
      ["C", "Calendar", "calendar.example", "green"]
    ]
  },
  privacy: {
    label: "PRIVACY · PROTECTION",
    title: "Less noise, by default.",
    description: "Blocking, link cleaning and fingerprint protection are part of Orbit, not a list of add-ons to assemble.",
    status: "Privacy controls available in Settings",
    cards: [
      ["✕", "Ads and trackers", "Filter lists active", ""],
      ["↗", "Clean links", "ClearURLs rules", "violet"],
      ["◉", "Fingerprinting", "Protection enabled", "green"]
    ]
  },
  tools: {
    label: "YOUR ORBIT · BUILT IN",
    title: "The useful things stay close.",
    description: "Keep notes, capture a page, read an article or open a PDF without leaving the browser.",
    status: "Tools open from the menu or command palette",
    cards: [
      ["✎", "Quick notes", "Saved with profile", ""],
      ["▧", "Screenshot", "Mark up a page", "violet"],
      ["¶", "Reader mode", "A cleaner article", "green"]
    ]
  }
};

function renderShowcase(name){
  const content = showcaseContent[name];
  if (!content || !showcaseScreen) {
    return;
  }

  showcaseScreen.dataset.state = name;
  demoLabel.textContent = content.label;
  demoTitle.textContent = content.title;
  demoDescription.textContent = content.description;
  demoStatus.textContent = content.status;
  demoCards.replaceChildren();

  content.cards.forEach(function(item, index){
    const card = document.createElement("div");
    const icon = document.createElement("span");
    const title = document.createElement("strong");
    const subtitle = document.createElement("small");

    card.className = index === 0 ? "demo-card demo-card-large" : "demo-card";
    icon.className = "demo-card-icon" + (item[3] ? " " + item[3] : "");
    icon.textContent = item[0];
    title.textContent = item[1];
    subtitle.textContent = item[2];
    card.append(icon, title, subtitle);

    if (index === 0) {
      const lines = document.createElement("div");
      lines.className = "demo-lines";
      card.append(lines);
    }

    demoCards.append(card);
  });
}

showcaseButtons.forEach(function(button){
  button.addEventListener("click", function(){
    showcaseButtons.forEach(function(item){
      const selected = item === button;
      item.classList.toggle("is-active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    renderShowcase(button.dataset.showcase);
  });
});

const featureSearch = document.querySelector("#feature-search");
const filterButtons = Array.from(document.querySelectorAll("[data-filter]"));
const featureCards = Array.from(document.querySelectorAll(".feature-card"));
const featureCount = document.querySelector("#feature-count");
const noResults = document.querySelector("#no-results");
const clearFeatureSearch = document.querySelector("#clear-feature-search");
let activeFilter = "all";

function filterFeatures(){
  const query = featureSearch.value.trim().toLowerCase();
  let visibleCount = 0;

  featureCards.forEach(function(card){
    const matchesCategory = activeFilter === "all" || card.dataset.category === activeFilter;
    const matchesSearch = !query || (card.dataset.search + " " + card.textContent).toLowerCase().includes(query);
    const visible = matchesCategory && matchesSearch;

    card.hidden = !visible;
    if (visible) {
      visibleCount += 1;
    }
  });

  featureCount.textContent = query || activeFilter !== "all"
    ? visibleCount + (visibleCount === 1 ? " feature" : " features")
    : "All " + visibleCount + " features";
  noResults.hidden = visibleCount !== 0;
}

filterButtons.forEach(function(button){
  button.addEventListener("click", function(){
    activeFilter = button.dataset.filter;
    filterButtons.forEach(function(item){
      const selected = item === button;
      item.classList.toggle("is-active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    filterFeatures();
  });
});

featureSearch.addEventListener("input", filterFeatures);

clearFeatureSearch.addEventListener("click", function(){
  featureSearch.value = "";
  activeFilter = "all";
  filterButtons.forEach(function(button){
    const selected = button.dataset.filter === "all";
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  filterFeatures();
  featureSearch.focus();
});

document.addEventListener("keydown", function(event){
  const target = event.target;
  const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable;

  if (event.key === "/" && !isTyping && featureSearch) {
    event.preventDefault();
    featureSearch.focus();
  }

  if (event.key === "Escape" && siteNav && siteNav.classList.contains("is-open")) {
    siteNav.classList.remove("is-open");
    navToggle.setAttribute("aria-expanded", "false");
    navToggle.setAttribute("aria-label", "Open navigation");
  }
});

filterFeatures();
