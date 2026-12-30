"""Facts computed in code and handed to the model, so it reasons over numbers instead of doing arithmetic."""

from datetime import date, datetime


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def compute_facts(claim: dict, today: date | None = None) -> dict:
    receipt = claim.get("receipt") or {}
    attendees = max(1, int(claim.get("attendees") or 1))
    amount = claim.get("claimed_amount")
    if amount is None:
        amount = receipt.get("total")

    facts: dict = {"attendees": attendees}
    if amount is not None:
        facts["amount"] = round(amount, 2)
        facts["amount_per_person"] = round(amount / attendees, 2)

    subtotal, tip = receipt.get("subtotal"), receipt.get("tip")
    if subtotal and tip is not None:
        facts["tip_percent_of_subtotal"] = round(100 * tip / subtotal, 1)
    if receipt.get("total") is not None and claim.get("claimed_amount") is not None:
        facts["claimed_matches_receipt"] = abs(receipt["total"] - claim["claimed_amount"]) < 0.01

    expense_date = _parse_date(receipt.get("transaction_date") or claim.get("expense_date"))
    submitted = _parse_date(claim.get("submitted_at")) or today or date.today()
    if expense_date:
        facts["expense_weekday"] = expense_date.strftime("%A")
        facts["is_weekend"] = expense_date.weekday() >= 5
        facts["days_between_expense_and_submission"] = (submitted - expense_date).days

    keywords = ("wine", "beer", "alcohol", "liquor", "cocktail", "bar", "champagne", "spirits")
    descriptions = " ".join((li.get("description") or "").lower() for li in receipt.get("line_items") or [])
    facts["mentions_alcohol"] = any(k in descriptions for k in keywords)
    facts["has_itemised_receipt"] = bool(receipt.get("line_items"))
    facts["computed_at"] = datetime.now().date().isoformat()
    return facts
