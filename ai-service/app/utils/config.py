import os
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Nexora AI/ML Service"
    app_version: str = "1.0.0"
    ai_service_api_key: str = ""
    allowed_origins: str = "http://localhost:5000,http://localhost:5173"
    model_artifacts_dir: str = str(BASE_DIR / "ml" / "artifacts")
    log_level: str = "INFO"

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def artifacts_path(self) -> Path:
        p = Path(self.model_artifacts_dir)
        if not p.is_absolute():
            p = BASE_DIR / p
        return p


@lru_cache()
def get_settings() -> Settings:
    return Settings()
