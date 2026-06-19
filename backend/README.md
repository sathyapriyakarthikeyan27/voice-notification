# Meme RAG Narrator — Backend

A small FastAPI + Qdrant RAG service that supplies the Chrome extension with
narration lines drawn from a curated multilingual meme/dialogue corpus
(English, Tamil, Telugu, Hindi).

## Pipeline

```
POST /narrate {event, language, personality, context}
  → query.build_query()      event + context → natural-language situation query
  → embeddings.embed_query()  multilingual MiniLM (fastembed, ONNX, CPU)
  → store.search()            Qdrant dense search, filtered by language
  → generate.generate()       Claude grounds ONE spoken line on the top memes
  → {text, meme, retrieved[], grounded}
```

Generation degrades gracefully: with no `ANTHROPIC_API_KEY` it returns the
top-retrieved meme verbatim, so retrieval is demonstrable without a key.

## Setup (run from this `backend/` folder)

```powershell
# 1. Python deps (Python 3.9+; py launcher on Windows)
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 2. Config
copy .env.example .env        # then edit: add ANTHROPIC_API_KEY (optional)

# 3. Vector DB
docker compose up -d          # Qdrant at http://localhost:6333/dashboard

# 4. Embed + index the corpus (first run downloads the embedding model)
py scripts/ingest.py

# 5. Serve
py -m uvicorn app:app --reload --port 8000
```

## Try it

```powershell
curl http://localhost:8000/health

curl -X POST http://localhost:8000/narrate `
  -H "content-type: application/json" `
  -d '{\"event\":\"doomscroll\",\"language\":\"ta\",\"personality\":\"savage\",\"context\":{\"site\":\"youtube.com\",\"siteCategory\":\"entertainment\",\"scrollSessionSeconds\":420,\"hourOfDay\":1}}'
```

Inspect `retrieved[]` in the response to see which memes the query matched and
their scores — useful for judging retrieval quality.

## Optional: premium voice (ElevenLabs)

By default the extension speaks with the browser's built-in voice — free, no key,
works offline. That's also what a published build should ship, so it never
depends on a paid key. ElevenLabs is a **purely optional** upgrade for better
(and multilingual, e.g. Tamil) speech, and the key lives **only here on the
backend** — never in the extension.

To turn it on for local testing:

```powershell
# 1. Get a key from elevenlabs.io (free tier works for testing) and set it:
#    in backend/.env
ELEVENLABS_API_KEY=your_key_here
# Optional: pick a voice and model
ELEVENLABS_VOICE_ID=EXAVITQu4vr4xnSDxMaL   # Rachel (default)
ELEVENLABS_MODEL=eleven_turbo_v2_5

# 2. Restart the server so it picks up the key
py -m uvicorn app:app --reload --port 8000
```

Then in the extension popup → **AI backend**: tick **Premium voice (via
backend)**. The popup pings `/health` and tells you whether the backend actually
has a voice key, so you get clear feedback instead of a silent fallback.

How it degrades:

- No key set → `/tts` returns `503` → the extension **falls back to the browser
  voice** automatically. Nothing breaks.
- `GET /health` reports `"tts": true|false` so you can confirm availability.
- `/tts` caps text length (`TTS_MAX_CHARS`) to bound cost/abuse.

Verify it end-to-end with the popup's **Test voice** button while **Premium
voice** is on — the audio will come from the backend. Turn the key off (or stop
the server) and Test voice again to confirm the browser-voice fallback.

> Note for publishing: don't ship a single shared ElevenLabs key in a public
> build — you'd pay for every user's speech. Either keep premium voice as a
> bring-your-own-backend feature, or budget for a paid commercial plan.

## Corpus & data loading

`data/memes.jsonl` is the **source of truth** — one JSON object per line (see
`rag/schema.py:Meme`). The Qdrant collection is a **derived index** rebuilt from
it; you never edit Qdrant directly, you edit the JSONL and re-sync.

Each meme's Qdrant point ID is derived deterministically from its stable `id`
(`store.point_id` → UUID5), so re-ingesting overwrites rather than duplicates.
That makes upserts idempotent and incremental:

```powershell
py scripts/ingest.py            # incremental: add new / overwrite changed memes
py scripts/ingest.py --sync     # also delete index entries removed from the JSONL
py scripts/ingest.py --rebuild  # drop & rebuild from scratch (after a model change)
```

To add memes: append lines to `memes.jsonl` (unique `id`s), then
`py scripts/ingest.py` — it reports `added / updated / pruned` counts. Use
`--sync` if you also deleted lines. Use `--rebuild` only when you change
`EMBEDDING_MODEL` (vector size changes, so the whole index must be regenerated;
`ingest.py` will refuse a plain run on a dimension mismatch).

The embedding document combines the native line + English gloss + situation tags,
so a query in any language can retrieve a meme in any language by meaning.

> In production this is the same shape, just automated: the source of truth is a
> real DB/object store, and the upsert runs as a batch job or is triggered per-row
> on change (queue/CDC) instead of by hand. The index stays disposable and
> rebuildable.

## Config (`.env`)

| var | default | purpose |
|-----|---------|---------|
| `ANTHROPIC_API_KEY` | — | enables Claude generation (optional) |
| `CLAUDE_MODEL` | `claude-haiku-4-5-20251001` | generation model |
| `QDRANT_URL` | `http://localhost:6333` | vector DB |
| `QDRANT_COLLECTION` | `memes` | collection name |
| `EMBEDDING_MODEL` | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | any fastembed multilingual model |
| `TOP_K` | `5` | memes retrieved before generation |

## Phase 2 (later)

The `query` / `store` / `generate` split is designed so these slot in without
rewrites: hybrid dense+sparse search (add a sparse model such as BGE-m3 / SPLADE), a reranker
(`bge-reranker-v2-m3`), LLM query expansion, and a `scripts/eval.py` LLM-judge
harness.
