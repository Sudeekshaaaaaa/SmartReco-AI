# System Architecture — SmartReco AI

## Layered Backend Architecture

```text
HTTP Request
   │
   ▼
Middleware (backend/main.py)
   │  X-Request-ID correlation, timing, security headers, CORS
   ▼
FastAPI Routes (/api/v1/* + backward-compatible /api/*)
   │  Request/Response validation via Pydantic (backend/schemas/)
   │  Auth & RBAC dependencies (backend/core/dependencies.py)
   │  Rate limiting (backend/utils/rate_limiter.py)
   ▼
Service Layer (backend/services/)
   │  Business rules, transactions, domain exceptions
   ├──► Repository Layer (backend/repositories/) ──► SQLAlchemy ORM (backend/models/) ──► DB
   └──► ML Engine (backend/ml/) ──► Pandas / NumPy / Scikit-learn
```

### Key Design Decisions
- **API Versioning**: All routes are mounted canonically at `/api/v1` via `backend/api/router.py`, while `/api` remains mounted (`include_in_schema=False`) for seamless backward compatibility.
- **Database Portability**: SQLAlchemy 2.0 ORM and Alembic (`0001`–`0004`, `render_as_batch=True` for SQLite) support local `database/smartreco.db` and PostgreSQL (`psycopg`).
- **SQLite Integrity**: `backend/database/connection.py` attaches a SQLAlchemy `connect` event listener enabling `PRAGMA foreign_keys=ON` and `PRAGMA journal_mode=WAL` for SQLite connections.
- **Structured Logging & Health**: `backend/core/logging.py` provides `request_id`-correlated text or JSON logs, while `GET /health` and `GET /api/v1/health` execute `SELECT 1` to report real database readiness (`200` or `503`).
- **Exception Normalization**: `backend/core/exceptions.py` registers global handlers for `HTTPException`, `RequestValidationError`, and unhandled `Exception` to return safe JSON payloads without leaking stack traces.
- **Modular Frontend**: `frontend/src/App.tsx` composes custom hooks (`useAuth`, `useCatalog`, `useCommerce`), shared `ProductImage` (`onError` fallback), and lazy-loaded `AnalyticsDashboard` while delegating API calls to `src/services/*` and UI views to `src/components/*`.
