from app.chunking import chunk_policy
from app.embeddings import HashingEmbedder
from app.retrieval import build_queries, retrieve
from app.store import StoredChunk, StoredPolicy
from tests.conftest import POLICY_TEXT, meal_claim


def make_policy():
    embedder = HashingEmbedder()
    chunks = chunk_policy(POLICY_TEXT)
    vectors = embedder.embed([f"{c.section}\n{c.text}" for c in chunks]).vectors
    return StoredPolicy(
        "p1", "o1", "Policy", embedder.name,
        [StoredChunk(c.index, c.section, c.text, vectors[i]) for i, c in enumerate(chunks)],
    )


def test_meal_claim_retrieves_meal_and_alcohol_rules():
    policy = make_policy()
    retrieved, usage = retrieve(policy, build_queries(meal_claim()), HashingEmbedder(), top_k=6)
    sections = {r.chunk.section for r in retrieved}
    assert "4.2 Client and team meals" in sections
    assert "4.4 Alcohol" in sections
    assert usage["cost_usd"] == 0.0
    # Results are returned in document order.
    assert [r.chunk.index for r in retrieved] == sorted(r.chunk.index for r in retrieved)


def test_lodging_claim_retrieves_hotel_rules():
    claim = meal_claim(title="Hotel in Chicago", category="lodging", business_purpose="Customer onsite visit")
    claim["receipt"]["line_items"] = [{"description": "Room night", "amount": 310.0}]
    retrieved, _ = retrieve(make_policy(), build_queries(claim), HashingEmbedder(), top_k=4)
    assert "5.2 Lodging" in {r.chunk.section for r in retrieved}


def test_embeddings_are_normalised():
    vectors = HashingEmbedder().embed(["meal limits per person", "hotel nightly rate"]).vectors
    norms = (vectors**2).sum(axis=1)
    assert all(abs(n - 1) < 1e-5 for n in norms)
