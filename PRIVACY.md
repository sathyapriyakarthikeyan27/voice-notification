# Privacy Policy — Personal AI Narrator

_Last updated: 2026-06-16_

Personal AI Narrator ("the extension") is a browser extension that speaks short,
personality-driven narration about your browsing behavior. This policy explains
exactly what it does and does not collect. Plain language, no surprises.

## The short version

- The extension runs **only on websites you explicitly enable**, one at a time.
- It does **not** read the content of any page.
- It does **not** collect your page URLs, page titles, form inputs, or clicks
  content.
- It works **fully offline** with no account, no key, and no server.
- Nothing is sold, shared, or used for advertising.

## What is processed, and where

| Data | Purpose | Leaves your device? |
|------|---------|---------------------|
| Behavior signals (idle time, scroll duration, time on page, tab switches) | Decide when to narrate | No, unless you enable the optional backend |
| Coarse site category (e.g. "social", "news") | Tailor the narration | Only to your own backend, if enabled |
| Site hostname (e.g. `youtube.com`) of an **enabled** site | Tailor the narration | Only to your own backend, if enabled |
| Narration counts per day, last spoken line | Show stats in the popup | No — stored locally, pruned after 7 days |

The extension never collects full URLs, page titles, page text, keystroke
content, passwords, or form data.

## Permissions and why

- **Per-site host access (optional, requested on demand):** granted only when
  you click "Enable on this site." The extension can run on that one site until
  you disable it. It requests no broad "all sites" access.
- **`storage`:** save your settings and local stats on your device.
- **`scripting`:** inject the monitoring script into sites you enabled.
- **`activeTab`:** read the current tab's address in the popup so it can show
  "Enable on this site."

## Optional backend (off by default)

If you turn on the AI backend, the extension sends the **behavior event type,
coarse site category, site hostname, and timing numbers** to the backend URL you
configure (by default your own machine, `http://localhost:8000`). It does not
send page content, full URLs, or titles. Any third-party API keys (e.g. Claude,
ElevenLabs) live **on that backend**, never in the extension.

If you point the backend at a remote server you control, that server's operator
(you) is responsible for handling the data per this policy.

## Your controls

- Disable any site at any time from the popup ("Sites" → remove).
- Turn the whole extension off with the "Active" toggle.
- Uninstalling removes all locally stored data.

## Data retention

Local stats are pruned automatically after 7 days. The extension keeps only the
single most recent narration line for display.

## Contact

This is a personal project. Questions: sathyapriyakarthikeyan27@gmail.com
