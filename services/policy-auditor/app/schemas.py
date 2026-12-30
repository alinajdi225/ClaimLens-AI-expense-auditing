from typing import Literal

from pydantic import BaseModel, Field

POLICY_MEDIA_TYPES = ["application/pdf", "text/plain", "text/markdown"]

Verdict = Literal["compliant", "needs_review", "violation"]
Severity = Literal["info", "warning", "violation"]


class IndexPolicyRequest(BaseModel):
    policy_id: str = Field(min_length=1, max_length=64)
    organization_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    content_base64: str = Field(min_length=4)
    media_type: str


class Usage(BaseModel):
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    latency_ms: int = 0
    embedding_model: str | None = None
    embedding_tokens: int = 0


class IndexPolicyResponse(BaseModel):
    policy_id: str
    chunk_count: int
    characters: int
    sections: list[str]
    embedder: str
    usage: Usage


class ReceiptLine(BaseModel):
    description: str | None = None
    quantity: float | None = None
    unit_price: float | None = None
    amount: float | None = None


class ReceiptSummary(BaseModel):
    merchant_name: str | None = None
    transaction_date: str | None = None
    subtotal: float | None = None
    tax: float | None = None
    tip: float | None = None
    total: float | None = None
    payment_method: str | None = None
    line_items: list[ReceiptLine] = Field(default_factory=list)
    extraction_warnings: list[str] = Field(default_factory=list)


class ClaimInput(BaseModel):
    title: str
    business_purpose: str | None = ""
    attendees: int | None = 1
    employee_role: str | None = None
    employee_department: str | None = None
    claimed_amount: float | None = None
    currency: str | None = None
    category: str | None = None
    expense_date: str | None = None
    submitted_at: str | None = None
    receipt: ReceiptSummary = Field(default_factory=ReceiptSummary)


class AuditRequest(BaseModel):
    policy_id: str
    organization_id: str
    claim: ClaimInput


class Citation(BaseModel):
    chunk_id: int
    section: str
    text: str


class Finding(BaseModel):
    rule: str
    severity: Severity
    explanation: str
    citations: list[Citation] = Field(default_factory=list)


class RetrievedChunk(BaseModel):
    chunk_id: int
    section: str
    score: float


class AuditResponse(BaseModel):
    verdict: Verdict
    risk_score: int = Field(ge=0, le=100)
    summary: str
    findings: list[Finding]
    retrieved: list[RetrievedChunk]
    usage: Usage


# --- What the model returns (before grounding checks) ---------------------------------------

class RawFinding(BaseModel):
    rule: str
    severity: Severity
    explanation: str
    policy_chunk_ids: list[int]


class RawAudit(BaseModel):
    verdict: Verdict
    risk_score: int
    summary: str
    findings: list[RawFinding]


AUDIT_JSON_SCHEMA: dict = {
    "type": "object",
    "additionalProperties": False,
    "required": ["verdict", "risk_score", "summary", "findings"],
    "properties": {
        "verdict": {"type": "string", "enum": ["compliant", "needs_review", "violation"]},
        "risk_score": {"type": "integer", "description": "0 (no risk) to 100 (clear violation or fraud signal)."},
        "summary": {"type": "string", "description": "One or two sentences for the reviewing manager."},
        "findings": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["rule", "severity", "explanation", "policy_chunk_ids"],
                "properties": {
                    "rule": {"type": "string", "description": "Short name of the policy rule."},
                    "severity": {"type": "string", "enum": ["info", "warning", "violation"]},
                    "explanation": {"type": "string"},
                    "policy_chunk_ids": {
                        "type": "array",
                        "items": {"type": "integer"},
                        "description": "ids of the policy excerpts that support this finding.",
                    },
                },
            },
        },
    },
}
