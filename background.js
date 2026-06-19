importScripts("rules.js", "narrator.js");

// Files injected into pages the user has explicitly enabled (see allowlist).
const CONTENT_SCRIPTS = ["narrator.js", "content.js"];

const DEFAULT_SETTINGS = {
  // Master switches
  consentGiven: false, // nothing runs until the user accepts in the popup
  enabled: true,
  voiceEnabled: true,
  // Narration style
  personality: "coach",
  frequency: "medium",
  globalCooldownSeconds: 60,
  idleThresholdSeconds: 120,
  doomscrollThresholdSeconds: 300,
  overfocusThresholdSeconds: 600,
  voiceName: "",
  pitch: 1,
  rate: 1,
  language: "en",
  // Local RAG/AI backend (holds any API keys server-side — never on the client)
  ragEnabled: false,
  ragEndpoint: "http://localhost:8000",
  // High-quality TTS is proxied through the same backend (key stays server-side)
  ttsViaBackend: false
};

const tabState = new Map();
const narrationState = { lastSpokenAt: 0 };

const sessionState = {
  startedAt: Date.now(),
  tabActivations: [],
  narrationCount: 0
};

// --- Lifecycle ---------------------------------------------------------------

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(["settings", "allowlist"]);
  if (!existing.settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
  if (!existing.allowlist) {
    await chrome.storage.local.set({ allowlist: [] });
  }
  await initDailyStats();
  await bootstrapRegistrations();
});

chrome.runtime.onStartup.addListener(bootstrapRegistrations);

// When a host permission is granted (from the popup's "Enable on this site"),
// reconcile the allowlist here in the background — NOT in the popup, because the
// permission prompt can close the popup before its code finishes.
chrome.permissions.onAdded.addListener(async () => {
  await reconcileAllowlistFromPermissions();
  await syncRegistrations();
});

// If the user revokes a site's permission (popup, or chrome://settings), drop it.
chrome.permissions.onRemoved.addListener(async ({ origins }) => {
  if (!origins?.length) return;
  const dropped = origins.map((p) => p.replace(/\/\*$/, ""));
  const { allowlist = [] } = await chrome.storage.local.get("allowlist");
  const next = allowlist.filter((entry) => !dropped.includes(entry.origin));
  await chrome.storage.local.set({ allowlist: next });
  await syncRegistrations();
});

// The allowlist is derived from actually-granted host permissions. This makes
// enabling a site robust even if the popup closed mid-flow, and self-heals on
// startup for sites granted before this listener existed.
async function bootstrapRegistrations() {
  await reconcileAllowlistFromPermissions();
  await syncRegistrations();
}

async function reconcileAllowlistFromPermissions() {
  const perms = await chrome.permissions.getAll();
  const origins = (perms.origins || [])
    .map((p) => p.replace(/\/\*$/, ""))
    .filter((o) => /^https?:\/\//.test(o));

  const allowlist = await getAllowlist();
  let changed = false;
  for (const origin of origins) {
    if (!allowlist.some((e) => e.origin === origin)) {
      allowlist.push({ origin, enabledAt: Date.now() });
      changed = true;
    }
  }
  if (changed) await chrome.storage.local.set({ allowlist });
}

// --- Messaging ---------------------------------------------------------------

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message?.type) {
    case "behavior_event":
      handleBehaviorEvent(message.payload, sender.tab).then(sendResponse);
      return true;
    case "get_settings":
      getSettings().then((settings) => sendResponse({ settings }));
      return true;
    case "save_settings":
      saveSettings(message.settings).then((settings) => sendResponse({ settings }));
      return true;
    case "get_stats":
      getStats().then((stats) => sendResponse({ stats }));
      return true;
    case "test_narration":
      handleTestNarration(message.payload).then(sendResponse);
      return true;
    case "get_allowlist":
      getAllowlist().then((allowlist) => sendResponse({ allowlist }));
      return true;
    case "enable_site":
      enableSite(message.origin).then(sendResponse);
      return true;
    case "disable_site":
      disableSite(message.origin).then(sendResponse);
      return true;
    default:
      return false;
  }
});

// --- Consent + per-site allowlist -------------------------------------------

async function getAllowlist() {
  const { allowlist = [] } = await chrome.storage.local.get("allowlist");
  return allowlist;
}

function patternFor(origin) {
  return `${origin}/*`;
}

function scriptIdFor(origin) {
  return "cs_" + origin.replace(/[^a-z0-9]/gi, "_");
}

// Enable monitoring on one origin: the host permission must already have been
// granted by a user gesture in the popup (chrome.permissions.request).
async function enableSite(origin) {
  if (!origin) return { ok: false, reason: "no origin" };

  const granted = await chrome.permissions.contains({ origins: [patternFor(origin)] });
  if (!granted) return { ok: false, reason: "permission not granted" };

  const allowlist = await getAllowlist();
  if (!allowlist.some((e) => e.origin === origin)) {
    allowlist.push({ origin, enabledAt: Date.now() });
    await chrome.storage.local.set({ allowlist });
  }
  await syncRegistrations();
  return { ok: true, allowlist };
}

async function disableSite(origin) {
  if (!origin) return { ok: false, reason: "no origin" };

  const allowlist = (await getAllowlist()).filter((e) => e.origin !== origin);
  await chrome.storage.local.set({ allowlist });

  try {
    await chrome.permissions.remove({ origins: [patternFor(origin)] });
  } catch {
    // Permission may already be gone; ignore.
  }
  await syncRegistrations();
  return { ok: true, allowlist };
}

// Reconcile the dynamically-registered content scripts with the allowlist,
// but only for origins whose permission is still actually granted.
async function syncRegistrations() {
  const settings = await getSettings();
  const allowlist = await getAllowlist();

  let registered = [];
  try {
    registered = await chrome.scripting.getRegisteredContentScripts();
  } catch {
    registered = [];
  }
  const registeredIds = new Set(registered.map((s) => s.id));

  // Determine which origins should be active right now.
  const wanted = [];
  if (settings.consentGiven && settings.enabled) {
    for (const entry of allowlist) {
      const granted = await chrome.permissions.contains({
        origins: [patternFor(entry.origin)]
      });
      if (granted) wanted.push(entry.origin);
    }
  }
  const wantedIds = new Set(wanted.map(scriptIdFor));

  // Unregister anything no longer wanted.
  const toRemove = [...registeredIds].filter((id) => !wantedIds.has(id));
  if (toRemove.length) {
    try {
      await chrome.scripting.unregisterContentScripts({ ids: toRemove });
    } catch {
      /* ignore */
    }
  }

  // Register newly wanted origins.
  const toAdd = wanted
    .filter((origin) => !registeredIds.has(scriptIdFor(origin)))
    .map((origin) => ({
      id: scriptIdFor(origin),
      matches: [patternFor(origin)],
      js: CONTENT_SCRIPTS,
      runAt: "document_idle",
      persistAcrossSessions: true
    }));
  if (toAdd.length) {
    try {
      await chrome.scripting.registerContentScripts(toAdd);
    } catch {
      /* ignore — a bad/duplicate pattern shouldn't break the others */
    }
  }
}

// --- Tab lifecycle (only sees URLs for granted origins) ----------------------

chrome.tabs.onActivated.addListener(async ({ tabId, previousTabId }) => {
  const settings = await getSettings();
  if (!settings.consentGiven || !settings.enabled) return;

  const now = Date.now();
  const previousState = getTabState(tabId);
  const secondsSinceLastActivation = previousState.lastActivatedAt
    ? Math.round((now - previousState.lastActivatedAt) / 1000)
    : null;

  if (previousTabId) rememberTab(previousTabId, { lastBlurAt: now });
  rememberTab(tabId, { lastActivatedAt: now });

  sessionState.tabActivations.push({ tabId, at: now });
  const cutoff = now - 60000;
  sessionState.tabActivations = sessionState.tabActivations.filter((a) => a.at > cutoff);
  const recentTabCount = new Set(sessionState.tabActivations.map((a) => a.tabId)).size;

  const tab = await safeGetTab(tabId);
  // No url => we lack host permission for this site => not monitored. Skip.
  if (!tab?.url) return;

  await evaluateEvent({
    event: "tab_switch",
    tabId,
    site: hostnameOf(tab.url),
    timestamp: now,
    metrics: { secondsSinceLastActivation, recentTabCount }
  });

  if (recentTabCount >= 3) {
    await evaluateEvent({
      event: "rapid_context_switch",
      tabId,
      site: hostnameOf(tab.url),
      timestamp: now,
      metrics: { recentTabCount, secondsSinceLastActivation }
    });
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab?.url) {
    rememberTab(tabId, { pageStartedAt: Date.now(), site: hostnameOf(tab.url) });
  }
});

// --- Event evaluation --------------------------------------------------------

async function handleBehaviorEvent(payload, tab) {
  if (!tab?.id || !payload?.event) {
    return { ok: false, reason: "missing event or tab" };
  }
  // Derive the site host from the tab we already have permission for —
  // the content script never sends the full URL or page title.
  const site = hostnameOf(tab.url) || payload.site || "";
  rememberTab(tab.id, { site, lastEventAt: payload.timestamp || Date.now() });

  return evaluateEvent({ ...payload, tabId: tab.id, site });
}

async function evaluateEvent(eventPayload) {
  const settings = await getSettings();
  if (!settings.consentGiven) return { ok: true, narrated: false, reason: "no_consent" };
  if (!settings.enabled) return { ok: true, narrated: false, reason: "disabled" };

  const state = getTabState(eventPayload.tabId);
  state.sessionStartedAt = sessionState.startedAt;

  const ruleMatch = globalThis.RuleEngine.match(eventPayload, state, settings);
  if (!ruleMatch) return { ok: true, narrated: false };

  const now = Date.now();
  const cooldowns = globalThis.RuleEngine.getCooldowns(ruleMatch, settings);
  const globalCooldownMs = cooldowns.globalCooldownSeconds * 1000;
  const eventCooldownMs = cooldowns.eventCooldownSeconds * 1000;
  const lastNarratedAt = state.lastNarratedAtByRule[ruleMatch.id] || 0;

  if (now - narrationState.lastSpokenAt < globalCooldownMs) {
    return { ok: true, narrated: false, reason: "global_cooldown" };
  }
  if (now - lastNarratedAt < eventCooldownMs) {
    return { ok: true, narrated: false, reason: "event_cooldown" };
  }

  const narration = await globalThis.Narrator.create(ruleMatch, eventPayload, state, settings);

  narrationState.lastSpokenAt = now;
  state.lastNarratedAtByRule[ruleMatch.id] = now;
  state.lastNarration = narration.text;
  sessionState.narrationCount++;

  if (settings.voiceEnabled) {
    await sendSpeech(eventPayload.tabId, narration);
  }

  await incrementDailyStat(eventPayload.event);

  // Minimized history: store only the spoken line + site host, never full URL/title.
  await chrome.storage.local.set({
    lastNarration: {
      text: narration.text,
      personality: narration.personality,
      event: narration.event,
      ruleId: ruleMatch.id,
      site: eventPayload.site || "",
      createdAt: now
    }
  });

  return { ok: true, narrated: true, narration };
}

async function handleTestNarration(payload) {
  const settings = await getSettings();
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });

  const testEvent = payload?.event || "overfocus";
  const fakePayload = {
    event: testEvent,
    tabId: activeTab?.id || 0,
    site: payload?.site || "example.com",
    timestamp: Date.now(),
    metrics: {
      pageSeconds: 300,
      idleSeconds: 60,
      scrollSessionSeconds: 120,
      siteCategory: "other"
    }
  };

  const fakeRule = { id: testEvent, event: testEvent, severity: "gentle" };
  const fakeState = { sessionStartedAt: sessionState.startedAt, lastNarratedAtByRule: {} };

  const narration = await globalThis.Narrator.create(fakeRule, fakePayload, fakeState, settings);

  if (settings.voiceEnabled && activeTab?.id) {
    // The test button should work even on sites the user hasn't enabled. We hold
    // `activeTab` (the user just opened the popup), so inject the narrator into
    // the active tab on demand and speak — without needing a persistent grant.
    const spoke = await speakViaActiveTab(activeTab, narration);
    if (!spoke) await sendSpeech(activeTab.id, narration);
  }
  return { ok: true, narration };
}

// One-shot speak in the active tab using the activeTab grant (no allowlist
// needed). Fails gracefully on restricted pages (chrome://, the Web Store).
async function speakViaActiveTab(tab, narration) {
  if (!tab?.id) return false;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["narrator.js"] });
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (text, options) => globalThis.Narrator?.speak(text, options),
      args: [narration.text, narration.speechOptions]
    });
    return true;
  } catch {
    return false;
  }
}

// --- Settings / stats --------------------------------------------------------

async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

async function saveSettings(nextSettings) {
  const settings = { ...DEFAULT_SETTINGS, ...(nextSettings || {}) };
  await chrome.storage.local.set({ settings });
  // Consent or master-enable changes can flip monitoring on/off.
  await syncRegistrations();
  return settings;
}

async function getStats() {
  const today = getTodayKey();
  const { dailyStats } = await chrome.storage.local.get("dailyStats");
  const todayStats = dailyStats?.[today] || {};
  return {
    today: todayStats,
    sessionMinutes: Math.round((Date.now() - sessionState.startedAt) / 60000),
    sessionNarrations: sessionState.narrationCount
  };
}

async function initDailyStats() {
  const today = getTodayKey();
  const { dailyStats } = await chrome.storage.local.get("dailyStats");
  const stats = dailyStats || {};
  if (!stats[today]) stats[today] = { total: 0 };
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  for (const key of Object.keys(stats)) {
    if (new Date(key).getTime() < weekAgo) delete stats[key];
  }
  await chrome.storage.local.set({ dailyStats: stats });
}

async function incrementDailyStat(event) {
  const today = getTodayKey();
  const { dailyStats } = await chrome.storage.local.get("dailyStats");
  const stats = dailyStats || {};
  if (!stats[today]) stats[today] = { total: 0 };
  stats[today].total = (stats[today].total || 0) + 1;
  stats[today][event] = (stats[today][event] || 0) + 1;
  await chrome.storage.local.set({ dailyStats: stats });
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

// --- Helpers -----------------------------------------------------------------

function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function rememberTab(tabId, patch) {
  const state = getTabState(tabId);
  Object.assign(state, patch);
  tabState.set(tabId, state);
  return state;
}

function getTabState(tabId) {
  if (!tabState.has(tabId)) {
    tabState.set(tabId, {
      pageStartedAt: Date.now(),
      lastActivatedAt: Date.now(),
      lastBlurAt: null,
      lastEventAt: null,
      lastNarratedAtByRule: {},
      lastNarration: "",
      sessionStartedAt: sessionState.startedAt
    });
  }
  return tabState.get(tabId);
}

async function sendSpeech(tabId, narration) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "speak",
      payload: { text: narration.text, options: narration.speechOptions }
    });
  } catch {
    // Restricted pages cannot receive content-script messages.
  }
}

async function safeGetTab(tabId) {
  try {
    return await chrome.tabs.get(tabId);
  } catch {
    return null;
  }
}
