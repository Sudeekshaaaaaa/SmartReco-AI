# Deployment & Operations Guide — SmartReco AI

## 1. Environment Configuration

Copy `.env.example` to `.env` and replace all placeholder values before running in production:

```powershell
Copy-Item .env.example .env
```

Generate a strong `SECRET_KEY` (minimum 32 characters required when `ENVIRONMENT=production`):

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
```

Never commit `.env` or real database credentials to version control.

---

## 2. Local Development on Windows

### Backend (SQLite `database/smartreco.db`)

```powershell
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe backend.main:app --reload --port 8000
```

### Frontend

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

---

## 3. PostgreSQL Setup & Alembic Migrations

To run SmartReco AI against PostgreSQL instead of SQLite:

1. Create a PostgreSQL database and user (e.g. `smartreco`).
2. Set `DATABASE_URL` in `.env`:
   ```dotenv
   DATABASE_URL=postgresql+psycopg://<username>:<password>@localhost:5432/smartreco
   ```
3. Apply all Alembic migrations (`0001` through `0004`):
   ```powershell
   .\.venv\Scripts\alembic.exe upgrade head
   ```
4. Optionally create an administrator account:
   ```powershell
   .\.venv\Scripts\python.exe scripts\create_admin.py
   ```

---

## 4. Docker Compose Deployment (PostgreSQL + Backend + Frontend)

The Compose stack includes:
- `db` (`postgres:16-alpine`) with persistent `postgres_data` volume and `pg_isready` health check.
- `backend` ([docker/Dockerfile.backend](../docker/Dockerfile.backend)) running `alembic upgrade head` on startup followed by `uvicorn` on port `8000`.
- `frontend` ([docker/Dockerfile.frontend](../docker/Dockerfile.frontend)) serving the Vite production build via Nginx ([docker/nginx.conf](../docker/nginx.conf)) on port `8080` and proxying `/api/` and `/health` to `backend:8000`.

Configure `.env` (`SECRET_KEY`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `ENVIRONMENT=production`), then run:

```powershell
docker compose up -d --build
docker compose ps
```

Verify live health and database connectivity:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8080/health"
```

Expected response:
```json
{
  "status": "healthy",
  "service": "SmartReco AI Backend",
  "version": "2.1.0",
  "database": "connected"
}
```
