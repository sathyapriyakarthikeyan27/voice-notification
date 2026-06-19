"""Single-process smoke test of the RAG pipeline (no server needed).

Ingests the corpus, then runs a few event/language queries through
query -> embed -> search -> generate, printing what was retrieved and the final
line. Doubles as a quick retrieval sanity check.

Run from backend/:  py scripts/smoke_test.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from rag import embeddings, store, query, generate, config   # noqa: E402
from rag.schema import NarrateContext                          # noqa: E402
from scripts.ingest import load_corpus                         # noqa: E402

CASES = [
    ("doomscroll", "en", NarrateContext(site="youtube.com", siteCategory="entertainment", scrollSessionSeconds=420, hourOfDay=1)),
    ("doomscroll", "ta", NarrateContext(site="instagram.com", siteCategory="social", scrollSessionSeconds=600, hourOfDay=23)),
    ("late_night", "hi", NarrateContext(site="netflix.com", siteCategory="entertainment", hourOfDay=2)),
    ("deep_work", "te", NarrateContext(site="github.com", siteCategory="productivity", pageSeconds=900)),
    ("rapid_context_switch", "en", NarrateContext(recentTabCount=6)),
    ("idle_stuck", "ta", NarrateContext(site="docs.google.com", idleSeconds=180)),
]


def main() -> None:
    memes = load_corpus()
    docs = [m.embedding_document() for m in memes]
    print(f"Embedding {len(memes)} memes with {config.EMBEDDING_MODEL} "
          f"(first run downloads the model)...")
    vectors = embeddings.embed_documents(docs)
    store.recreate_collection(len(vectors[0]))
    store.upsert(memes, vectors)
    print(f"Indexed {len(memes)} memes.\n")

    for event, lang, ctx in CASES:
        q = query.build_query(event, ctx)
        qvec = embeddings.embed_query(q)
        hits = store.search(qvec, language=lang, top_k=config.TOP_K)
        text, meme, grounded = generate.generate(q, hits, lang, "savage")

        print(f"=== {event} [{lang}] ===")
        print(f"query: {q}")
        print("retrieved:")
        for h in hits[:3]:
            print(f"   {h.score:.3f}  {h.id}  {h.text}")
        tag = "claude" if grounded else "raw-meme(no key)"
        print(f"-> [{tag}] {text}\n")


if __name__ == "__main__":
    main()
