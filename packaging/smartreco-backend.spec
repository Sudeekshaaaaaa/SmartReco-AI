# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller --onedir specification for the SmartReco AI FastAPI backend."""

import os
from PyInstaller.utils.hooks import collect_data_files, collect_submodules

block_cipher = None

SPEC_DIR = os.path.abspath(SPECPATH)
PROJECT_ROOT = os.path.abspath(os.path.join(SPEC_DIR, ".."))

backend_submodules = [
    mod
    for mod in collect_submodules("backend")
    if not mod.startswith("backend.tests")
]

hiddenimports = sorted(
    set(
        backend_submodules
        + [
            "uvicorn.logging",
            "uvicorn.loops",
            "uvicorn.loops.auto",
            "uvicorn.protocols",
            "uvicorn.protocols.http",
            "uvicorn.protocols.http.auto",
            "uvicorn.protocols.http.h11_impl",
            "uvicorn.protocols.http.httptools_impl",
            "uvicorn.protocols.websockets",
            "uvicorn.protocols.websockets.auto",
            "uvicorn.lifespan",
            "uvicorn.lifespan.on",
            "sqlalchemy.dialects.sqlite",
            "sqlalchemy.sql.default_comparator",
            "alembic",
            "alembic.runtime.migration",
            "alembic.script",
            "email_validator",
            "jose",
            "cryptography",
            "httpx",
            "multipart",
            "python_multipart",
            "scipy._lib.messagestream",
            "sklearn.metrics.pairwise",
            "sklearn.utils._cython_blas",
            "sklearn.neighbors._typedefs",
            "sklearn.utils._weight_vector",
        ]
    )
)

datas = [
    (os.path.join(PROJECT_ROOT, "alembic.ini"), "."),
    (
        os.path.join(PROJECT_ROOT, "backend", "database", "migrations"),
        os.path.join("backend", "database", "migrations"),
    ),
]
datas += collect_data_files("email_validator")

excludes = [
    "backend.tests",
    "pytest",
    "_pytest",
    "coverage",
    "ruff",
    "mlflow",
    "mlflow_skinny",
    "mlflow_tracing",
    "matplotlib",
    "plotly",
    "PIL",
    "pillow",
    "Flask",
    "flask",
    "flask_cors",
    "waitress",
    "werkzeug",
    "docker",
    "git",
    "gitdb",
    "databricks",
    "databricks_sdk",
    "pyarrow",
    "redis",
    "implicit",
    "skops",
    "prometheus_client",
    "pip",
    "pip_audit",
    "pip_api",
    "pip_requirements_parser",
    "pip_tools",
    "cyclonedx",
    "tkinter",
    "PyInstaller",
]

a = Analysis(
    [os.path.join(PROJECT_ROOT, "backend", "desktop_runner.py")],
    pathex=[PROJECT_ROOT],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="smartreco-backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="smartreco-backend",
)
