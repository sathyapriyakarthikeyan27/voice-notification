# Personal AI Narrator Chrome Extension

A Manifest V3 Chrome extension that watches browsing behavior and speaks short,
personality-driven narration about your habits.

It is **local-first and privacy-first**:

- With no configuration it runs entirely on-device using built-in message
  templates and the browser's Web Speech API — no backend, no API key.
- It runs **only on sites you explicitly enable**, one at a time. It requests no
  broad "all sites" access and holds no API keys.
- It never reads page content and never collects page URLs or titles.

One optional upgrade can be enabled from the popup: a **local AI backend** that
generates richer narration text (and, optionally, premium ElevenLabs voice). Any
provider API keys live on that backend — never in the extension. If the backend
is off or unreachable, the extension falls back to local templates and the
browser voice.

See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md) for the full data and
security model.

## Repo Structure

```text
/voice-notification
  ├── manifest.json   # MV3 manifest (service worker, no static content scripts)
  ├── background.js   # service worker: consent, per-site allowlist, decisions, stats
  ├── content.js      # per-page behavior detection (idle, scroll, focus, etc.)
  ├── narrator.js     # message generation (backend) + TTS (backend proxy / Web Speech)
  ├── rules.js        # rule engine, frequency profiles, personalities (shared)
  ├── popup.html      # popup UI (consent, sites, settings)
  ├── popup.js        # popup logic
  ├── styles.css      # popup styles
  ├── PRIVACY.md      # privacy policy
  ├── SECURITY.md     # security design + publish checklist
  ├── backend/        # optional FastAPI + Qdrant RAG/TTS backend
  ├── CLAUDE.md       # guidance for Claude Code
  └── README.md
```

## Setup

1. Open Chrome and go to `chrome://extensions`.
2. Enable Developer mode.
3. Click **Load unpacked** and select this project folder.
4. Open the popup and accept the one-time **consent notice**.
5. On a normal `https://` page, open the popup and click **Enable on this site**,
   accept Chrome's permission prompt, then **reload the page**.

Chrome does not run content scripts on internal pages like `chrome://extensions`
or the Chrome Web Store, so those sites cannot be enabled.

## Permission model (consent + per-site allowlist)

This extension does **not** declare `<all_urls>` access or the `tabs`
permission. Instead:

- Manifest permissions are only `storage`, `scripting`, and `activeTab`, plus
  `optional_host_permissions` for `*://*/*` (requested per site, on demand).
- "Enable on this site" calls `chrome.permissions.request` from a user gesture to
  grant access to **just that origin**, then `background.js` registers the
  content script for it via `chrome.scripting.registerContentScripts`.
- "Disable" (or removing the site, or revoking the permission in Chrome settings)
  unregisters the script and drops the origin. `background.js` re-syncs
  registrations on startup and whenever the allowlist or consent changes.
- Nothing runs until **consent is given AND** at least one site is enabled.

## What It Tracks

`content.js` runs a 5-second timer loop plus DOM listeners and reports behavior
events to the service worker — but only on enabled sites:

- **Idle time** with no mouse, keyboard, touch, or pointer activity.
- **Long scroll sessions** (continuous scrolling on one page).
- **Time spent on the same page.**
- **Deep work** — sustained active typing on a productive/learning site with no
  video playing.
- **Tab activity** — tab switches, and rapid switching between many tabs
  (only across enabled sites).
- **Late-night browsing** (midnight–4 AM).

Default triggers:

- `idle_stuck`: idle for 120 seconds.
- `doomscroll`: continuous scroll session for 300 seconds.
- `overfocus`: same page for 600 seconds.
- `tab_switch`: returning to a tab after enough time has passed.
- `deep_work`: 10 continuous minutes of active, productive work (positive reinforcement).
- `rapid_context_switch`: 3+ distinct tabs activated within a minute.
- `late_night`: browsing between midnight and 4 AM.

Sites are classified into categories (`social`, `news`, `entertainment`,
`productivity`, `learning`, `other`) by hostname; the category drives deep-work
detection and adds light context to messages.

### What leaves the page

For each event, `content.js` sends the service worker only:

- the **event type** (e.g. `doomscroll`),
- a coarse **site category**, and
- **timing numbers** (idle seconds, page seconds, scroll-session seconds, etc.).

It does **not** send the page URL, the page title, clicked-element text, or any
page content. If narration needs the site host (e.g. `youtube.com`), the service
worker derives it from the tab it already has permission for.

## Popup Controls

- Toggle extension ON/OFF (Active).
- **Sites**: enable/disable monitoring on the current site; see and remove
  enabled sites.
- Toggle speech ON/OFF (Speak aloud).
- Choose personality: `coach`, `savage`, `calm`, or `friend`.
- Choose frequency: `low`, `medium`, or `high`.
- Set idle, scroll, page-focus, and global cooldown thresholds.
- Choose a browser (Web Speech) voice; adjust pitch and rate.
- **AI backend** (collapsible): enable, backend URL, language (English, Tamil,
  Telugu, Hindi), and a **Premium voice (via backend)** toggle.
- **Test voice**: fires a synthetic `overfocus` narration on the active tab,
  bypassing all timers and cooldowns. It uses the `activeTab` grant, so it works
  even on sites you have not enabled (except restricted pages).

The popup also shows narrations-today, session length, and the last thing said.

## Cooldown And Anti-Spam

Anti-spam is handled in `background.js` and `rules.js`. Every event flows through
`evaluateEvent()`, which applies two cooldown layers:

- **Global cooldown** prevents the whole extension from speaking too often
  (`narrationState.lastSpokenAt`).
- **Per-event cooldown** prevents one trigger from repeating too frequently
  (`state.lastNarratedAtByRule`, tracked per tab).

Both are scaled by the selected frequency profile in
`RuleEngine.frequencyProfiles`. Scroll events are sampled in `content.js` (one
per ~10 seconds). `Narrator.speak()` calls `speechSynthesis.cancel()` before
speaking, which prevents overlapping narration.

## Customize Rules

Edit `rules.js`. Each rule maps a browser event to narration behavior:

```js
idle_stuck: {
  event: "idle_stuck",
  severity: "gentle",
  minEventGapSeconds: 90
}
```

Some rules add extra gates (`tab_switch` has `minSecondsSinceActivation`,
`rapid_context_switch` has `minRecentTabs`, `late_night` has `startHour`/`endHour`).

Adjust `minEventGapSeconds` per event, or the frequency profiles:

```js
frequencyProfiles: {
  low: { globalCooldownSeconds: 120, eventMultiplier: 2 },
  medium: { globalCooldownSeconds: 60, eventMultiplier: 1 },
  high: { globalCooldownSeconds: 20, eventMultiplier: 0.5 }
}
```

## Add Personalities

Personalities also live in `rules.js`. Add an entry to `personalities` with a
message array for **every** event key (`idle_stuck`, `doomscroll`, `overfocus`,
`tab_switch`, `deep_work`, `rapid_context_switch`, `late_night`):

```js
focused: {
  label: "Focused",
  tone: "Brief and practical.",
  voice: { rate: 1, pitch: 1 },
  messages: {
    idle_stuck: ["Next action?"],
    doomscroll: ["Stop the scroll. Pick the task."],
    overfocus: ["Still useful?"],
    tab_switch: ["New tab. Same goal."],
    deep_work: ["Good momentum. Keep going."],
    rapid_context_switch: ["Too many tabs. Pick one."],
    late_night: ["It is late. Wrap up."]
  }
}
```

Then add it to the dropdown in `popup.html`:

```html
<option value="focused">Focused</option>
```

Message templates support `{site}`, `{idleMinutes}`, `{pageMinutes}`, and
`{scrollMinutes}` placeholders, filled in by `fillTemplate()` in `narrator.js`.

## Optional AI backend

A separate local backend (in `backend/`) supplies richer narration drawn from a
curated multilingual meme/movie-dialogue corpus (English, Tamil, Telugu, Hindi)
using retrieval-augmented generation, and can proxy premium ElevenLabs TTS.

When **AI backend** is enabled in the popup, `narrator.js` POSTs the behavior
event + minimized context (event, site host, coarse category, timing) + selected
language to `${ragEndpoint}/narrate`. The backend embeds a situation query, does
a language-filtered vector search over the corpus, and (if a key is configured
server-side) has Claude ground a short spoken line on the retrieved memes —
falling back to the top meme verbatim with no key. If **Premium voice** is on,
`narrator.js` POSTs the text to `${ragEndpoint}/tts` and plays the returned
audio; otherwise it uses the browser's Web Speech voice.

Crucially, **all API keys live on the backend**, never in the extension. See
[backend/README.md](backend/README.md) for setup (FastAPI + Qdrant + embeddings,
locked CORS, rate/size limits, optional ElevenLabs proxy).

## A Note On API Keys

The extension stores **no API keys**. Text generation and premium voice are
handled by the backend you run, which holds any provider keys in its server-side
`.env`. The extension only ever talks to the backend URL you configure (your own
machine by default).

## Fast Testing Settings

Use these popup values while testing:

- Idle seconds: `15`
- Scroll seconds: `30`
- Page focus seconds: `60`
- Cooldown seconds: `10`
- Frequency: `High`

After changing extension files, click **Reload** on the extension card in
`chrome://extensions`, then refresh the page you are testing. Both steps are
required — and a newly enabled site only starts monitoring after a reload,
because the content script is injected at navigation time.
