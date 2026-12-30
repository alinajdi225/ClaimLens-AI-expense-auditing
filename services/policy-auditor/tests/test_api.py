import base64

from app.llm import AuditError
from tests.conftest import FakeAuditLLM, meal_claim


def violation_citing(section_name):
    def _data(excerpts):
        ids = [e["id"] for e in excerpts if e["section"] == section_name]
        return {
            "verdict": "violation",
            "risk_score": 85,
            "summary": "Over the per-person meal limit.",
            "findings": [
                {
                    "rule": "Client meal limit",
                    "severity": "violation",
                    "explanation": "120 USD per person exceeds the 90 USD limit.",
                    "policy_chunk_ids": ids,
                }
            ],
        }

    return _data


def test_requires_service_key(make_client):
    client, _, _ = make_client()
    res = client.post("/v1/audit", json={"policy_id": "p1", "organization_id": "o1", "claim": meal_claim()})
    assert res.status_code == 401


def test_index_policy_reports_sections(indexed):
    client, _, store = indexed()
    policy = store.get("p1", "o1")
    assert policy is not None and len(policy.chunks) > 10
    assert policy.embedder == "hashing-1024"


def test_index_rejects_empty_document(make_client, headers):
    client, _, _ = make_client()
    res = client.post(
        "/v1/policies",
        json={
            "policy_id": "p2",
            "organization_id": "o1",
            "title": "Empty",
            "content_base64": base64.b64encode(b"tiny").decode(),
            "media_type": "text/plain",
        },
        headers=headers,
    )
    assert res.status_code == 422


def test_audit_returns_grounded_citations(indexed, headers):
    client, llm, _ = indexed(FakeAuditLLM(violation_citing("4.2 Client and team meals")))
    res = client.post(
        "/v1/audit", json={"policy_id": "p1", "organization_id": "o1", "claim": meal_claim()}, headers=headers
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["verdict"] == "violation"
    assert body["risk_score"] == 85
    finding = body["findings"][0]
    assert finding["severity"] == "violation"
    assert finding["citations"][0]["section"] == "4.2 Client and team meals"
    assert "90 USD per person" in finding["citations"][0]["text"]
    assert body["usage"]["model"] == "claude-opus-5-6"

    # The model was given computed facts and only retrieved excerpts.
    call = llm.calls[0]
    assert call["facts"]["amount_per_person"] == 120.0
    assert 0 < len(call["excerpts"]) <= 6


def test_uncited_violation_is_downgraded(indexed, headers):
    data = {
        "verdict": "violation",
        "risk_score": 90,
        "summary": "Looks bad.",
        "findings": [
            {"rule": "Made-up rule", "severity": "violation", "explanation": "No dinners on Wednesdays.", "policy_chunk_ids": [999]}
        ],
    }
    client, _, _ = indexed(FakeAuditLLM(data))
    res = client.post(
        "/v1/audit", json={"policy_id": "p1", "organization_id": "o1", "claim": meal_claim()}, headers=headers
    )
    body = res.json()
    assert body["findings"][0]["severity"] == "warning"
    assert body["findings"][0]["citations"] == []
    assert body["verdict"] == "needs_review"
    assert 21 <= body["risk_score"] <= 60


def test_compliant_with_warning_becomes_needs_review(indexed, headers):
    data = lambda ex: {
        "verdict": "compliant",
        "risk_score": 5,
        "summary": "Fine.",
        "findings": [
            {"rule": "Alcohol", "severity": "warning", "explanation": "Check drinks count.", "policy_chunk_ids": [ex[0]["id"]]}
        ],
    }
    client, _, _ = indexed(FakeAuditLLM(data))
    body = client.post(
        "/v1/audit", json={"policy_id": "p1", "organization_id": "o1", "claim": meal_claim()}, headers=headers
    ).json()
    assert body["verdict"] == "needs_review"
    assert body["risk_score"] == 21


def test_other_organization_cannot_use_policy(indexed, headers):
    client, _, _ = indexed(FakeAuditLLM(violation_citing("4.2 Client and team meals")))
    res = client.post(
        "/v1/audit", json={"policy_id": "p1", "organization_id": "someone-else", "claim": meal_claim()}, headers=headers
    )
    assert res.status_code == 404


def test_llm_error_propagates_status(indexed, headers):
    client, _, _ = indexed(FakeAuditLLM(error=AuditError("Could not reach the Claude API", 503)))
    res = client.post(
        "/v1/audit", json={"policy_id": "p1", "organization_id": "o1", "claim": meal_claim()}, headers=headers
    )
    assert res.status_code == 503


def test_delete_policy(indexed, headers):
    client, _, store = indexed()
    assert client.delete("/v1/policies/p1", headers=headers).json() == {"deleted": True}
    assert store.get("p1", "o1") is None
