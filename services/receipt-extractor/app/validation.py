"""Deterministic checks applied to the model output.

LLMs are good at reading receipts and bad at guaranteeing arithmetic. Every number the
finance team relies on is cross-checked here, and problems become human-readable warnings.
"""

import re
from datetime import date, timedelta

from .schemas import ReceiptData

CURRENCY_RE = re.compile(r"^[A-Z]{3}$")


def _close(a: float, b: float, tolerance: float = 0.02) -> bool:
    # 2% or 5 cents, whichever is larger: absorbs rounding on multi-item receipts.
    return abs(a - b) <= max(0.05, abs(b) * tolerance)


def _round_money(value: float | None) -> float | None:
    return None if value is None else round(value, 2)


def validate_receipt(receipt: ReceiptData, today: date | None = None) -> ReceiptData:
    today = today or date.today()
    warnings: list[str] = []

    r = receipt.model_copy(deep=True)
    r.confidence = min(1.0, max(0.0, r.confidence))
    for field in ("subtotal", "tax", "tip", "total"):
        setattr(r, field, _round_money(getattr(r, field)))

    if not r.is_receipt:
        r.warnings = ["The document does not look like a receipt or invoice."]
        return r

    if r.currency is not None:
        r.currency = r.currency.strip().upper()
        if not CURRENCY_RE.match(r.currency):
            warnings.append(f"Unrecognised currency code '{r.currency}'.")
            r.currency = None

    if r.transaction_date is not None:
        try:
            parsed = date.fromisoformat(r.transaction_date)
        except ValueError:
            warnings.append(f"Unreadable transaction date '{r.transaction_date}'.")
            r.transaction_date = None
        else:
            if parsed > today + timedelta(days=1):
                warnings.append("Transaction date is in the future.")
            elif parsed < today - timedelta(days=365 * 2):
                warnings.append("Receipt is more than two years old.")

    if r.total is None:
        warnings.append("No total amount found on the receipt.")
    elif r.total < 0:
        warnings.append("Total amount is negative (refund or credit note?).")

    amounts = [li.amount for li in r.line_items if li.amount is not None]
    if amounts and r.subtotal is not None and not _close(sum(amounts), r.subtotal):
        warnings.append(
            f"Line items add up to {sum(amounts):.2f} but the subtotal is {r.subtotal:.2f}."
        )

    if r.total is not None and r.subtotal is not None:
        expected = r.subtotal + (r.tax or 0) + (r.tip or 0)
        if not _close(expected, r.total):
            warnings.append(
                f"Subtotal + tax + tip = {expected:.2f}, which does not match the total {r.total:.2f}."
            )

    if r.merchant_name is None:
        warnings.append("Merchant name is missing.")

    if r.confidence < 0.6:
        warnings.append("Low confidence: the receipt is hard to read.")

    r.warnings = warnings
    return r
