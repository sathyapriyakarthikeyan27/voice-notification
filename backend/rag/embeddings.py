"""Multilingual embeddings via fastembed (ONNX, CPU-friendly, no PyTorch).

Kept behind a tiny interface so the model — or the whole backend (hosted API,
sentence-transformers, etc.) — can be swapped without touching callers.

Default: sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 (384-dim,
~470MB, no query/document prefix needed, good on Tamil/Telugu/Hindi). For higher
quality swap EMBEDDING_MODEL to intfloat/multilingual-e5-large — this module adds
the e5 'query:'/'passage:' prefixes automatically for any e5 model.
"""
from typing import List
from functools import lru_cache

from fastembed import TextEmbedding

from . import config


@lru_cache(maxsize=1)
def _model() -> TextEmbedding:
    # Lazily loaded and cached: the model downloads once, then stays in memory.
    return TextEmbedding(model_name=config.EMBEDDING_MODEL)


def _is_e5() -> bool:
    # e5 models are trained with "query:"/"passage:" prefixes and need them.
    return "e5" in config.EMBEDDING_MODEL.lower()


def embedding_dim() -> int:
    """Vector size for the configured model (probe with a throwaway embed)."""
    return len(embed_query("dimension probe"))


def embed_documents(texts: List[str]) -> List[List[float]]:
    """Embed corpus documents for indexing."""
    if _is_e5():
        texts = [f"passage: {t}" for t in texts]
    return [vec.tolist() for vec in _model().embed(texts)]


def embed_query(text: str) -> List[float]:
    """Embed a single query string."""
    if _is_e5():
        text = f"query: {text}"
    return next(iter(_model().embed([text]))).tolist()
