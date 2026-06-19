# Security notes

How this extension is hardened, and the trade-offs that remain. Read this before
publishing or changing the data flow.

## Design principles

1. **Least privilege.** No `<all_urls>` access and no `tabs` permission. The
   extension requests host access **per site, on demand**, via
   `chrome.permissions.request` from a user gesture, and injects its content
   script dynamically (`chrome.scripting.registerContentScripts`) only for those
   origins.
2. **Consent first.** Nothing is monitored until the user accepts the consent
   notice *and* enables a specific site. Both are stored and re-checked on every
   event and on startup.
3. **Data minimization.** The content script sends only an event type, a coarse
   site category, and timing numbers. It never sends the page URL, page title,
   or any page content. The clicked-element text capture was removed entirely.
4. **No secrets on the client.** The extension holds no API keys. Text
   generation and premium TTS are proxied by a backend you run; keys live there.

## Backend

- **CORS is locked.** With `ALLOWED_ORIGINS` set, only those exact origins may
  call it. Unset, it allows browser-extension origins only — never websites.
- **Body size + rate limits.** Oversized bodies are rejected (413); requests are
  rate-limited per IP (429).
- **Bind to localhost.** Uvicorn defaults to `127.0.0.1`. Do **not** bind to
  `0.0.0.0` or expose it publicly without putting authentication in front.

## Residual risks (be honest about these)

- **A local attacker / malware running as your OS user** can read extension
  storage and any backend `.env`. No browser extension can prevent this; it is
  true of all client software. Keep your machine trusted.
- **Embedded Qdrant** is a local file with no auth — fine for single-user local
  use; not a multi-tenant store.
- "100% secure" is not a property any software has. This design reduces the
  attack surface and the blast radius; it does not make compromise impossible.

## Before publishing to the Chrome Web Store

- [ ] Set `ALLOWED_ORIGINS` to your published extension id.
- [ ] Host `PRIVACY.md` at a public URL and link it in the store listing.
- [ ] Fill the store "Data usage" disclosures to match `PRIVACY.md`.
- [ ] Justify each permission in the listing (host access = "run only on sites
      the user enables"; `scripting`, `activeTab`, `storage`).
- [ ] Re-test the consent + per-site enable flow on a clean profile.
