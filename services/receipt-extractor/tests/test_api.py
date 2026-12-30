from app.llm import ExtractionError
from tests.conftest import GOOD_RECEIPT, TINY_PNG, FakeLLM


def test_health(make_client):
    client, _ = make_client()
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["service"] == "receipt-extractor"


def test_rejects_missing_service_key(make_client):
    client, _ = make_client()
    res = client.post("/v1/extract", json={"file_base64": TINY_PNG, "media_type": "image/png"})
    assert res.status_code == 401


def test_rejects_wrong_service_key(make_client):
    client, _ = make_client()
    res = client.post(
        "/v1/extract",
        json={"file_base64": TINY_PNG, "media_type": "image/png"},
        headers={"X-Service-Key": "nope"},
    )
    assert res.status_code == 401


def test_extracts_and_normalises_receipt(make_client, headers):
    client, llm = make_client()
    res = client.post("/v1/extract", json={"file_base64": TINY_PNG, "media_type": "image/png"}, headers=headers)

    assert res.status_code == 200, res.text
    body = res.json()
    receipt = body["receipt"]
    assert receipt["merchant_name"] == "Blue Door Bistro"
    assert receipt["currency"] == "USD"  # normalised by post-validation
    assert receipt["total"] == 105.72
    assert receipt["warnings"] == []
    assert body["usage"] == {
        "model": "claude-opus-5-6",
        "input_tokens": 1500,
        "output_tokens": 300,
        "cost_usd": 0.012,
        "latency_ms": 2100,
    }
    assert llm.calls == ["image/png"]


def test_accepts_pdf(make_client, headers):
    client, llm = make_client()
    res = client.post(
        "/v1/extract", json={"file_base64": TINY_PNG, "media_type": "application/pdf"}, headers=headers
    )
    assert res.status_code == 200
    assert llm.calls == ["application/pdf"]


def test_rejects_unsupported_media_type(make_client, headers):
    client, _ = make_client()
    res = client.post("/v1/extract", json={"file_base64": TINY_PNG, "media_type": "text/html"}, headers=headers)
    assert res.status_code == 415


def test_rejects_invalid_base64(make_client, headers):
    client, _ = make_client()
    res = client.post(
        "/v1/extract", json={"file_base64": "not base64 at all!!", "media_type": "image/png"}, headers=headers
    )
    assert res.status_code == 400


def test_llm_failure_is_reported_with_status(make_client, headers):
    client, _ = make_client(FakeLLM(error=ExtractionError("Claude API rate limit reached", 503)))
    res = client.post("/v1/extract", json={"file_base64": TINY_PNG, "media_type": "image/png"}, headers=headers)
    assert res.status_code == 503
    assert "rate limit" in res.json()["detail"]


def test_schema_mismatch_returns_502(make_client, headers):
    bad = {**GOOD_RECEIPT, "confidence": "very high"}
    client, _ = make_client(FakeLLM(data=bad))
    res = client.post("/v1/extract", json={"file_base64": TINY_PNG, "media_type": "image/png"}, headers=headers)
    assert res.status_code == 502
