import os
from dataclasses import dataclass
from functools import lru_cache


@dataclass(frozen=True)
class Settings:
    model: str
    service_api_key: str
    environment: str
    max_file_mb: float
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
        max_file_mb=float(os.getenv("MAX_FILE_MB", "5")),
        max_tokens=int(os.getenv("MAX_TOKENS", "8000")),
    )
