"""FastAPI backend for the meme RAG narrator.

Pipeline (POST /narrate): event+context -> semantic query -> embed -> vector
search (language-filtered) -> Claude grounds a spoken line on the retrieved
memes -> return it. Optional POST /tts proxies ElevenLabs so the voice key
stays server-side.

Run from backend/:  py -m uvicorn app:app --reload --port 8000

Security notes:
- CORS is locked down (see config.ALLOWED_ORIGINS). By default only browser
  extensions can call this; websites cannot.
- Request bodies are size-capped and requests are rate-limited per IP.
- Bind to 127.0.0.1 (uvicorn default). Do NOT expose on 0.0.0.0 without putting
  authentication in front of it.
"""
import time
from collections import defaultdict, deque

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from rag import config, embeddings, store, query, generate, tts
from rag.schema import NarrateRequest, NarrateResponse

app = FastAPI(title="Meme RAG Narrator", version="0.2.0")

# --- CORS --------------------------------------------------------------------
# If explicit origins are configured, pin to them. Otherwise allow any
# browser-extension origin (chrome-extension://…) but NO website origins, so a
# random page a user visits can't call this backend.
if config.ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.ALLOWED_ORIGINS,
        allow_methods=["POST", "GET", "OPTIONS"],
        allow_headers=["content-type"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^chrome-extension://[a-p]+$",
        allow_methods=["POST", "GET", "OPTIONS"],
        allow_headers=["content-type"],
    )


# --- Body-size + rate-limit guards -------------------------------------------
_hits: dict = defaultdict(deque)


@app.middleware("http")
async def guard(request: Request, call_next):
    # Reject oversized bodies up front (cheap header check).
    cl = request.headers.get("content-length")
    if cl is not None:
        try:
            if int(cl) > config.MAX_BODY_BYTES:
                return JSONResponse({"detail": "payload too large"}, status_code=413)
        except ValueError:
            return JSONResponse({"detail": "bad content-length"}, status_code=400)

    # Simple sliding-window per-IP rate limit.
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    window = _hits[ip]
    while window and window[0] <= now - 60:
        window.popleft()
    if len(window) >= config.RATE_LIMIT_PER_MIN:
        return JSONResponse({"detail": "rate limited"}, status_code=429)
    window.append(now)

    return await call_next(request)


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "collection": config.QDRANT_COLLECTION,
        "embedding_model": config.EMBEDDING_MODEL,
        "claude": bool(config.ANTHROPIC_API_KEY),
        "tts": bool(config.ELEVENLABS_API_KEY),
    }


@app.post("/narrate", response_model=NarrateResponse)
def narrate(req: NarrateRequest) -> NarrateResponse:
    language = req.language if req.language in config.SUPPORTED_LANGUAGES else "en"

    q = query.build_query(req.event, req.context)
    qvec = embeddings.embed_query(q)
    retrieved = store.search(qvec, language=language, top_k=config.TOP_K)
    text, meme, grounded = generate.generate(q, retrieved, language, req.personality)

    return NarrateResponse(text=text, meme=meme, retrieved=retrieved, grounded=grounded)


@app.post("/tts")
def text_to_speech(payload: dict) -> Response:
    """Proxy ElevenLabs TTS. The voice API key never leaves this server."""
    text = (payload or {}).get("text", "")
    try:
        audio = tts.synthesize(text)
    except tts.TTSError as e:
        # 503 => the extension cleanly falls back to browser speech synthesis.
        return JSONResponse({"detail": str(e)}, status_code=503)
    return Response(content=audio, media_type="audio/mpeg")
