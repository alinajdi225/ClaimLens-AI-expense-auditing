"""Turn a policy document into section-aware chunks for retrieval.

Policies are structured documents ("4.2 Meals", "## Travel"). Keeping the section heading with
each chunk makes citations readable ("Section 4.2 Meals") and improves retrieval.
"""

import io
import re
from dataclasses import dataclass

from pypdf import PdfReader

MAX_CHARS = 1200
OVERLAP_CHARS = 200

HEADING_PATTERNS = [
    re.compile(r"^#{1,6}\s+(?P<title>.+)$"),  # markdown
    re.compile(r"^(?P<title>(section\s+)?\d+(\.\d+)*[.)]?\s+[A-Z][^\n]{1,80})$", re.IGNORECASE),  # 4.2 Meals
    re.compile(r"^(?P<title>[A-Z][A-Z0-9 &/,\-]{3,60})$"),  # ALL CAPS HEADING
]


@dataclass
class Chunk:
    index: int
    section: str
    text: str


def extract_text(content: bytes, media_type: str) -> str:
    if media_type == "application/pdf":
        reader = PdfReader(io.BytesIO(content))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n\n".join(pages)
    return content.decode("utf-8", errors="replace")


def _heading(line: str) -> str | None:
    stripped = line.strip()
    if not stripped or len(stripped) > 90 or stripped.endswith((".", ",", ";", ":")):
        # Sentences are not headings ("1. Employees must..." ends with a period).
        if not re.match(r"^#{1,6}\s", stripped):
            return None
    for pattern in HEADING_PATTERNS:
        m = pattern.match(stripped)
        if m:
            return m.group("title").strip().rstrip(".")
    return None


def _split_long(text: str) -> list[str]:
    """Split text into windows of at most MAX_CHARS, preferring paragraph then sentence breaks."""
    if len(text) <= MAX_CHARS:
        return [text]
    pieces: list[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + MAX_CHARS)
        if end < len(text):
            window = text[start:end]
            cut = max(window.rfind("\n\n"), window.rfind(". "))
            if cut > MAX_CHARS // 2:
                end = start + cut + 1
        pieces.append(text[start:end].strip())
        if end >= len(text):
            break
        start = max(end - OVERLAP_CHARS, start + 1)
    return [p for p in pieces if p]


def chunk_policy(text: str, title: str = "Policy") -> list[Chunk]:
    text = text.replace("\r\n", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()

    sections: list[tuple[str, list[str]]] = [(title, [])]
    for line in text.split("\n"):
        heading = _heading(line)
        if heading:
            sections.append((heading, []))
        else:
            sections[-1][1].append(line)

    chunks: list[Chunk] = []
    for section, lines in sections:
        body = "\n".join(lines).strip()
        if not body:
            continue
        for piece in _split_long(body):
            chunks.append(Chunk(index=len(chunks), section=section, text=piece))
    return chunks
