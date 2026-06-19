"""Data shapes for the meme corpus and the /narrate API."""
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class Meme(BaseModel):
    """One curated meme / movie dialogue line in the corpus."""
    id: str
    language: str                       # en | ta | te | hi
    text: str                           # the line, in its native script
    transliteration: str = ""           # romanized form (TTS fallback for Indic scripts)
    translation_en: str = ""            # English gloss — aids cross-lingual retrieval
    source: str = ""                    # movie name / social handle (attribution)
    situation_tags: List[str] = Field(default_factory=list)
    tone: str = ""                      # savage | encouraging | funny | calm ...

    def embedding_document(self) -> str:
        """Text fed to the embedder.

        We concatenate the native line, its English gloss, and the situation
        tags so a query in *any* language can retrieve this meme by meaning,
        not just by matching script.
        """
        parts = [self.text]
        if self.translation_en:
            parts.append(self.translation_en)
        if self.situation_tags:
            parts.append("Situations: " + ", ".join(self.situation_tags))
        if self.tone:
            parts.append("Tone: " + self.tone)
        return " | ".join(parts)

    def payload(self) -> Dict[str, Any]:
        """Metadata stored alongside the vector in Qdrant."""
        return self.model_dump()


class NarrateContext(BaseModel):
    """Mirrors what the extension's narrator.js buildContext() produces."""
    site: str = ""
    siteCategory: str = "other"
    idleSeconds: int = 0
    pageSeconds: int = 0
    scrollSessionSeconds: int = 0
    secondsSinceLastActivation: int = 0
    recentTabCount: int = 0
    hourOfDay: Optional[int] = None


class NarrateRequest(BaseModel):
    event: str                          # idle_stuck | doomscroll | overfocus | ...
    language: str = "en"
    personality: str = "coach"          # carried over from the extension for tone
    context: NarrateContext = Field(default_factory=NarrateContext)


class RetrievedMeme(BaseModel):
    id: str
    text: str
    language: str
    source: str = ""
    translation_en: str = ""            # helps the generator ground cross-lingually
    tone: str = ""
    score: float = 0.0


class NarrateResponse(BaseModel):
    text: str                           # final spoken line
    meme: Optional[RetrievedMeme] = None  # the meme the line was grounded on
    retrieved: List[RetrievedMeme] = Field(default_factory=list)  # for debugging/eval
    grounded: bool = True               # False => fell back to a local/raw line
