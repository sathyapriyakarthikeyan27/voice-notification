const SITE_CATEGORIES = {
  social: [
    "twitter.com", "x.com", "facebook.com", "instagram.com", "tiktok.com",
    "reddit.com", "linkedin.com", "snapchat.com", "threads.net", "discord.com",
    "tumblr.com", "pinterest.com", "mastodon.social"
  ],
  news: [
    "news.ycombinator.com", "cnn.com", "bbc.com", "bbc.co.uk", "nytimes.com",
    "theguardian.com", "washingtonpost.com", "reuters.com", "apnews.com",
    "techcrunch.com", "theverge.com", "wired.com", "arstechnica.com",
    "bloomberg.com", "ft.com", "economist.com"
  ],
  entertainment: [
    "youtube.com", "netflix.com", "twitch.tv", "hulu.com", "disneyplus.com",
    "primevideo.com", "hbomax.com", "max.com", "peacocktv.com", "paramountplus.com",
    "spotify.com", "soundcloud.com", "vimeo.com", "dailymotion.com"
  ],
  productivity: [
    "docs.google.com", "sheets.google.com", "slides.google.com", "drive.google.com",
    "notion.so", "trello.com", "asana.com", "jira.atlassian.com", "atlassian.net",
    "figma.com", "github.com", "gitlab.com", "linear.app", "monday.com",
    "clickup.com", "basecamp.com", "airtable.com", "miro.com"
  ],
  learning: [
    "coursera.org", "udemy.com", "khanacademy.org", "edx.org", "freecodecamp.org",
    "stackoverflow.com", "developer.mozilla.org", "medium.com", "substack.com",
    "dev.to", "hashnode.com", "wikipedia.org", "britannica.com"
  ]
};

function getSiteCategory(url) {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, "");
    for (const [category, domains] of Object.entries(SITE_CATEGORIES)) {
      if (domains.some((d) => hostname === d || hostname.endsWith("." + d))) {
        return category;
      }
    }
    return "other";
  } catch {
    return "other";
  }
}

const DEFAULT_THRESHOLDS = {
  idleThresholdSeconds: 120,
  doomscrollThresholdSeconds: 300,
  overfocusThresholdSeconds: 600
};

let settings = { ...DEFAULT_THRESHOLDS };
let lastInteractionAt = Date.now();
let pageStartedAt = Date.now();
let scrollSessionStartedAt = null;
let lastScrollAt = 0;
let idleReported = false;
let doomscrollReported = false;
let overfocusReported = false;
let totalScrollDistance = 0;
let lastScrollY = window.scrollY;
let lastScrollEventSentAt = 0;

// Enhanced tracking
let keystrokesInWindow = 0;
let keystrokeWindowStart = Date.now();
let deepWorkStartedAt = null;
let deepWorkReported = false;
let videoPlaying = false;
const siteCategory = getSiteCategory(window.location.href);

bootstrap();

async function bootstrap() {
  settings = await loadSettings();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings?.newValue) {
      settings = { ...DEFAULT_THRESHOLDS, ...changes.settings.newValue };
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "speak") {
      globalThis.Narrator.speak(message.payload.text, message.payload.options)
        .then((spoken) => sendResponse({ spoken }))
        .catch(() => sendResponse({ spoken: false }));
      return true;
    }
    return false;
  });

  ["mousemove", "pointerdown", "touchstart"].forEach((name) => {
    window.addEventListener(name, recordInteraction, { passive: true });
  });

  window.addEventListener("keydown", handleKeydown, { passive: true });

  // Clicks only reset the idle timer. We deliberately do NOT read the clicked
  // element's text or send a click event — that would collect page content.
  window.addEventListener("click", recordInteraction, { passive: true });

  window.addEventListener("scroll", handleScroll, { passive: true });
  document.addEventListener("visibilitychange", handleVisibilityChange);

  // Video/audio play state tracking
  document.addEventListener("play", handleMediaPlay, true);
  document.addEventListener("pause", handleMediaPause, true);

  sendBehaviorEvent("page_view", { siteCategory });
  window.setInterval(checkTimers, 5000);
}

async function loadSettings() {
  try {
    const response = await chrome.runtime.sendMessage({ type: "get_settings" });
    return { ...DEFAULT_THRESHOLDS, ...(response?.settings || {}) };
  } catch {
    return { ...DEFAULT_THRESHOLDS };
  }
}

function recordInteraction() {
  lastInteractionAt = Date.now();
  idleReported = false;
}

function handleKeydown() {
  recordInteraction();
  const now = Date.now();
  if (now - keystrokeWindowStart > 60000) {
    keystrokesInWindow = 0;
    keystrokeWindowStart = now;
  }
  keystrokesInWindow++;
}

function handleScroll() {
  const now = Date.now();
  const currentY = window.scrollY;
  totalScrollDistance += Math.abs(currentY - lastScrollY);
  lastScrollY = currentY;

  recordInteraction();

  if (!scrollSessionStartedAt || now - lastScrollAt > 15000) {
    scrollSessionStartedAt = now;
    doomscrollReported = false;
    totalScrollDistance = 0;
  }

  lastScrollAt = now;

  if (now - lastScrollEventSentAt > 10000) {
    lastScrollEventSentAt = now;
    sendBehaviorEvent("scroll", {
      scrollY: currentY,
      totalScrollDistance,
      scrollSessionSeconds: Math.round((now - scrollSessionStartedAt) / 1000),
      siteCategory
    });
  }
}

function handleVisibilityChange() {
  sendBehaviorEvent(document.hidden ? "tab_hidden" : "tab_visible", {
    hidden: document.hidden
  });
}

function handleMediaPlay(e) {
  if (e.target?.tagName === "VIDEO" || e.target?.tagName === "AUDIO") {
    videoPlaying = true;
  }
}

function handleMediaPause(e) {
  if (e.target?.tagName === "VIDEO" || e.target?.tagName === "AUDIO") {
    videoPlaying = false;
  }
}

// Deep work: active typing on a non-distraction site, no video playing
function isInDeepWork() {
  const isProductiveSite = ["productivity", "learning", "other"].includes(siteCategory);
  const isActivelyTyping = keystrokesInWindow > 20;
  return isProductiveSite && isActivelyTyping && !videoPlaying;
}

function checkTimers() {
  const now = Date.now();
  const idleSeconds = Math.round((now - lastInteractionAt) / 1000);
  const pageSeconds = Math.round((now - pageStartedAt) / 1000);
  const scrollSessionSeconds = scrollSessionStartedAt
    ? Math.round((now - scrollSessionStartedAt) / 1000)
    : 0;
  const recentlyScrolled = lastScrollAt && now - lastScrollAt < 15000;
  const hour = new Date().getHours();

  if (!idleReported && idleSeconds >= settings.idleThresholdSeconds) {
    idleReported = true;
    sendBehaviorEvent("idle_stuck", { idleSeconds, pageSeconds, siteCategory });
  }

  if (
    !doomscrollReported &&
    recentlyScrolled &&
    scrollSessionSeconds >= settings.doomscrollThresholdSeconds
  ) {
    doomscrollReported = true;
    sendBehaviorEvent("doomscroll", {
      scrollSessionSeconds,
      totalScrollDistance,
      pageSeconds,
      siteCategory
    });
  }

  if (!overfocusReported && pageSeconds >= settings.overfocusThresholdSeconds) {
    overfocusReported = true;
    sendBehaviorEvent("overfocus", { pageSeconds, idleSeconds, siteCategory });
  }

  // Deep work positive reinforcement: 10 continuous minutes of active productive work
  if (!deepWorkReported && isInDeepWork() && pageSeconds >= 300) {
    if (!deepWorkStartedAt) {
      deepWorkStartedAt = now;
    } else if (now - deepWorkStartedAt >= 600000) {
      deepWorkReported = true;
      deepWorkStartedAt = null;
      sendBehaviorEvent("deep_work", {
        pageSeconds,
        keystrokesInWindow,
        siteCategory
      });
    }
  } else if (!isInDeepWork()) {
    deepWorkStartedAt = null;
  }

  // Late night nudge (midnight–4 AM)
  if (hour >= 0 && hour < 5) {
    sendBehaviorEvent("late_night", { siteCategory });
  }
}

function sendBehaviorEvent(event, metrics = {}) {
  // Privacy: we send only the behavior type, a coarse site category, and timing
  // metrics. The page URL, page title, and any page content stay in the page —
  // the background worker derives the site host from the tab it already has
  // permission for, if it needs it for narration.
  chrome.runtime
    .sendMessage({
      type: "behavior_event",
      payload: {
        event,
        timestamp: Date.now(),
        metrics: {
          pageSeconds: Math.round((Date.now() - pageStartedAt) / 1000),
          idleSeconds: Math.round((Date.now() - lastInteractionAt) / 1000),
          siteCategory,
          ...metrics
        }
      }
    })
    .catch(() => {
      // Background worker may be unavailable during navigation.
    });
}
