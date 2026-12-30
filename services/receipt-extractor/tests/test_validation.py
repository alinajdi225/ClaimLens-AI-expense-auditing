from datetime import date

from app.schemas import ReceiptData
from app.validation import validate_receipt
from tests.conftest import GOOD_RECEIPT

TODAY = date(2026, 12, 1)


def receipt(**overrides) -> ReceiptData:
    return ReceiptData.model_validate({**GOOD_RECEIPT, **overrides})


def test_clean_receipt_has_no_warnings():
    r = validate_receipt(receipt(), today=TODAY)
    assert r.warnings == []
    assert r.currency == "USD"


def test_flags_total_mismatch():
    r = validate_receipt(receipt(total=150.0), today=TODAY)
    assert any("does not match the total" in w for w in r.warnings)


def test_flags_line_items_not_matching_subtotal():
    r = validate_receipt(receipt(subtotal=120.0, total=141.72), today=TODAY)
    assert any("Line items add up to 84.00" in w for w in r.warnings)


def test_tolerates_rounding():
    r = validate_receipt(receipt(total=105.75), today=TODAY)
    assert r.warnings == []


def test_flags_future_date():
    r = validate_receipt(receipt(transaction_date="2027-03-01"), today=TODAY)
    assert "Transaction date is in the future." in r.warnings


def test_invalid_date_is_cleared():
    r = validate_receipt(receipt(transaction_date="04/11/2026"), today=TODAY)
    assert r.transaction_date is None
    assert any("Unreadable transaction date" in w for w in r.warnings)


def test_invalid_currency_is_cleared():
    r = validate_receipt(receipt(currency="$"), today=TODAY)
    assert r.currency is None
    assert any("Unrecognised currency" in w for w in r.warnings)


def test_missing_total_and_low_confidence():
    r = validate_receipt(receipt(total=None, confidence=0.4), today=TODAY)
    assert "No total amount found on the receipt." in r.warnings
    assert any("Low confidence" in w for w in r.warnings)


def test_not_a_receipt_short_circuits():
    r = validate_receipt(receipt(is_receipt=False), today=TODAY)
    assert r.warnings == ["The document does not look like a receipt or invoice."]


def test_amounts_are_rounded():
    r = validate_receipt(receipt(tax=6.7249999), today=TODAY)
    assert r.tax == 6.72
