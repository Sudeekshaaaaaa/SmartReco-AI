"""Production desktop entrypoint for the SmartReco AI FastAPI backend.

Handles environment resolution, automatic SQLite pre-migration backup,
Alembic schema upgrades, safe logging without stdout assumptions, and
starting Uvicorn without reload.
"""

from __future__ import annotations

import argparse
from datetime import datetime
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sqlite3
import sys

from alembic import command as alembic_command
from alembic.config import Config as AlembicConfig
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine
import uvicorn


def _bundle_root() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS).resolve()
    return Path(__file__).resolve().parents[1]


def _setup_early_logging(log_dir: Path | None, level_name: str = "INFO") -> logging.Logger:
    """Configure root, uvicorn, and smartreco loggers safely for GUI subprocesses."""
    level = getattr(logging, level_name.upper(), logging.INFO)
    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
    )
    handlers: list[logging.Handler] = []

    if sys.stdout is not None:
        stream_handler = logging.StreamHandler(sys.stdout)
        stream_handler.setLevel(level)
        stream_handler.setFormatter(formatter)
        handlers.append(stream_handler)

    if log_dir is not None:
        log_dir.mkdir(parents=True, exist_ok=True)
        file_handler = RotatingFileHandler(
            log_dir / "backend.log",
            maxBytes=5_000_000,
            backupCount=3,
            encoding="utf-8",
        )
        file_handler.setLevel(level)
        file_handler.setFormatter(formatter)
        handlers.append(file_handler)

    for logger_name in ("smartreco.desktop", "uvicorn", "uvicorn.error", "uvicorn.access"):
        target = logging.getLogger(logger_name)
        target.setLevel(level)
        target.handlers.clear()
        target.propagate = False
        for handler in handlers:
            target.addHandler(handler)

    return logging.getLogger("smartreco.desktop")


def _extract_sqlite_path(database_url: str) -> Path | None:
    if not database_url.startswith("sqlite:///"):
        return None
    raw_path = database_url[len("sqlite:///") :]
    if not raw_path or raw_path == ":memory:" or raw_path.startswith("file::memory:"):
        return None
    return Path(raw_path).expanduser().resolve()


def _sqlite_online_backup(src_db: Path, dst_db: Path) -> None:
    """Create a consistent SQLite backup including WAL-resident pages."""
    dst_db.parent.mkdir(parents=True, exist_ok=True)
    src_conn = sqlite3.connect(src_db, timeout=30.0)
    dst_conn = sqlite3.connect(dst_db, timeout=30.0)
    try:
        with dst_conn:
            src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()


def _prune_old_backups(backup_dir: Path, keep_latest: int = 10) -> None:
    backups = sorted(
        backup_dir.glob("smartreco_pre_migration_*.db"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for old_file in backups[keep_latest:]:
        try:
            old_file.unlink()
        except OSError:
            pass


def run_safe_migrations(
    database_url: str,
    *,
    logger: logging.Logger,
) -> None:
    """Back up an existing SQLite DB before running pending Alembic upgrades."""
    bundle_root = _bundle_root()
    alembic_ini = bundle_root / "alembic.ini"
    migrations_dir = bundle_root / "backend" / "database" / "migrations"

    if not alembic_ini.is_file() or not migrations_dir.is_dir():
        raise FileNotFoundError(
            f"Alembic migration assets missing: {alembic_ini}, {migrations_dir}"
        )

    cfg = AlembicConfig(str(alembic_ini))
    cfg.set_main_option("script_location", str(migrations_dir))
    cfg.set_main_option("sqlalchemy.url", database_url)

    script = ScriptDirectory.from_config(cfg)
    head_revs = set(script.get_heads())

    engine = create_engine(database_url)
    try:
        with engine.connect() as conn:
            context = MigrationContext.configure(conn)
            current_revs = set(context.get_current_heads())
    finally:
        engine.dispose()

    if current_revs == head_revs:
        logger.info("Database schema already at Alembic head (%s).", ",".join(head_revs))
        return

    sqlite_path = _extract_sqlite_path(database_url)
    if sqlite_path is not None and sqlite_path.is_file() and sqlite_path.stat().st_size > 0:
        backup_dir = sqlite_path.parent / "backups"
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = backup_dir / f"smartreco_pre_migration_{ts}.db"
        logger.info(
            "Schema upgrade needed (%s -> %s); creating SQLite backup at %s",
            current_revs or "unversioned",
            head_revs,
            backup_path,
        )
        _sqlite_online_backup(sqlite_path, backup_path)
        _prune_old_backups(backup_dir)

    logger.info("Running Alembic upgrade head...")
    alembic_command.upgrade(cfg, "head")
    logger.info("Database migrations completed successfully.")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="SmartReco AI Desktop Backend Runner")
    parser.add_argument("--host", default=os.getenv("SMARTRECO_HOST", "127.0.0.1"))
    parser.add_argument(
        "--port", type=int, default=int(os.getenv("SMARTRECO_PORT", "8000"))
    )
    parser.add_argument("--data-dir", default=os.getenv("SMARTRECO_DATA_DIR"))
    parser.add_argument("--db-path", default=os.getenv("SMARTRECO_DB_PATH"))
    parser.add_argument("--log-dir", default=os.getenv("SMARTRECO_LOG_DIR"))
    parser.add_argument("--frontend-dir", default=os.getenv("SMARTRECO_FRONTEND_DIR"))
    parser.add_argument("--env-file", default=os.getenv("SMARTRECO_ENV_FILE"))
    parser.add_argument("--skip-migrations", action="store_true")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if args.data_dir:
        os.environ["SMARTRECO_DATA_DIR"] = str(Path(args.data_dir).expanduser().resolve())
    if args.db_path:
        resolved_db = Path(args.db_path).expanduser().resolve()
        resolved_db.parent.mkdir(parents=True, exist_ok=True)
        os.environ["SMARTRECO_DB_PATH"] = str(resolved_db)
        if not os.getenv("DATABASE_URL"):
            os.environ["DATABASE_URL"] = f"sqlite:///{resolved_db.as_posix()}"
    if args.log_dir:
        os.environ["SMARTRECO_LOG_DIR"] = str(Path(args.log_dir).expanduser().resolve())
    if args.frontend_dir:
        os.environ["SMARTRECO_FRONTEND_DIR"] = str(
            Path(args.frontend_dir).expanduser().resolve()
        )
    if args.env_file:
        os.environ["SMARTRECO_ENV_FILE"] = str(Path(args.env_file).expanduser().resolve())

    log_dir = Path(os.environ["SMARTRECO_LOG_DIR"]) if os.getenv("SMARTRECO_LOG_DIR") else None
    logger = _setup_early_logging(log_dir, os.getenv("LOG_LEVEL", "INFO"))

    try:
        from backend.database.connection import DATABASE_URL
        from backend.core.config import settings

        if not args.skip_migrations:
            run_safe_migrations(DATABASE_URL, logger=logger)

        from backend.main import app

        # Re-attach file logging to uvicorn loggers after alembic/backend.main setup
        _setup_early_logging(settings.LOG_DIR, settings.LOG_LEVEL)
        logger.info(
            "Starting SmartReco AI backend on http://%s:%d (env=%s)",
            args.host,
            args.port,
            settings.ENVIRONMENT,
        )

        uvicorn.run(
            app,
            host=args.host,
            port=args.port,
            log_config=None,
            access_log=True,
        )
        return 0
    except Exception:
        logger.exception("Fatal error starting SmartReco AI desktop backend")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
