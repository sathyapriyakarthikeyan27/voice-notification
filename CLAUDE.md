# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"Personal AI Narrator" — a Manifest V3 Chrome extension (no build step, no bundler, no
dependencies) that watches browsing behavior and speaks short, personality-driven
narration. Plain ES files loaded directly by Chrome.

As of **v0.3.0** it is privacy-first: it requests **no `<all_urls>` and no `tabs`
permission**, runs **only on sites the user explicitly enables** (consent gate +
per-site allowlist), never sends page URLs/titles/content off the page, and holds **no
API keys** (all generation/TTS is proxied by the optional backend). See `PRIVACY.md` and
`SECURITY.md` for the full model.

## Develop / run / test

There is no build, lint, or test tooling. To run:

1. `chrome://extensions` → enable Developer mode → **Load unpacked** → select this folder.
2. In the popup, accept the **consent notice**. Then on a normal `https://` page, popup →
   **Enable on this site** → accept Chrome's permission prompt → **reload the page**.
   (Content scripts are registered dynamically per enabled origin, so a freshly enabled
   site only starts monitoring after a reload. Chrome never injects on `chrome://*` or the
   Web Store.)
3. After editing any file, click **Reload** on the extension card, then **refresh the
   page under test**.

Manual testing shortcut: the popup's **Test voice** button (`test_narration` message)
fires a synthetic `overfocus` narration on the active tab, bypassing all timers and
cooldowns. It injects the narrator via the `activeTab` grant (`speakViaActiveTab` in
`background.js`), so it works on any normal page even if that site isn't enabled. For
real-trigger testing, enable a site and set low thresholds (idle 15s, scroll 30s, cooldown
10s, frequency High).

Debugging: inspect the service worker via the "service worker" link on the extension
card; content-script logs appear in the page's own DevTools console.

## Architecture: the event → narration pipeline

Behavior flows in one direction across three contexts that communicate only via
`chrome.runtime` messages and `chrome.storage.local`:

```
content.js (per page, detects)  →  background.js (decides)  →  narrator.js (speaks, in page)
```

1. **`content.js`** (content script, injected only into enabled origins) runs a 5s
   `checkTimers()` loop plus DOM listeners. It detects raw behavior locally (idle, scroll
   session, time-on-page, deep-work, late-night) and posts `{type: "behavior_event",
   payload}` messages. **Data minimization:** the payload contains only the event type, a
   coarse `siteCategory`, and timing metrics — never the page URL, title, or clicked-element
   text. Scroll events are sampled here (one per 10s). It refreshes its threshold settings
   via a `chrome.storage.onChanged` listener.

2. **`background.js`** (service worker) is the decision center and the consent/permission
   authority:
   - **Consent + allowlist:** `enableSite`/`disableSite` manage an `allowlist` in storage;
     `syncRegistrations()` reconciles dynamically-registered content scripts
     (`chrome.scripting.registerContentScripts`) with the allowlist, but only for origins
     whose host permission is still granted. It runs on `onInstalled`, `onStartup`,
     settings save, and `permissions.onRemoved`. Nothing is monitored unless
     `consentGiven` is true.
   - **Decisions:** `evaluateEvent()` is the single chokepoint every event passes through:
     it gates on consent/enabled, runs the rule engine, enforces cooldowns, asks the
     narrator to build text, then sends `{type: "speak"}` to the originating tab.
   - **Tab lifecycle:** `onActivated`/`onUpdated` synthesize `tab_switch` and
     `rapid_context_switch`. Without the `tabs` permission, `tab.url` is only present for
     enabled origins, so these only fire on enabled sites (events with no url are skipped).
   - **State:** persisted settings, `allowlist`, `dailyStats`, and a minimized
     `lastNarration` (spoken line + site host only). Per-tab runtime state lives in the
     in-memory `tabState` Map (lost on worker restart).

3. **`rules.js`** (`globalThis.RuleEngine` + `globalThis.Personalities`) is pure data +
   matching logic, shared by both the worker (`importScripts`) and the content script
   (listed in `CONTENT_SCRIPTS` and injected via dynamic registration). `RuleEngine.match()`
   validates an event against its rule (gates like `minSecondsSinceActivation`,
   `minRecentTabs`, late-night hour window). `getCooldowns()` combines a per-event
   `minEventGapSeconds` with the selected **frequency profile** (`low`/`medium`/`high`).
   Cooldown enforcement is two-layer: a global gate (`narrationState.lastSpokenAt`) AND a
   per-rule-per-tab gate (`state.lastNarratedAtByRule`).

4. **`narrator.js`** (`globalThis.Narrator`) builds the message and does TTS. `create()`
   tries backend generation first, then falls back to a random local template from the
   personality. `buildContext()` produces the minimized context (event, `site` host,
   `siteCategory`, timings — no URL/title). `fillTemplate()` substitutes `{site}`,
   `{idleMinutes}`, etc. `speak()` runs **in the content-script context** (needs
   `window.Audio` / `speechSynthesis`) and always calls `speechSynthesis.cancel()` first.

### Generation + TTS: backend or fully local (all optional, off by default)

There are **no API keys in the extension**. `Narrator.generateMessage` only calls the
**backend** (`generateRagMessage` → `POST {ragEndpoint}/narrate`, when `ragEnabled`);
`create()` falls back to local personality templates when it returns null. Independently,
`speak()` tries the **backend TTS proxy** (`speakWithBackendTTS` → `POST {ragEndpoint}/tts`,
when `ttsViaBackend`) and falls back to the Web Speech API (`speakBrowser`, which picks a
voice matching `settings.language`). So both *text* and *voice* degrade gracefully to
fully-local behavior — functional with zero keys and no backend. Any provider keys (Claude,
ElevenLabs) live **server-side in the backend**, never on the client.

### The backend (`backend/`)

A separate FastAPI + Qdrant service (see `backend/README.md`) that supplies multilingual
meme/dialogue narration via RAG and optionally proxies ElevenLabs TTS. The extension stays
thin: it POSTs `{event, language, personality, context}` to `/narrate` (the `context` shape
matches `narrator.js` `buildContext()`), and the backend runs the pipeline —
`query.build_query()` → `embeddings` (fastembed) → `store.search()` (language-filtered
Qdrant) → `generate.generate()` (Claude grounds one line on the retrieved memes, or returns
the top meme verbatim if no key). `/tts` (`rag/tts.py`) proxies ElevenLabs with the
server-side key. The corpus is `backend/data/memes.jsonl`; re-run `scripts/ingest.py` after
editing it. Qdrant runs via `docker compose up -d`, or set `QDRANT_PATH` for embedded
on-disk mode (no Docker). **Security:** CORS is locked (`config.ALLOWED_ORIGINS`; default =
extension origins only, no websites), with per-IP rate limiting and a request-body size cap
(middleware in `app.py`). Bind to `127.0.0.1` only. This is a learning project — Phase 2
(hybrid search, reranking, query expansion, eval) slots into the `query`/`store`/`generate`
split. See the approved plan at `~/.claude/plans/i-want-to-create-greedy-frog.md`.

## Where to make common changes

- **Add/tune a trigger:** detection in `content.js` (`checkTimers` or a DOM listener) →
  add a rule entry in `rules.js` `NarrationRules` → add message arrays under every
  personality in `rules.js` → (if using the backend) add a phrasing branch in
  `backend/rag/query.py` `build_query()`. A trigger missing from the detection or rules
  layers silently produces no/empty narration.
- **Add a personality:** add an entry to `personalities` in `rules.js` (must include a
  message array for *every* event key) and add an `<option>` in `popup.html`.
- **Add a setting:** add to `DEFAULT_SETTINGS` in `background.js`, add the input to
  `popup.html`, and add its id to `SETTINGS_FIELDS` in `popup.js` (the popup reads/writes
  fields generically by that list). Note `consentGiven` and the `allowlist` are managed by
  dedicated flows, **not** through `SETTINGS_FIELDS`.

## Gotchas

- **No static content scripts.** The manifest declares none; `background.js` registers them
  per enabled origin via `chrome.scripting.registerContentScripts`. If monitoring "doesn't
  run," check: consent given? site enabled (allowlist)? host permission still granted? page
  reloaded after enabling? `CONTENT_SCRIPTS` order matters (narrator first, content second).
- **No keys on the client.** The extension stores no API keys and makes no direct calls to
  Anthropic/ElevenLabs — everything goes through the backend URL. Don't reintroduce
  client-side keys; put secrets in the backend `.env` instead.
- **Minimized data is load-bearing for privacy.** `content.js` deliberately omits URL/title/
  page content from `behavior_event`; `background.js` derives the site host from the tab it
  already has permission for. Don't add page content to these payloads.
- `content.js` and `narrator.js` share the page's global scope (narrator injected first).
  `rules.js` is loaded in *both* the worker (`importScripts`) and the page (dynamic
  registration). Anything attached to `globalThis` is what the others rely on.
