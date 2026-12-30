"""Tests for the Claude wrapper using a stubbed SDK client (no network)."""

import json
from types import SimpleNamespace

import pytest

from app.config import Settings
from app.llm import ClaudeReceiptLLM, ExtractionError
from tests.conftest import GOOD_RECEIPT

SETTINGS = Settings(
    model="claude-opus-5-6", service_api_key="", environment="test", max_file_mb=5, max_tokens=4000
)


def fake_response(stop_reason="end_turn", text=json.dumps(GOOD_RECEIPT)):
    return SimpleNamespace(
        stop_reason=stop_reason,
        model="claude-opus-5-6",
        usage=SimpleNamespace(input_tokens=1000, output_tokens=200),
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=text)],
    )


class StubClient:
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.requests.append(kwargs)
        return self.responses.pop(0)


def test_parses_last_text_block_and_reports_usage():
    client = StubClient([fake_response()])
    result = ClaudeReceiptLLM(SETTINGS, client=client).extract("aGVsbG8=", "image/jpeg")

    assert result.data["merchant_name"] == "Blue Door Bistro"
    assert result.input_tokens == 1000 and result.output_tokens == 200
    assert result.cost_usd == pytest.approx((1000 * 4 + 200 * 20) / 1_000_000)

    req = client.requests[0]
    assert req["model"] == "claude-opus-5-6"
    assert req["output_config"]["format"]["type"] == "json_schema"
    assert req["messages"][0]["content"][0]["type"] == "image"


def test_pdf_is_sent_as_document_block():
    client = StubClient([fake_response()])
    ClaudeReceiptLLM(SETTINGS, client=client).extract("aGVsbG8=", "application/pdf")
    assert client.requests[0]["messages"][0]["content"][0]["type"] == "document"


def test_retries_once_on_schema_enforcement_failure():
    client = StubClient([fake_response(stop_reason="schema_enforcement_failed", text=""), fake_response()])
    result = ClaudeReceiptLLM(SETTINGS, client=client).extract("aGVsbG8=", "image/png")
    assert len(client.requests) == 2
    assert result.input_tokens == 2000  # usage from both attempts is counted


def test_refusal_raises_422():
    client = StubClient([fake_response(stop_reason="refusal", text="")])
    with pytest.raises(ExtractionError) as exc:
        ClaudeReceiptLLM(SETTINGS, client=client).extract("aGVsbG8=", "image/png")
    assert exc.value.status_code == 422


def test_truncated_output_raises():
    client = StubClient([fake_response(stop_reason="max_tokens", text='{"is_receipt": tr')])
    with pytest.raises(ExtractionError):
        ClaudeReceiptLLM(SETTINGS, client=client).extract("aGVsbG8=", "image/png")
