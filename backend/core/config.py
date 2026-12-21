"""Application configuration loaded from environment variables."""

import os
from pathlib import Path
import sys
import warnings

from dotenv import load_dotenv


def _resolve_bundle_root() -> Path:
    """Resolve the application root for both source runs and PyInstaller bundles."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS).resolve()
    return Path(__file__).resolve().parents[2]


PROJECT_ROOT = _resolve_bundle_root()

_explicit_env_file = os.getenv("SMARTRECO_ENV_FILE")
if _explicit_env_file:
    _env_path = Path(_explicit_env_file).expanduser().resolve()
    if _env_path.is_file():
        load_dotenv(_env_path, override=False)
elif not getattr(sys, "frozen", False):
    load_dotenv(PROJECT_ROOT / ".env", override=False)

_DEFAULT_DEV_SECRET = "development-only-change-this-secret-before-production"


def _parse_csv(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


class Settings:
    """Centralized runtime settings for SmartReco AI."""

    def __init__(self) -> None:
        self.APP_NAME: str = os.getenv("APP_NAME", "SmartReco AI")
        self.ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development").lower()
        self.SECRET_KEY: str = os.getenv("SECRET_KEY", _DEFAULT_DEV_SECRET)
        self.ALGORITHM: str = os.getenv("ALGORITHM", "HS256")
        self.ACCESS_TOKEN_EXPIRE_MINUTES: int = int(
            os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60")
        )
        self.DATABASE_URL: str | None = os.getenv("DATABASE_URL") or None
        self.CORS_ORIGINS: list[str] = _parse_csv(
            os.getenv(
                "CORS_ORIGINS",
                "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174",
            )
        )
        self.AUTH_RATE_LIMIT_MAX_ATTEMPTS: int = int(
            os.getenv("AUTH_RATE_LIMIT_MAX_ATTEMPTS", "20")
        )
        self.AUTH_RATE_LIMIT_WINDOW_SECONDS: int = int(
            os.getenv("AUTH_RATE_LIMIT_WINDOW_SECONDS", "60")
        )
        self.WRITE_RATE_LIMIT_MAX_ATTEMPTS: int = int(
            os.getenv("WRITE_RATE_LIMIT_MAX_ATTEMPTS", "120")
        )
        self.WRITE_RATE_LIMIT_WINDOW_SECONDS: int = int(
            os.getenv("WRITE_RATE_LIMIT_WINDOW_SECONDS", "60")
        )
        self.LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO").upper()
        default_log_format = (
            "json" if self.ENVIRONMENT == "production" else "text"
        )
        self.LOG_FORMAT: str = os.getenv("LOG_FORMAT", default_log_format).lower()

        # Optional payment gateway sandbox/live credentials (Razorpay)
        self.RAZORPAY_KEY_ID: str | None = os.getenv("RAZORPAY_KEY_ID") or None
        self.RAZORPAY_KEY_SECRET: str | None = os.getenv("RAZORPAY_KEY_SECRET") or None
        self.RAZORPAY_WEBHOOK_SECRET: str | None = (
            os.getenv("RAZORPAY_WEBHOOK_SECRET") or None
        )

        # Optional desktop runtime paths (set by Electron / desktop runner)
        self.DATA_DIR: Path | None = (
            Path(os.environ["SMARTRECO_DATA_DIR"]).expanduser().resolve()
            if os.getenv("SMARTRECO_DATA_DIR")
            else None
        )
        self.DB_PATH: Path | None = (
            Path(os.environ["SMARTRECO_DB_PATH"]).expanduser().resolve()
            if os.getenv("SMARTRECO_DB_PATH")
            else None
        )
        self.LOG_DIR: Path | None = (
            Path(os.environ["SMARTRECO_LOG_DIR"]).expanduser().resolve()
            if os.getenv("SMARTRECO_LOG_DIR")
            else None
        )
        self.FRONTEND_DIR: Path | None = (
            Path(os.environ["SMARTRECO_FRONTEND_DIR"]).expanduser().resolve()
            if os.getenv("SMARTRECO_FRONTEND_DIR")
            else None
        )

        if self.SECRET_KEY == _DEFAULT_DEV_SECRET:
            if self.ENVIRONMENT == "production":
                raise RuntimeError(
                    "SECRET_KEY must be set to a strong secret in production."
                )
            warnings.warn(
                "Using default development SECRET_KEY; set SECRET_KEY in .env.",
                RuntimeWarning,
                stacklevel=2,
            )
        elif self.ENVIRONMENT == "production" and len(self.SECRET_KEY) < 32:
            raise RuntimeError(
                "SECRET_KEY must be at least 32 characters in production."
            )


settings = Settings()

SECRET_KEY = settings.SECRET_KEY
ALGORITHM = settings.ALGORITHM
ACCESS_TOKEN_EXPIRE_MINUTES = settings.ACCESS_TOKEN_EXPIRE_MINUTES
CORS_ORIGINS = settings.CORS_ORIGINS
