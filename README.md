# SmartReco AI – Intelligent E-Commerce Product Recommendation System Using Collaborative Filtering

SmartReco AI is a full-stack e-commerce application powered by **FastAPI**, **SQLAlchemy**, **SQLite / PostgreSQL**, **Scikit-learn / Pandas / NumPy**, and **React + TypeScript + Vite**. It combines role-based access control, full product/order/wishlist/cart/review workflows, live database analytics, and a hybrid collaborative-filtering recommendation engine with cold-start handling and leak-free offline evaluation.

---

## Implemented Features

- **Authentication, API Versioning & Security**:
  - Canonical `/api/v1` endpoints with backward-compatible `/api` aliases (`GET /health` and `GET /api/v1/health` verify live DB connectivity).
  - Customer registration, login, session rehydration (`/api/v1/auth/me`), and server-side JWT revocation on logout (`/api/v1/auth/logout`).
  - `hashlib.scrypt` password hashing with random 16-byte salts, HS256 JWTs with `type: "access"` validation, security response headers, structured request-ID logging, and sliding-window rate limiting on auth and write routes.
- **Product & User Management**:
  - Paginated catalog (`/api/v1/products/catalog`) with 100+ database-backed products across 12 retail categories, brand and discount support, search (name, brand, category, description), category filter, in-stock filter, sorting (`newest`, `popularity`, `rating`, `price_asc`, `price_desc`), and aggregated review ratings.
  - Idempotent catalog seeding via `scripts/seed_catalog.py` (`--dry-run` supported) preserving existing records.
  - Admin product creation, editing, soft-deactivation, reactivation, and paginated/searchable user management (`/api/v1/users/paginated`).
- **Customer Interaction Tracking**:
  - Tracks `view`, `click`, `wishlist`, `cart`, `purchase`, and `rating` events with timestamps, 60-second `view`/`click` deduplication, and review/order-cancellation sync.
  - Direct client-submitted `purchase` events are rejected (`400`); genuine `purchase` interactions are recorded automatically during transactional order checkout.
- **Collaborative Filtering & Hybrid Recommendation Engine**:
  - Time-decayed user-item preference matrix (`half_life_days = 30`) built from active customer interactions and explicit reviews.
  - **User-Based CF** (cosine similarity or masked non-zero Pearson correlation) and **Item-Based CF** (item-item cosine similarity).
  - **Hybrid Blending + Cold-Start Fallback**: Blends normalized User-CF (`0.55`), Item-CF (`0.35`), and Popularity (`0.10`), strictly excludes already-interacted products, and transparently falls back to category/catalog popularity (`is_fallback: true`) with explanations.
  - **Offline ML Evaluation** (`/api/v1/recommendations/evaluate`): Leak-free temporal per-user holdout split with cutoff timestamps (`Precision@K`, `Recall@K`, `F1@K`, `MAP@K`, `NDCG@K`, `Coverage`, `Diversity`), strictly separating live DB checks from offline benchmarks.
- **Wishlist, Shopping Cart, Transactional Checkout, Payments & Orders**:
  - Duplicate-free Wishlist, stock-validated Cart (free shipping above ₹999, MRP savings, auto-cleaning inactive items, and stock warnings), multi-step Checkout with `idempotency_key`, Cash on Delivery (COD), and optional Razorpay sandbox integration with HMAC-SHA256 verification (explicitly marked unconfigured when keys are absent).
  - Transactional Orders with unique `order_number`, full item & address snapshots, `OrderStatusHistory` tracking timeline (`pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`), atomic stock updates & restoration on cancel, reorder workflow, and 1–5 star Reviews.
- **Admin Operations & Analytics**:
  - Order Management with search by order number, status/payment/date filters, permitted status transition enforcement, and authorized COD payment collection marking.
  - Real-time database analytics (`/api/v1/analytics/overview`) distinguishing paid revenue from pending COD receivables and cancelled orders, with best-selling products, category-wise sales, monthly sales trends, recent orders, and recommendation analytics.

---

## Project Structure

```text
SmartReco-AI_clean/
├── .dockerignore
├── .env.example
├── .github/workflows/ci.yml
├── alembic.ini
├── docker-compose.yml
├── pytest.ini
├── requirements.txt
├── database/
│   └── smartreco.db
├── docker/
│   ├── Dockerfile.backend
│   ├── Dockerfile.frontend
│   └── nginx.conf
├── docs/
│   ├── API_REFERENCE.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   ├── DEPLOYMENT.md
│   └── RECOMMENDATION_ENGINE.md
├── backend/
│   ├── main.py
│   ├── api/
│   │   ├── router.py
│   │   └── routes/
│   ├── core/
│   ├── database/migrations/
│   ├── ml/
│   ├── models/
│   ├── repositories/
│   ├── schemas/
│   ├── services/
│   ├── tests/
│   └── utils/
├── frontend/
│   ├── package.json
│   ├── playwright.config.ts
│   ├── vitest.config.ts
│   └── src/
│       ├── App.tsx
│       ├── App.css
│       ├── components/
│       ├── hooks/
│       ├── services/
│       ├── test/
│       └── types/
└── scripts/
    ├── catalog_data.py
    ├── create_admin.py
    ├── reset_admin_password.py
    └── seed_catalog.py
```

---

## Installation & Running (Windows PowerShell)

### 1. Environment Configuration
```powershell
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
```
Update `SECRET_KEY` (and PostgreSQL variables if deploying with Docker/PostgreSQL) in `.env`.

### 2. Backend Setup, Database Migrations & Catalog Seeding
```powershell
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe scripts\seed_catalog.py
.\.venv\Scripts\uvicorn.exe backend.main:app --reload --port 8000
```
OpenAPI documentation: `http://127.0.0.1:8000/docs`.

### 3. Frontend Setup & Development Server
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```
Frontend runs at `http://localhost:5173`.

### 4. Docker Compose (PostgreSQL + Backend + Frontend)
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for full PostgreSQL and Docker Compose deployment instructions:
```powershell
docker compose up -d --build
```

### 5. Standalone Windows Desktop Application & Installer
SmartReco AI can also be built and installed as a standalone Windows x64 desktop application (Electron + PyInstaller backend + NSIS `.exe` installer) with automatic backend startup and persistent SQLite storage in `%APPDATA%\SmartReco AI\`.

```powershell
# Launch desktop shell in unpacked local mode (after frontend & backend builds)
cd desktop
npm.cmd start

# Build complete frontend + standalone backend + Windows x64 NSIS installer (.exe)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build_desktop.ps1
```

- **Generated Installer**: `packaging/installer/SmartReco-AI-Setup-2.1.0-x64.exe`
- **Full Desktop Guide**: See [docs/DESKTOP_APP.md](docs/DESKTOP_APP.md) for architecture, `%APPDATA%\SmartReco AI\` database/config/log locations, backup & restore, optional Razorpay setup, troubleshooting, and uninstallation.

---

## Testing & Verification Commands

```powershell
# Backend syntax compilation & pytest suite
.\.venv\Scripts\python.exe -m compileall -q backend scripts
.\.venv\Scripts\pytest.exe -v

# Frontend lint, TypeScript + production build, and Vitest suite
cd frontend
npm.cmd run lint
npm.cmd run build
npx.cmd vitest run
```

---

## Limitations & Future Enhancements

- **In-memory rate limiting and token blocklist**: `SlidingWindowRateLimiter` and `TokenBlocklist` live in process memory; multi-worker deployments should back both with Redis.
- **Offline ML evaluation data requirements**: Live DB evaluation requires at least 2 active customers with 2 or more distinct interacted products each; when sparser, `/api/v1/recommendations/evaluate` returns `insufficient_data` rather than fabricating metrics.
- **Order checkout**: Checkout reserves stock and records purchase interactions without charging an external payment gateway.
