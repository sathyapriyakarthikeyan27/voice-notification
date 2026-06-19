"""Server-side ElevenLabs TTS proxy.

The point of this module is that the ElevenLabs API key lives ONLY here, on the
backend — never in the browser extension. The extension POSTs text to /tts and
gets back audio; it never sees the key.

Uses the stdlib (urllib) so it adds no dependency.
"""
import json
import urllib.error
import urllib.request
from typing import Optional

from . import config


class TTSError(Exception):
    pass


def synthesize(text: str) -> Optional[bytes]:
    """Return MP3 audio bytes for `text`, or raise TTSError.

    Returns None-equivalent via exception when not configured so the caller can
    map it to a clean 503 and the extension can fall back to browser speech.
    """
    if not config.ELEVENLABS_API_KEY:
        raise TTSError("TTS not configured")

    text = (text or "").strip()
    if not text:
        raise TTSError("empty text")
    if len(text) > config.TTS_MAX_CHARS:
        text = text[: config.TTS_MAX_CHARS]

    url = (
        f"https://api.elevenlabs.io/v1/text-to-speech/"
        f"{config.ELEVENLABS_VOICE_ID}/stream"
    )
    body = json.dumps(
        {
            "text": text,
            "model_id": config.ELEVENLABS_MODEL,
            "voice_settings": {
                "stability": 0.45,
                "similarity_boost": 0.75,
                "style": 0.3,
                "use_speaker_boost": True,
            },
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "xi-api-key": config.ELEVENLABS_API_KEY,
            "content-type": "application/json",
            "accept": "audio/mpeg",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.read()
    except urllib.error.HTTPError as e:
        raise TTSError(f"elevenlabs error {e.code}") from e
    except urllib.error.URLError as e:
        raise TTSError(f"elevenlabs unreachable: {e.reason}") from e
