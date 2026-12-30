"""Embedding providers.

VoyageEmbedder is the production choice (Anthropic's recommended embeddings partner).
HashingEmbedder is a dependency-free fallback: a signed feature-hashing bag of words/bigrams.
It is far weaker than a neural model but keeps the service runnable without another API key.
"""

import hashlib
import re
from dataclasses import dataclass
from typing import Protocol

import httpx
import numpy as np

from .pricing import estimate_embedding_cost

TOKEN_RE = re.compile(r"[a-z0-9]+(?:[.'][a-z0-9]+)*")
STOPWORDS = frozenset(
    "a an and are as at be by for from has have in is it its of on or that the this to was were will with".split()
)


@dataclass
class EmbeddingResult:
    vectors: np.ndarray  # shape (n, dim), L2-normalised
    model: str
    tokens: int
    cost_usd: float


class Embedder(Protocol):
    name: str

    def embed(self, texts: list[str], kind: str) -> EmbeddingResult: ...


def _normalise(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return matrix / norms


class HashingEmbedder:
    name = "hashing-1024"

    def __init__(self, dim: int = 1024):
        self.dim = dim

    def _features(self, text: str) -> list[str]:
        words = [w for w in TOKEN_RE.findall(text.lower()) if w not in STOPWORDS]
        return words + [f"{a}_{b}" for a, b in zip(words, words[1:])]

    def embed(self, texts: list[str], kind: str = "document") -> EmbeddingResult:
        matrix = np.zeros((len(texts), self.dim), dtype=np.float32)
        for row, text in enumerate(texts):
            for feature in self._features(text):
                digest = hashlib.md5(feature.encode()).digest()
                bucket = int.from_bytes(digest[:4], "little") % self.dim
                sign = 1.0 if digest[4] & 1 else -1.0
                matrix[row, bucket] += sign
        matrix = np.sign(matrix) * np.log1p(np.abs(matrix))  # dampen repeated terms
        return EmbeddingResult(_normalise(matrix), self.name, 0, 0.0)


class VoyageEmbedder:
    """Voyage AI embeddings over its REST API (no SDK needed)."""

    URL = "https://api.voyageai.com/v1/embeddings"

    def __init__(self, api_key: str, model: str = "voyage-3.5", client: httpx.Client | None = None):
        self.api_key = api_key
        self.model = model
        self.name = f"voyage:{model}"
        self.client = client or httpx.Client(timeout=30.0)

    def embed(self, texts: list[str], kind: str = "document") -> EmbeddingResult:
        vectors: list[list[float]] = []
        tokens = 0
        for start in range(0, len(texts), 64):
            res = self.client.post(
                self.URL,
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={"input": texts[start : start + 64], "model": self.model, "input_type": kind},
            )
            res.raise_for_status()
            body = res.json()
            vectors.extend(item["embedding"] for item in sorted(body["data"], key=lambda d: d["index"]))
            tokens += body.get("usage", {}).get("total_tokens", 0)
        matrix = _normalise(np.asarray(vectors, dtype=np.float32))
        return EmbeddingResult(matrix, self.name, tokens, estimate_embedding_cost(self.model, tokens))


def build_embedder(api_key: str, model: str) -> Embedder:
    return VoyageEmbedder(api_key, model) if api_key else HashingEmbedder()
