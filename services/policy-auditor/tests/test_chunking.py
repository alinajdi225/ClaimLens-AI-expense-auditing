from app.chunking import MAX_CHARS, chunk_policy
from tests.conftest import POLICY_TEXT


def test_chunks_keep_section_headings():
    chunks = chunk_policy(POLICY_TEXT, title="Policy")
    sections = [c.section for c in chunks]
    assert "4.2 Client and team meals" in sections
    assert "4.4 Alcohol" in sections
    alcohol = next(c for c in chunks if c.section == "4.4 Alcohol")
    assert "two drinks per person" in alcohol.text


def test_numbered_headings_in_plain_text():
    text = "1. Scope\nThis applies to everyone in the company.\n2. Meals\nMeals are capped at 50 USD per person."
    chunks = chunk_policy(text, title="Plain")
    assert [c.section for c in chunks] == ["1. Scope", "2. Meals"]


def test_sentences_are_not_headings():
    text = "INTRO\n1. Employees must submit receipts within 30 days.\nMore text here."
    chunks = chunk_policy(text)
    assert len(chunks) == 1
    assert chunks[0].section == "INTRO"
    assert "30 days" in chunks[0].text


def test_long_sections_are_split_with_bounded_size():
    paragraph = "Employees must follow the rules carefully. " * 120
    chunks = chunk_policy(f"## Long\n{paragraph}")
    assert len(chunks) > 1
    assert all(len(c.text) <= MAX_CHARS for c in chunks)
    assert [c.index for c in chunks] == list(range(len(chunks)))
