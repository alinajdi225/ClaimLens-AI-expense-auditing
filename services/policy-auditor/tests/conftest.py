import base64
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.embeddings import HashingEmbedder
from app.llm import AuditError, LLMResult
from app.main import app, get_embedder, get_llm, get_store
from app.store import InMemoryPolicyStore

SERVICE_KEY = "test-key"
POLICY_PATH = Path(__file__).resolve().parents[3] / "samples" / "expense-policy.md"
POLICY_TEXT = POLICY_PATH.read_text(encoding="utf-8")
POLICY_B64 = base64.b64encode(POLICY_TEXT.encode()).decode()


class FakeAuditLLM:
    """Returns a canned audit; records what it was shown so tests can assert on retrieval."""

    def __init__(self, data=None, error: AuditError | None = None):
        self.data = data
        self.error = error
        self.calls: list[dict] = []

    def audit(self, excerpts, claim, facts) -> LLMResult:
        self.calls.append({"excerpts": excerpts, "claim": claim, "facts": facts})
        if self.error:
            raise self.error
        data = self.data
        if callable(data):
            data = data(excerpts)
        return LLMResult(data, "claude-opus-5-6", 3000, 400, 0.02, 3500)


def meal_claim(**overrides):
    claim = {
        "title": "Client dinner with Acme",
        "business_purpose": "Quarterly review dinner with Acme's procurement team",
        "attendees": 2,
        "employee_role": "employee",
        "claimed_amount": 240.0,
        "currency": "USD",
        "category": "meals",
        "expense_date": "2026-11-04",
        "submitted_at": "2026-11-06T10:00:00Z",
        "receipt": {
            "merchant_name": "Blue Door Bistro",
            "transaction_date": "2026-11-04",
            "subtotal": 200.0,
            "tax": 16.0,
            "tip": 24.0,
            "total": 240.0,
            "line_items": [
                {"description": "Steak", "amount": 120.0},
                {"description": "Bottle of wine", "amount": 80.0},
            ],
        },
    }
    claim.update(overrides)
    return claim


@pytest.fixture
def make_client():
    def _make(llm: FakeAuditLLM | None = None):
        store = InMemoryPolicyStore()
        llm = llm or FakeAuditLLM()
        app.dependency_overrides[get_store] = lambda: store
        app.dependency_overrides[get_embedder] = lambda: HashingEmbedder()
        app.dependency_overrides[get_llm] = lambda: llm
        app.dependency_overrides[get_settings] = lambda: Settings(
            model="claude-opus-5-6",
            service_api_key=SERVICE_KEY,
            environment="test",
            mongodb_uri="",
            voyage_api_key="",
            voyage_model="voyage-3.5",
            top_k=6,
            max_tokens=4000,
        )
        return TestClient(app), llm, store

    yield _make
    app.dependency_overrides.clear()


@pytest.fixture
def headers():
    return {"X-Service-Key": SERVICE_KEY}


@pytest.fixture
def indexed(make_client, headers):
    """A client with the sample policy already indexed as policy p1 for org o1."""

    def _make(llm: FakeAuditLLM | None = None):
        client, llm, store = make_client(llm)
        res = client.post(
            "/v1/policies",
            json={
                "policy_id": "p1",
                "organization_id": "o1",
                "title": "Northwind Expense Policy",
                "content_base64": POLICY_B64,
                "media_type": "text/markdown",
            },
            headers=headers,
        )
        assert res.status_code == 200, res.text
        return client, llm, store

    return _make
