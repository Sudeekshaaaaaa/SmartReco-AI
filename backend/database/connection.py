"""Database engine, session factory, and connection lifecycle helpers."""

from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.core.config import PROJECT_ROOT, settings


def _resolve_database_url() -> tuple[str, Path]:
    """Determine the SQLAlchemy database URL without touching read-only bundle dirs."""
    if settings.DATABASE_URL:
        db_dir = settings.DB_PATH.parent if settings.DB_PATH else (PROJECT_ROOT / "database")
        return settings.DATABASE_URL, db_dir

    if settings.DB_PATH:
        db_path = settings.DB_PATH
        db_path.parent.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{db_path.as_posix()}", db_path.parent

    db_dir = PROJECT_ROOT / "database"
    db_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(db_dir / 'smartreco.db').as_posix()}", db_dir


DATABASE_URL, DATABASE_DIR = _resolve_database_url()
DEFAULT_DATABASE_URL = f"sqlite:///{(DATABASE_DIR / 'smartreco.db').as_posix()}"

connect_args = (
    {"check_same_thread": False}
    if DATABASE_URL.startswith("sqlite")
    else {}
)

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)


if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


def get_db():
    """Yield a SQLAlchemy session and guarantee cleanup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
