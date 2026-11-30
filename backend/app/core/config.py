from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application configuration loaded from environment variables and backend/.env."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    APP_NAME: str = "WALL-E CodeArena API"
    APP_ENV: str = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/walle_codearena"

    JWT_SECRET_KEY: str = "unsafe-dev-only-secret-change-in-env-at-least-32-chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    CORS_ORIGINS: List[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    AUTH_RATE_LIMIT_PER_MINUTE: int = 20

    # Optional internal service token for Person A's judge/evaluation service to report trusted scores
    INTERNAL_INTEGRATION_TOKEN: str = ""
    REDIS_URL: str | None = None

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Ensure PostgreSQL URLs use the psycopg3 driver when no explicit driver is given."""
        if not isinstance(value, str):
            return value
        trimmed = value.strip()
        if trimmed.startswith("postgres://"):
            return "postgresql+psycopg://" + trimmed[len("postgres://") :]
        if trimmed.startswith("postgresql://"):
            return "postgresql+psycopg://" + trimmed[len("postgresql://") :]
        return trimmed


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
