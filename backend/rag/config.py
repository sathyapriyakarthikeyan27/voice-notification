"""Central configuration, read once from the environment (.env)."""
import os
from dotenv import load_dotenv

load_dotenv()

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-haiku-4-5-20251001")

QDRANT_URL = os.getenv("QDRANT_URL", "http://localhost:6333")
# Optional embedded on-disk mode: if set, Qdrant runs in-process against this
# folder and no server/Docker is needed. Handy for dev; only one process can
# open the folder at a time (ingest, then serve).
QDRANT_PATH = os.getenv("QDRANT_PATH", "")
QDRANT_COLLECTION = os.getenv("QDRANT_COLLECTION", "memes")

EMBEDDING_MODEL = os.getenv(
    "EMBEDDING_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
)
TOP_K = int(os.getenv("TOP_K", "5"))

# Languages the corpus / API support.
SUPPORTED_LANGUAGES = {"en", "ta", "te", "hi"}

# --- Security / abuse limits -------------------------------------------------
# Comma-separated list of exact allowed origins (CORS). Set this to your
# extension's origin in production, e.g.
#   ALLOWED_ORIGINS=chrome-extension://abcdefghijklmnopabcdefghijklmnop
# Leave blank to fall back to "any browser extension, but no website" — which
# already blocks arbitrary web pages from calling this backend.
ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()
]

# Reject request bodies larger than this (bytes). Narration payloads are tiny.
MAX_BODY_BYTES = int(os.getenv("MAX_BODY_BYTES", "16384"))

# Simple per-IP rate limit (requests per minute) across all endpoints.
RATE_LIMIT_PER_MIN = int(os.getenv("RATE_LIMIT_PER_MIN", "120"))

# Optional ElevenLabs proxy (so the voice key never lives in the extension).
ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY", "")
ELEVENLABS_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL")
ELEVENLABS_MODEL = os.getenv("ELEVENLABS_MODEL", "eleven_turbo_v2_5")
# Cap TTS text length to bound cost/abuse.
TTS_MAX_CHARS = int(os.getenv("TTS_MAX_CHARS", "300"))
