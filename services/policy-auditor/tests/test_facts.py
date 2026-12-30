from app.facts import compute_facts
from tests.conftest import meal_claim


def test_per_person_amount_tip_and_alcohol():
    facts = compute_facts(meal_claim())
    assert facts["amount_per_person"] == 120.0
    assert facts["tip_percent_of_subtotal"] == 12.0
    assert facts["mentions_alcohol"] is True
    assert facts["claimed_matches_receipt"] is True


def test_submission_delay_and_weekday():
    facts = compute_facts(meal_claim(submitted_at="2026-12-20T09:00:00Z"))
    assert facts["days_between_expense_and_submission"] == 46
    assert facts["expense_weekday"] == "Wednesday"
    assert facts["is_weekend"] is False


def test_handles_missing_receipt_data():
    facts = compute_facts({"title": "Taxi", "attendees": None, "receipt": {}})
    assert facts["attendees"] == 1
    assert "amount" not in facts
    assert facts["has_itemised_receipt"] is False
