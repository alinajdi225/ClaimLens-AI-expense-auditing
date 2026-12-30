from typing import Literal

from pydantic import BaseModel, Field

CATEGORIES = [
    "meals",
    "travel",
    "lodging",
    "ground_transport",
    "office_supplies",
    "software",
    "entertainment",
    "training",
    "other",
]
PAYMENT_METHODS = ["cash", "card", "mobile", "bank_transfer", "other"]
SUPPORTED_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]

Category = Literal[
    "meals",
    "travel",
    "lodging",
    "ground_transport",
    "office_supplies",
    "software",
    "entertainment",
    "training",
    "other",
]


class LineItem(BaseModel):
    description: str
    quantity: float | None = None
    unit_price: float | None = None
    amount: float | None = None


class ReceiptData(BaseModel):
    is_receipt: bool
    merchant_name: str | None = None
    merchant_address: str | None = None
    transaction_date: str | None = Field(default=None, description="YYYY-MM-DD")
    currency: str | None = None
    subtotal: float | None = None
    tax: float | None = None
    tip: float | None = None
    total: float | None = None
    payment_method: Literal["cash", "card", "mobile", "bank_transfer", "other"] | None = None
    category: Category | None = None
    line_items: list[LineItem] = Field(default_factory=list)
    confidence: float = Field(ge=0, le=1)
    notes: list[str] = Field(default_factory=list)
    # Added by deterministic post-validation, not by the model.
    warnings: list[str] = Field(default_factory=list)


class ExtractRequest(BaseModel):
    file_base64: str = Field(min_length=16)
    media_type: str


class Usage(BaseModel):
    model: str
    input_tokens: int
    output_tokens: int
    cost_usd: float
    latency_ms: int


class ExtractResponse(BaseModel):
    receipt: ReceiptData
    usage: Usage


def _nullable(type_: str, **extra) -> dict:
    return {"type": [type_, "null"], **extra}


# Hand-written JSON schema for Claude structured outputs (kept to supported keywords).
RECEIPT_JSON_SCHEMA: dict = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "is_receipt",
        "merchant_name",
        "merchant_address",
        "transaction_date",
        "currency",
        "subtotal",
        "tax",
        "tip",
        "total",
        "payment_method",
        "category",
        "line_items",
        "confidence",
        "notes",
    ],
    "properties": {
        "is_receipt": {"type": "boolean", "description": "True if the document is a receipt or invoice."},
        "merchant_name": _nullable("string"),
        "merchant_address": _nullable("string"),
        "transaction_date": _nullable("string", description="Purchase date as YYYY-MM-DD."),
        "currency": _nullable("string", description="ISO 4217 code, e.g. USD, EUR, GBP."),
        "subtotal": _nullable("number"),
        "tax": _nullable("number"),
        "tip": _nullable("number", description="Tip or gratuity; null if none."),
        "total": _nullable("number", description="Final amount paid."),
        "payment_method": {"type": ["string", "null"], "enum": [*PAYMENT_METHODS, None]},
        "category": {"type": ["string", "null"], "enum": [*CATEGORIES, None]},
        "line_items": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["description", "quantity", "unit_price", "amount"],
                "properties": {
                    "description": {"type": "string"},
                    "quantity": _nullable("number"),
                    "unit_price": _nullable("number"),
                    "amount": _nullable("number"),
                },
            },
        },
        "confidence": {"type": "number", "description": "0 to 1: how legible and complete the receipt is."},
        "notes": {
            "type": "array",
            "items": {"type": "string"},
            "description": "Short notes on anything unclear, cut off or guessed.",
        },
    },
}
