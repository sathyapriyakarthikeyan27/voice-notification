"""Grounded generation: Claude turns retrieved memes into one spoken line.

If no API key is set or the call fails, we fall back to returning the
top-retrieved meme verbatim — so the endpoint always produces something and the
RAG retrieval stays demonstrable even without a key.
"""
import random
from typing import List, Optional, Tuple

from . import config
from .schema import RetrievedMeme

LANGUAGE_NAMES = {"en": "English", "ta": "Tamil", "te": "Telugu", "hi": "Hindi"}


def _system_prompt(language: str, personality: str) -> str:
    lang = LANGUAGE_NAMES.get(language, "English")
    return (
        "You are a witty browser companion that narrates the user's browsing habits "
        "using regional movie dialogues and internet memes.\n"
        f"Personality tone to match: {personality}.\n"
        "You will be given the user's current situation and a few candidate memes "
        "retrieved for it.\n"
        "Rules:\n"
        f"- Reply in {lang}, in the same script as the candidate memes.\n"
        "- Pick the single best-fitting meme and lightly adapt it into ONE short, "
        "punchy spoken line. Keep its flavor and humor.\n"
        "- Output ONLY the line. No quotes, no preamble, no translation.\n"
        "- Maximum 20 words. It must sound natural said aloud."
    )


def _user_prompt(situation: str, memes: List[RetrievedMeme]) -> str:
    lines = [f"Situation: {situation}", "", "Candidate memes:"]
    for i, m in enumerate(memes, 1):
        gloss = f"  (meaning: {m.translation_en})" if m.translation_en else ""
        src = f" [{m.source}]" if m.source else ""
        lines.append(f"{i}. {m.text}{src}{gloss}")
    lines.append("")
    lines.append("Return one short spoken line for this situation.")
    return "\n".join(lines)


def generate(
    situation: str,
    memes: List[RetrievedMeme],
    language: str,
    personality: str,
) -> Tuple[str, Optional[RetrievedMeme], bool]:
    """Return (text, grounding_meme, grounded).

    grounded=False means generation was skipped/failed and we returned a raw meme.
    """
    if not memes:
        return ("", None, False)

    top = memes[0]

    if not config.ANTHROPIC_API_KEY:
        # No key: retrieval is deterministic, so always returning memes[0] would
        # repeat the same line for the same event. Instead pick at random among
        # the retrieved candidates for variety while staying on-situation.
        choice = random.choice(memes)
        return (choice.text, choice, False)

    try:
        import anthropic

        client = anthropic.Anthropic(api_key=config.ANTHROPIC_API_KEY)
        msg = client.messages.create(
            model=config.CLAUDE_MODEL,
            max_tokens=80,
            system=_system_prompt(language, personality),
            messages=[{"role": "user", "content": _user_prompt(situation, memes)}],
        )
        text = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text").strip()
        if text:
            return (text, top, True)
    except Exception as exc:  # noqa: BLE001 - never let generation crash the request
        print(f"[generate] Claude call failed, falling back to raw meme: {exc}")

    return (top.text, top, False)
