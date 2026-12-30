import base64

import pytest
from fastapi.testclient import TestClient

from app.config import Settings, get_settings
from app.llm import ExtractionError, LLMResult
from app.main import app, get_llm

SERVICE_KEY = "test-key"

# A 1x1 PNG is enough: the fake LLM never looks at the pixels.
TINY_PNG = base64.b64encode(
    base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
    )
).decode()

GOOD_RECEIPT = {
    "is_receipt": True,
    "merchant_name": "Blue Door Bistro",
    "merchant_address": "12 Market St, Boston, MA",
    "transaction_date": "2026-11-04",
    "currency": "usd",
    "subtotal": 84.0,
    "tax": 6.72,
    "tip": 15.0,
    "total": 105.72,
    "payment_method": "card",
    "category": "meals",
    "line_items": [
        {"description": "Pasta", "quantity": 2, "unit_price": 24.0, "amount": 48.0},
        {"description": "Wine", "quantity": 1, "unit_price": 36.0, "amount": 36.0},
    ],
    "confidence": 0.94,
    "notes": [],
}


class FakeLLM:
    def __init__(self, data=None, error: ExtractionError | None = None):
        self.data = data if data is not None else GOOD_RECEIPT
        self.error = error
        self.calls = []

    def extract(self, file_base64: str, media_type: str) -> LLMResult:
        self.calls.append(media_type)
        if self.error:
            raise self.error
        return LLMResult(
            data=self.data,
            model="claude-opus-5-6",
            input_tokens=1500,
            output_tokens=300,
            cost_usd=0.012,
            latency_ms=2100,
        )


@pytest.fixture
def make_client():
    def _make(llm: FakeLLM | None = None):
        llm = llm or FakeLLM()
        app.dependency_overrides[get_llm] = lambda: llm
        app.dependency_overrides[get_settings] = lambda: Settings(
            model="claude-opus-5-6",
            service_api_key=SERVICE_KEY,
            environment="test",
            max_file_mb=5,
            max_tokens=4000,
        )
        return TestClient(app), llm

    yield _make
    app.dependency_overrides.clear()


@pytest.fixture
def headers():
    return {"X-Service-Key": SERVICE_KEY}
