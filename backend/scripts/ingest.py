"""Embed the meme corpus and load it into Qdrant.

The source of truth is data/memes.jsonl; the Qdrant index is derived from it.
Edit the JSONL, then run this to sync the index.

Run from the backend/ folder:

  py scripts/ingest.py            # incremental upsert (add new / overwrite changed)
  py scripts/ingest.py --sync     # also prune memes deleted from the JSONL
  py scripts/ingest.py --rebuild  # drop & rebuild from scratch (use after a model change)
"""
import argparse
import json
import sys
from pathlib import Path

# Allow running as a script: make the backend root importable.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from rag import embeddings, store          # noqa: E402
from rag.schema import Meme                 # noqa: E402

DATA_FILE = Path(__file__).resolve().parents[1] / "data" / "memes.jsonl"


def load_corpus() -> list:
    memes = []
    with open(DATA_FILE, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                memes.append(Meme(**json.loads(line)))
    return memes


def main() -> None:
    parser = argparse.ArgumentParser(description="Load the meme corpus into Qdrant.")
    parser.add_argument("--rebuild", action="store_true",
                        help="drop and recreate the collection from scratch")
    parser.add_argument("--sync", action="store_true",
                        help="after upserting, delete index entries no longer in the JSONL")
    args = parser.parse_args()

    memes = load_corpus()
    ids = [m.id for m in memes]
    if len(set(ids)) != len(ids):
        raise SystemExit("Duplicate meme ids in the corpus — ids must be unique.")
    print(f"Loaded {len(memes)} memes from {DATA_FILE.name}")

    docs = [m.embedding_document() for m in memes]
    print(f"Embedding with {embeddings.config.EMBEDDING_MODEL} (first run downloads the model)...")
    vectors = embeddings.embed_documents(docs)
    dim = len(vectors[0])

    if args.rebuild:
        print(f"Rebuilding collection '{store.config.QDRANT_COLLECTION}' (dim={dim})...")
        store.recreate_collection(dim)
        added, updated = len(memes), 0
    else:
        store.ensure_collection(dim)  # raises on a dim/model mismatch
        already = store.existing_ids(ids)
        added, updated = len(memes) - len(already), len(already)

    store.upsert(memes, vectors)

    pruned = 0
    if args.sync and not args.rebuild:
        orphans = sorted(store.all_meme_ids() - set(ids))
        store.delete_memes(orphans)
        pruned = len(orphans)
        if orphans:
            print(f"Pruned {pruned} memes no longer in the source: {orphans}")

    counts: dict = {}
    for m in memes:
        counts[m.language] = counts.get(m.language, 0) + 1
    print(f"Upserted {len(memes)} memes (added={added}, updated={updated}, pruned={pruned}) "
          f"by language: {counts}")
    print("Done.")


if __name__ == "__main__":
    main()
