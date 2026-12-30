"""Persistence for indexed policies: metadata + chunks + vectors.

Policies are small (tens to a few hundred chunks), so similarity is computed in NumPy over the
policy's chunks. That keeps local dev, tests and deployment simple. For very large corpora the
same interface can be backed by MongoDB Atlas Vector Search.
"""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Protocol

import numpy as np


@dataclass
class StoredChunk:
    index: int
    section: str
    text: str
    vector: np.ndarray


@dataclass
class StoredPolicy:
    policy_id: str
    organization_id: str
    title: str
    embedder: str
    chunks: list[StoredChunk] = field(default_factory=list)

    def matrix(self) -> np.ndarray:
        return np.vstack([c.vector for c in self.chunks]) if self.chunks else np.zeros((0, 1), dtype=np.float32)


class PolicyStore(Protocol):
    def save(self, policy: StoredPolicy) -> None: ...
    def get(self, policy_id: str, organization_id: str) -> StoredPolicy | None: ...
    def delete(self, policy_id: str) -> bool: ...
    def ping(self) -> bool: ...


class InMemoryPolicyStore:
    def __init__(self):
        self._policies: dict[str, StoredPolicy] = {}

    def save(self, policy: StoredPolicy) -> None:
        self._policies[policy.policy_id] = policy

    def get(self, policy_id: str, organization_id: str) -> StoredPolicy | None:
        policy = self._policies.get(policy_id)
        # Tenant isolation: a policy is only visible to the organization that owns it.
        if policy is None or policy.organization_id != organization_id:
            return None
        return policy

    def delete(self, policy_id: str) -> bool:
        return self._policies.pop(policy_id, None) is not None

    def ping(self) -> bool:
        return True


class MongoPolicyStore:
    def __init__(self, uri: str):
        from pymongo import ASCENDING, MongoClient

        self.client = MongoClient(uri, serverSelectionTimeoutMS=5000)
        db = self.client.get_default_database(default="claimlens_auditor")
        self.policies = db["policies"]
        self.chunks = db["policy_chunks"]
        self.policies.create_index("policy_id", unique=True)
        self.chunks.create_index([("policy_id", ASCENDING), ("index", ASCENDING)])

    def save(self, policy: StoredPolicy) -> None:
        # Re-indexing replaces the old chunks.
        self.chunks.delete_many({"policy_id": policy.policy_id})
        if policy.chunks:
            self.chunks.insert_many(
                [
                    {
                        "policy_id": policy.policy_id,
                        "index": c.index,
                        "section": c.section,
                        "text": c.text,
                        "vector": c.vector.astype(float).tolist(),
                    }
                    for c in policy.chunks
                ]
            )
        self.policies.replace_one(
            {"policy_id": policy.policy_id},
            {
                "policy_id": policy.policy_id,
                "organization_id": policy.organization_id,
                "title": policy.title,
                "embedder": policy.embedder,
                "chunk_count": len(policy.chunks),
                "indexed_at": datetime.now(timezone.utc),
            },
            upsert=True,
        )

    def get(self, policy_id: str, organization_id: str) -> StoredPolicy | None:
        meta = self.policies.find_one({"policy_id": policy_id, "organization_id": organization_id})
        if not meta:
            return None
        docs = self.chunks.find({"policy_id": policy_id}).sort("index", 1)
        chunks = [
            StoredChunk(d["index"], d["section"], d["text"], np.asarray(d["vector"], dtype=np.float32)) for d in docs
        ]
        return StoredPolicy(policy_id, organization_id, meta["title"], meta["embedder"], chunks)

    def delete(self, policy_id: str) -> bool:
        self.chunks.delete_many({"policy_id": policy_id})
        return self.policies.delete_one({"policy_id": policy_id}).deleted_count > 0

    def ping(self) -> bool:
        try:
            self.client.admin.command("ping")
            return True
        except Exception:
            return False
