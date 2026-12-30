"""Thin wrapper around the Claude API so the rest of the service (and the tests) never touch the SDK."""

import json
import logging
import time
from dataclasses import dataclass
from typing import Protocol

import anthropic

from .config import Settings
from .pricing import estimate_cost
from .schemas import RECEIPT_JSON_SCHEMA

log = logging.getLogger(__name__)

SYSTEM_PROMPT = """You extract structured data from photos and scans of receipts and invoices \
for an expense management system. Accuracy matters more than completeness: finance teams \
reimburse money based on your output.

Rules:
- Copy amounts exactly as printed. Never compute a value that is not on the document; use null instead.
- total is the final amount paid, including tax and tip.
- transaction_date is the purchase date (YYYY-MM-DD). Use the printed date; if only a partial date \
is visible, return null and explain in notes.
- currency is the ISO 4217 code. Infer it from symbols, the address or the language only when it is \
unambiguous; otherwise null.
- category is your best classification of the business expense.
- If the image is not a receipt or invoice, set is_receipt to false and leave the other fields null or empty.
- confidence reflects legibility and completeness: 0.9+ for a clear, complete receipt; below 0.6 \
if key fields are blurred, cut off or guessed.
- Use notes for anything a human reviewer should double-check."""


class ExtractionError(Exception):
    """The model could not return a usable extraction."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


@dataclass
class LLMResult:
    data: dict
    model: str
    input_tokens: int
    output_tokens: int
    cost_usd: float
    latency_ms: int


class ReceiptLLM(Protocol):
    def extract(self, file_base64: str, media_type: str) -> LLMResult: ...


def _content_block(file_base64: str, media_type: str) -> dict:
    source = {"type": "base64", "media_type": media_type, "data": file_base64}
    if media_type == "application/pdf":
        return {"type": "document", "source": source}
    return {"type": "image", "source": source}


class ClaudeReceiptLLM:
    def __init__(self, settings: Settings, client: anthropic.Anthropic | None = None):
        self.settings = settings
        # Credentials come from ANTHROPIC_API_KEY (or a local `ant auth login` profile).
        self.client = client or anthropic.Anthropic(max_retries=2, timeout=60.0)

    def _call(self, file_base64: str, media_type: str):
        return self.client.beta.messages.create(
            model=self.settings.model,
            max_tokens=self.settings.max_tokens,
            system=SYSTEM_PROMPT,
            # Extraction is a well-specified task: low effort keeps it fast and cheap.
            output_config={
                "effort": "low",
                "format": {"type": "json_schema", "schema": RECEIPT_JSON_SCHEMA},
            },
            # If a safety classifier declines the request, the API retries it on a fallback model.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=[
                {
                    "role": "user",
                    "content": [
                        _content_block(file_base64, media_type),
                        {"type": "text", "text": "Extract the receipt data."},
                    ],
                }
            ],
        )

    def extract(self, file_base64: str, media_type: str) -> LLMResult:
        started = time.perf_counter()
        input_tokens = output_tokens = 0
        response = None

        # One retry: a structured-output response that failed schema enforcement can succeed on resend.
        for attempt in range(2):
            try:
                response = self._call(file_base64, media_type)
            except anthropic.BadRequestError as e:
                raise ExtractionError(f"Claude rejected the request: {e.message}", 422) from e
            except anthropic.AuthenticationError as e:
                raise ExtractionError("Claude API authentication failed: check ANTHROPIC_API_KEY", 503) from e
            except anthropic.RateLimitError as e:
                raise ExtractionError("Claude API rate limit reached, try again shortly", 503) from e
            except anthropic.APIStatusError as e:
                raise ExtractionError(f"Claude API error ({e.status_code})", 502) from e
            except anthropic.APIConnectionError as e:
                raise ExtractionError("Could not reach the Claude API", 503) from e

            input_tokens += response.usage.input_tokens
            output_tokens += response.usage.output_tokens
            if response.stop_reason != "schema_enforcement_failed":
                break
            log.warning("schema enforcement failed (attempt %d), retrying", attempt + 1)

        if response.stop_reason == "refusal":
            raise ExtractionError("The document could not be processed (declined by safety filters)", 422)
        if response.stop_reason != "end_turn":
            raise ExtractionError(f"No usable output from the model (stop_reason={response.stop_reason})")

        text = next((b.text for b in reversed(response.content) if b.type == "text"), None)
        if not text:
            raise ExtractionError("The model returned an empty response")
        try:
            data = json.loads(text)
        except json.JSONDecodeError as e:
            raise ExtractionError("The model returned invalid JSON") from e

        model = response.model
        return LLMResult(
            data=data,
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cost_usd=estimate_cost(model, input_tokens, output_tokens),
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
