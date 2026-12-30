import os
from dataclasses import dataclass
from functools import lru_cache


@dataclass(frozen=True)
class Settings:
    model: str
    service_api_key: str
    environment: str
    mongodb_uri: str
    voyage_api_key: str
    voyage_model: str
    top_k: int
    max_tokens: int

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings(
        model=os.getenv("CLAUDE_MODEL", "claude-opus-5-6"),
        service_api_key=os.getenv("SERVICE_API_KEY", ""),
        environment=os.getenv("ENVIRONMENT", "development"),
        mongodb_uri=os.getenv("MONGODB_URI", ""),
        voyage_api_key=os.getenv("VOYAGE_API_KEY", ""),
        voyage_model=os.getenv("VOYAGE_MODEL", "voyage-3.5"),
        top_k=int(os.getenv("RETRIEVAL_TOP_K", "6")),
        max_tokens=int(os.getenv("MAX_TOKENS", "16000")),
    )
