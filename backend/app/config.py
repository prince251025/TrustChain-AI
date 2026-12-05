from __future__ import annotations

import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    APP_ENV: str = "development"
    APP_NAME: str = "TrustChain AI"
    APP_VERSION: str = "1.0.0"
    DEMO_MODE: bool = True

    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'trustchain.db').as_posix()}"

    MAX_UPLOAD_SIZE_MB: int = 10
    UPLOAD_DIR: str = str(BASE_DIR / "uploads")

    LLM_PROVIDER: str = "none"
    LLM_API_KEY: str = ""
    LLM_MODEL: str = ""

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Configurable confidence thresholds (demonstration settings)
    CONFIDENCE_HIGH_THRESHOLD: float = 80.0
    CONFIDENCE_MEDIUM_THRESHOLD: float = 60.0
    CALIBRATION_MIN_SAMPLES: int = 5

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def llm_enabled(self) -> bool:
        return bool(self.LLM_PROVIDER and self.LLM_PROVIDER.lower() != "none" and self.LLM_API_KEY.strip())


settings = Settings()
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
