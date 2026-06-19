"""Qdrant vector store: collection setup, idempotent upsert, search, pruning.

The index is a *derived* store: every point's ID is computed deterministically
from the meme's stable `id` (UUID5), so re-ingesting the same meme overwrites its
vector instead of duplicating it. That is what makes incremental upserts safe.
"""
import uuid
from typing import List, Set
from functools import lru_cache

from qdrant_client import QdrantClient
from qdrant_client.http import models as qm

from . import config
from .schema import Meme, RetrievedMeme

# Fixed namespace so meme.id -> point id is stable across runs and machines.
_ID_NAMESPACE = uuid.UUID("a3f1c2d4-5b6e-4a7c-8d9e-0f1a2b3c4d5e")


def point_id(meme_id: str) -> str:
    """Deterministic Qdrant point ID for a meme (Qdrant needs int or UUID)."""
    return str(uuid.uuid5(_ID_NAMESPACE, meme_id))


@lru_cache(maxsize=1)
def client() -> QdrantClient:
    # Cached singleton: embedded on-disk mode (no server) holds a folder lock for
    # the process lifetime, so we must not open it more than once per process.
    if config.QDRANT_PATH:
        return QdrantClient(path=config.QDRANT_PATH)
    return QdrantClient(url=config.QDRANT_URL)


def _create_language_index() -> None:
    # No-op in embedded local mode (filtering still works without it) — skip to
    # avoid a noisy warning.
    if not config.QDRANT_PATH:
        client().create_payload_index(
            collection_name=config.QDRANT_COLLECTION,
            field_name="language",
            field_schema=qm.PayloadSchemaType.KEYWORD,
        )


def collection_exists() -> bool:
    return client().collection_exists(config.QDRANT_COLLECTION)


def collection_vector_size() -> int:
    """Vector dim the existing collection was built with (for mismatch checks)."""
    info = client().get_collection(config.QDRANT_COLLECTION)
    return info.config.params.vectors.size


def recreate_collection(dim: int) -> None:
    """Drop and rebuild from scratch. Use for a full rebuild / model change."""
    c = client()
    c.recreate_collection(
        collection_name=config.QDRANT_COLLECTION,
        vectors_config=qm.VectorParams(size=dim, distance=qm.Distance.COSINE),
    )
    _create_language_index()


def ensure_collection(dim: int) -> None:
    """Create the collection only if missing; never wipe existing data.

    Raises if it exists with a different vector size (you changed embedding
    models — that needs a full rebuild, not an incremental upsert).
    """
    if not collection_exists():
        recreate_collection(dim)
        return
    existing = collection_vector_size()
    if existing != dim:
        raise ValueError(
            f"Collection '{config.QDRANT_COLLECTION}' has vector size {existing} but the "
            f"current model produces {dim}. The embedding model changed — rebuild the "
            f"index (ingest.py --rebuild)."
        )


def existing_ids(meme_ids: List[str]) -> Set[str]:
    """Subset of the given meme ids already present in the index."""
    pids = [point_id(m) for m in meme_ids]
    found = client().retrieve(
        collection_name=config.QDRANT_COLLECTION,
        ids=pids,
        with_payload=True,
    )
    return {p.payload.get("id") for p in found}


def upsert(memes: List[Meme], vectors: List[List[float]]) -> None:
    """Idempotent write: stable point IDs mean repeats overwrite, not duplicate."""
    points = [
        qm.PointStruct(
            id=point_id(memes[i].id),
            vector=vectors[i],
            payload=memes[i].payload(),
        )
        for i in range(len(memes))
    ]
    client().upsert(collection_name=config.QDRANT_COLLECTION, points=points)


def all_meme_ids() -> Set[str]:
    """Every meme id currently in the index (by scrolling the collection)."""
    ids: Set[str] = set()
    offset = None
    while True:
        records, offset = client().scroll(
            collection_name=config.QDRANT_COLLECTION,
            limit=256,
            offset=offset,
            with_payload=True,
            with_vectors=False,
        )
        for r in records:
            mid = r.payload.get("id")
            if mid:
                ids.add(mid)
        if offset is None:
            break
    return ids


def delete_memes(meme_ids: List[str]) -> None:
    """Remove specific memes from the index (used to prune deleted source rows)."""
    if not meme_ids:
        return
    client().delete(
        collection_name=config.QDRANT_COLLECTION,
        points_selector=qm.PointIdsList(points=[point_id(m) for m in meme_ids]),
    )


def search(query_vector: List[float], language: str, top_k: int) -> List[RetrievedMeme]:
    """Dense search, filtered to one language.

    (Phase 2 will add sparse vectors + fusion here for hybrid search.)
    """
    flt = qm.Filter(
        must=[qm.FieldCondition(key="language", match=qm.MatchValue(value=language))]
    )
    hits = client().search(
        collection_name=config.QDRANT_COLLECTION,
        query_vector=query_vector,
        query_filter=flt,
        limit=top_k,
        with_payload=True,
    )
    return [
        RetrievedMeme(
            id=h.payload.get("id", str(h.id)),
            text=h.payload.get("text", ""),
            language=h.payload.get("language", language),
            source=h.payload.get("source", ""),
            translation_en=h.payload.get("translation_en", ""),
            tone=h.payload.get("tone", ""),
            score=h.score,
        )
        for h in hits
    ]
