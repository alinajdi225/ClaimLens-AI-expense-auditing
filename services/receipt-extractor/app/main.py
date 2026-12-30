import base64
import binascii
import logging
from functools import lru_cache

from fastapi import Depends, FastAPI, HTTPException, status
from pydantic import ValidationError

from .config import Settings, get_settings
from .llm import ClaudeReceiptLLM, ExtractionError, ReceiptLLM
from .schemas import SUPPORTED_MEDIA_TYPES, ExtractRequest, ExtractResponse, ReceiptData, Usage
from .security import require_service_key
from .validation import validate_receipt

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("receipt-extractor")

app = FastAPI(
    title="ClaimLens Receipt Extractor",
    description="Turns receipt images and PDFs into validated, structured expense data using Claude vision.",
    version="1.0.0",
)


@lru_cache
def _default_llm() -> ClaudeReceiptLLM:
    return ClaudeReceiptLLM(get_settings())


def get_llm() -> ReceiptLLM:
    return _default_llm()


@app.get("/health")
def health(settings: Settings = Depends(get_settings)):
    return {"status": "ok", "service": "receipt-extractor", "model": settings.model}


@app.post("/v1/extract", response_model=ExtractResponse, dependencies=[Depends(require_service_key)])
def extract(
    body: ExtractRequest,
    llm: ReceiptLLM = Depends(get_llm),
    settings: Settings = Depends(get_settings),
):
    if body.media_type not in SUPPORTED_MEDIA_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"Unsupported media type {body.media_type}")

    try:
        raw = base64.b64decode(body.file_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "file_base64 is not valid base64")
    if len(raw) > settings.max_file_mb * 1024 * 1024:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File is too large")

    try:
        result = llm.extract(body.file_base64, body.media_type)
    except ExtractionError as e:
        log.warning("extraction failed: %s", e)
        raise HTTPException(e.status_code, str(e))

    try:
        receipt = ReceiptData.model_validate(result.data)
    except ValidationError as e:
        log.warning("model output failed validation: %s", e)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Model output did not match the receipt schema")

    receipt = validate_receipt(receipt)
    log.info(
        "extracted receipt merchant=%r total=%s confidence=%.2f warnings=%d latency=%dms",
        receipt.merchant_name,
        receipt.total,
        receipt.confidence,
        len(receipt.warnings),
        result.latency_ms,
    )

    return ExtractResponse(
        receipt=receipt,
        usage=Usage(
            model=result.model,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
            cost_usd=result.cost_usd,
            latency_ms=result.latency_ms,
        ),
    )
