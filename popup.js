const SETTINGS_FIELDS = [
  "enabled",
  "voiceEnabled",
  "personality",
  "frequency",
  "idleThresholdSeconds",
  "doomscrollThresholdSeconds",
  "overfocusThresholdSeconds",
  "globalCooldownSeconds",
  "voiceName",
  "pitch",
  "rate",
  "language",
  "ragEnabled",
  "ragEndpoint",
  "ttsViaBackend"
];

let currentOrigin = null; // origin pattern of the active tab, if http(s)

document.addEventListener("DOMContentLoaded", async () => {
  const [settingsResp, storageData, statsResp] = await Promise.all([
    chrome.runtime.sendMessage({ type: "get_settings" }),
    chrome.storage.local.get("lastNarration"),
    chrome.runtime.sendMessage({ type: "get_stats" }).catch(() => null)
  ]);

  const settings = settingsResp?.settings || {};

  populateVoices(settings.voiceName);
  if (speechSynthesis.onvoiceschanged !== undefined) {
    speechSynthesis.onvoiceschanged = () => populateVoices(settings.voiceName);
  }

  applySettings(settings);
  renderLastNarration(storageData.lastNarration);
  renderStats(statsResp?.stats);
  updateBadges(settings);
  applyConsentState(settings.consentGiven);

  await initSiteControls();
  await renderAllowlist();

  document.getElementById("save").addEventListener("click", saveSettings);
  document.getElementById("testBtn").addEventListener("click", testNarration);
  document.getElementById("consentAccept").addEventListener("click", acceptConsent);
  document.getElementById("enableSiteBtn").addEventListener("click", enableCurrentSite);
  document.getElementById("disableSiteBtn").addEventListener("click", disableCurrentSite);

  document.getElementById("ragEnabled")?.addEventListener("change", (e) => {
    setBadge("ragBadge", e.target.checked);
  });

  // Premium-voice availability feedback (does the backend actually have a key?)
  document.getElementById("ttsViaBackend")?.addEventListener("change", updateTtsStatus);
  document.getElementById("ragEndpoint")?.addEventListener("blur", updateTtsStatus);
  updateTtsStatus();
});

// Pings the configured backend's /health and tells the user whether premium
// voice will actually work, so they get clear feedback while testing instead of
// a silent fallback to the browser voice.
async function updateTtsStatus() {
  const el = document.getElementById("ttsStatus");
  if (!el) return;
  const on = document.getElementById("ttsViaBackend")?.checked;
  const endpoint = document.getElementById("ragEndpoint")?.value?.trim();

  if (!on) { el.textContent = ""; return; }
  if (!endpoint) {
    el.textContent = "⚠ Set a backend URL above to use premium voice.";
    return;
  }

  el.textContent = "Checking backend…";
  try {
    const res = await fetch(`${endpoint.replace(/\/$/, "")}/health`);
    if (!res.ok) throw new Error("bad status");
    const health = await res.json();
    el.textContent = health.tts
      ? "✓ Premium voice ready (backend has a voice key)."
      : "⚠ Backend reachable, but no voice key set — it will use the browser voice.";
  } catch {
    el.textContent = "⚠ Backend unreachable — premium voice falls back to the browser voice.";
  }
}

// --- Consent -----------------------------------------------------------------

function applyConsentState(consentGiven) {
  document.getElementById("consentCard").hidden = Boolean(consentGiven);
  document.getElementById("mainUi").style.display = consentGiven ? "" : "none";
}

async function acceptConsent() {
  const current = (await chrome.runtime.sendMessage({ type: "get_settings" }))?.settings || {};
  const response = await chrome.runtime.sendMessage({
    type: "save_settings",
    settings: { ...current, consentGiven: true }
  });
  applyConsentState(response.settings.consentGiven);
  flashStatus("Thanks — now enable a site below.");
}

// --- Per-site allowlist ------------------------------------------------------

async function initSiteControls() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const label = document.getElementById("currentSite");
  currentOrigin = null;

  try {
    const url = new URL(tab?.url || "");
    if (url.protocol === "http:" || url.protocol === "https:") {
      currentOrigin = url.origin;
    }
  } catch {
    /* no usable url */
  }

  if (!currentOrigin) {
    label.textContent = "This page can't be monitored (not a normal website).";
    document.getElementById("enableSiteBtn").disabled = true;
    return;
  }

  label.textContent = currentOrigin;
  await refreshSiteButtons();
}

async function refreshSiteButtons() {
  const { allowlist } = await chrome.runtime.sendMessage({ type: "get_allowlist" });
  const enabled = (allowlist || []).some((e) => e.origin === currentOrigin);
  document.getElementById("enableSiteBtn").hidden = enabled;
  document.getElementById("disableSiteBtn").hidden = !enabled;
}

async function enableCurrentSite() {
  if (!currentOrigin) return;
  // Host permission must be requested from a user gesture (this click).
  const granted = await chrome.permissions.request({ origins: [`${currentOrigin}/*`] });
  if (!granted) {
    flashStatus("Permission declined.");
    return;
  }
  const res = await chrome.runtime.sendMessage({ type: "enable_site", origin: currentOrigin });
  if (res?.ok) {
    flashStatus("Enabled. Reload the page to start.");
    await refreshSiteButtons();
    await renderAllowlist();
  } else {
    flashStatus("Could not enable site.");
  }
}

async function disableCurrentSite() {
  if (!currentOrigin) return;
  await chrome.runtime.sendMessage({ type: "disable_site", origin: currentOrigin });
  flashStatus("Disabled here.");
  await refreshSiteButtons();
  await renderAllowlist();
}

async function renderAllowlist() {
  const { allowlist } = await chrome.runtime.sendMessage({ type: "get_allowlist" });
  const ul = document.getElementById("allowlist");
  ul.replaceChildren();

  if (!allowlist?.length) {
    const li = document.createElement("li");
    li.className = "hint";
    li.textContent = "No sites enabled yet.";
    ul.append(li);
    return;
  }

  for (const entry of allowlist) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = entry.origin.replace(/^https?:\/\//, "");
    const btn = document.createElement("button");
    btn.className = "btn-link";
    btn.textContent = "remove";
    btn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "disable_site", origin: entry.origin });
      await refreshSiteButtons();
      await renderAllowlist();
    });
    li.append(span, btn);
    ul.append(li);
  }
}

// --- Settings ----------------------------------------------------------------

function applySettings(settings) {
  for (const field of SETTINGS_FIELDS) {
    const input = document.getElementById(field);
    if (!input) continue;
    if (input.type === "checkbox") {
      input.checked = Boolean(settings[field]);
    } else {
      input.value = settings[field] ?? "";
    }
  }
}

async function saveSettings() {
  const current = (await chrome.runtime.sendMessage({ type: "get_settings" }))?.settings || {};
  const nextSettings = { ...current };

  for (const field of SETTINGS_FIELDS) {
    const input = document.getElementById(field);
    if (!input) continue;
    if (input.type === "checkbox") {
      nextSettings[field] = input.checked;
    } else if (input.type === "number") {
      nextSettings[field] = Number(input.value);
    } else {
      nextSettings[field] = input.value;
    }
  }

  const response = await chrome.runtime.sendMessage({
    type: "save_settings",
    settings: nextSettings
  });

  applySettings(response.settings);
  updateBadges(response.settings);
  flashStatus("Saved.");
}

async function testNarration() {
  const btn = document.getElementById("testBtn");
  btn.disabled = true;
  btn.textContent = "Generating…";

  try {
    const response = await chrome.runtime.sendMessage({
      type: "test_narration",
      payload: { event: "overfocus", site: "example.com" }
    });

    if (response?.narration?.text) {
      renderLastNarration({ ...response.narration, createdAt: Date.now() });
      flashStatus("Test played.");
    } else {
      flashStatus("Could not generate test.");
    }
  } catch {
    flashStatus("Error — check permissions.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Test voice";
  }
}

function populateVoices(preferred = "") {
  const select = document.getElementById("voiceName");
  if (!select) return;
  const current = select.value || preferred;
  const voices = speechSynthesis.getVoices();

  select.replaceChildren(new Option("Default", ""));
  for (const v of voices) {
    select.append(new Option(`${v.name} (${v.lang})`, v.name));
  }
  select.value = current;
}

function renderLastNarration(lastNarration) {
  const node = document.getElementById("lastNarration");
  if (!node) return;
  node.textContent = lastNarration?.text || "No narration yet.";
}

function renderStats(stats) {
  if (!stats) return;
  const total = stats.today?.total || 0;
  const mins = stats.sessionMinutes || 0;
  const narEl = document.getElementById("statNarrations");
  const sesEl = document.getElementById("statSession");
  if (narEl) narEl.textContent = `${total} narration${total !== 1 ? "s" : ""} today`;
  if (sesEl) sesEl.textContent = `${mins}m session`;
}

function updateBadges(settings) {
  setBadge("ragBadge", settings.ragEnabled);
}

function setBadge(id, active) {
  const el = document.getElementById(id);
  if (el) el.textContent = active ? "Active" : "";
}

function flashStatus(text) {
  const status = document.getElementById("status");
  if (!status) return;
  status.textContent = text;
  window.setTimeout(() => { status.textContent = ""; }, 1800);
}
