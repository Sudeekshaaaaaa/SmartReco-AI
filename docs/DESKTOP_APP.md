# SmartReco AI – Windows Desktop Application Guide

This guide covers the standalone Windows desktop distribution of **SmartReco AI – E-Commerce Recommendation System**.

---

## 1. Desktop Architecture

```text
SmartReco AI.exe (Electron Shell, contextIsolation=true, sandbox=true)
  ├── splash.html / error.html (Local Navy & Emerald Shell UI via preload.js)
  └── Spawns child process: resources/backend/smartreco-backend.exe
        ├── FastAPI + Uvicorn (127.0.0.1:<ephemeral-free-port>, no --reload)
        ├── Collaborative Filtering & Hybrid Recommendation Engine (backend/ml)
        ├── Alembic Schema Upgrade + Automatic Pre-Migration SQLite Backup
        └── Serves built React SPA from resources/frontend/dist on same origin
```

- **Zero Runtime Prerequisites**: End users do not need Python, `.venv`, Node.js, npm, or VS Code installed.
- **Single-Instance Lock**: Opening a second instance focuses the existing SmartReco AI window instead of spawning duplicate backend processes.
- **Process Isolation & Safe Exit**: Electron tracks only the `smartreco-backend.exe` PID it launched and terminates it cleanly on exit (never touching unrelated processes).

---

## 2. User Data, Database, Configuration & Logs

All writable desktop state lives inside Windows per-user application data (`app.getPath('userData')`), never inside the read-only installation folder:

```text
%APPDATA%\SmartReco AI\
├── database\
│   ├── smartreco.db                      # Persistent SQLite database
│   └── backups\
│       └── smartreco_pre_migration_*.db  # Automatic pre-migration backups (latest 10 kept)
├── config\
│   └── runtime.env                       # Backend runtime environment & generated SECRET_KEY
└── logs\
    ├── backend.log                       # Rotating FastAPI / Uvicorn / Alembic log (5 MB x 3)
    └── desktop.log                       # Electron launcher lifecycle log
```

### First-Launch Initialization & Upgrade Safety
1. On first launch, if `database\smartreco.db` does not exist, Electron atomically copies the consolidated snapshot (`resources\seed\smartreco.db`) into `%APPDATA%\SmartReco AI\database\smartreco.db`.
2. On subsequent launches and application upgrades, the existing `smartreco.db` is **never overwritten**.
3. Before applying any new Alembic migration, `smartreco-backend.exe` creates a consistent online SQLite backup (`sqlite3.Connection.backup()`, including WAL pages) inside `database\backups\`.
4. On first launch, Electron generates a 48-byte random `SECRET_KEY` and writes `config\runtime.env` (`ENVIRONMENT=production`). Secrets stay strictly in the backend process environment and are never exposed to the renderer.

---

## 3. Enabling Razorpay Online Payments (Optional)

By default, **Cash on Delivery (COD)** is active and Razorpay credentials are left unconfigured (`online_payment_configured: false`).

To enable Razorpay sandbox or live checkout without placing secrets in frontend code:

1. Close **SmartReco AI** completely.
2. Open `%APPDATA%\SmartReco AI\config\runtime.env` in a text editor.
3. Add your backend Razorpay credentials:
   ```env
   RAZORPAY_KEY_ID=rzp_test_your_key_id
   RAZORPAY_KEY_SECRET=your_key_secret
   RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
   ```
4. Save the file and relaunch **SmartReco AI**. Only the backend reads `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`; the checkout UI fetches only public capability flags and `key_id` from `/api/v1/payments/config`.

---

## 4. Backup and Restore

### Manual Backup
1. Close **SmartReco AI** so no active transactions are open.
2. Copy `%APPDATA%\SmartReco AI\database\smartreco.db` (and any `.db-wal` / `.db-shm` files if present, or use SQLite's `.backup` command) to a safe location.

### Restore from Backup
1. Close **SmartReco AI**.
2. Remove any stale `smartreco.db-wal` / `smartreco.db-shm` sidecar files in `%APPDATA%\SmartReco AI\database\` if replacing from a standalone `.db` backup.
3. Copy your chosen backup file (for example from `database\backups\`) to `%APPDATA%\SmartReco AI\database\smartreco.db`.
4. Relaunch **SmartReco AI**.

---

## 5. Installation, Upgrading, and Uninstallation

### Installing
1. Run `SmartReco-AI-Setup-2.1.0-x64.exe`.
2. Choose your installation directory (custom path supported).
3. Launch **SmartReco AI** from the Desktop shortcut or Windows Start Menu.

### Upgrading
- Run a newer `SmartReco-AI-Setup-*.exe` installer. Your existing `%APPDATA%\SmartReco AI\database\smartreco.db` and `config\runtime.env` are preserved automatically.

### Uninstalling
- Use Windows **Settings → Apps → Installed apps → SmartReco AI – E-Commerce Recommendation System → Uninstall** (or the `Uninstall SmartReco AI.exe` inside the installation directory).
- By design (`deleteAppDataOnUninstall: false`), `%APPDATA%\SmartReco AI\` is **preserved** on uninstall so your orders, users, catalog changes, and recommendation history are not lost. Delete `%APPDATA%\SmartReco AI\` manually only if you want a complete wipe.

---

## 6. Troubleshooting

- **Backend Startup Error Screen**: Click **Open Logs Folder** on the error screen and inspect `backend.log` and `desktop.log`, then click **Retry Startup**.
- **Product Images / Fonts While Offline**: Product catalog images (`cdn.dummyjson.com`, `wikimedia.org`, `openverse.org`, `openlibrary.org`) and Google Fonts load over HTTPS when online; when offline, SmartReco AI falls back cleanly to system fonts and built-in product icon tiles.
- **Port Conflicts**: Electron automatically binds an unused ephemeral loopback port (`127.0.0.1:<port>`), so port `8000` conflicts do not block startup.
