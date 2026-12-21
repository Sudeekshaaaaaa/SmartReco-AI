"use strict";

const { app, BrowserWindow, Menu, ipcMain, session, shell } = require("electron");
const { execFile, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

app.setName("SmartReco AI");

const WINDOW_TITLE = "SmartReco AI \u2013 E-Commerce Recommendation System";
const HEALTH_POLL_INTERVAL_MS = 250;
const HEALTH_TIMEOUT_MS = 35000;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let backendProcess = null;
let backendPid = null;
let backendShutdownPromise = null;
let allowedAppOrigin = null;
let isQuitting = false;
let bootInFlight = false;

const splashFilePath = path.join(__dirname, "splash.html");
const errorFilePath = path.join(__dirname, "error.html");
const splashFileUrl = pathToFileURL(splashFilePath).href;
const errorFileUrl = pathToFileURL(errorFilePath).href;

let shellStatus = {
  phase: "starting",
  message: "Initializing SmartReco AI...",
  detail: "Preparing local recommendation engine and database",
  errorDetail: "",
  logPath: "",
};

function appendDesktopLog(logsDir, message) {
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    const line = `${new Date().toISOString()} | DESKTOP | ${message}\n`;
    fs.appendFileSync(path.join(logsDir, "desktop.log"), line, "utf8");
  } catch {
    // Best-effort diagnostic logging only
  }
}

function updateShellStatus(patch) {
  shellStatus = { ...shellStatus, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      const currentUrl = mainWindow.webContents.getURL();
      if (currentUrl === splashFileUrl || currentUrl === errorFileUrl) {
        mainWindow.webContents.send("desktop:status", shellStatus);
      }
    } catch {
      // Ignore transient renderer disposal
    }
  }
}

function isTrustedShellFrame(frame) {
  if (!frame || !frame.url) return false;
  return frame.url === splashFileUrl || frame.url === errorFileUrl;
}

function resolvePaths() {
  const userDataDir = app.getPath("userData");
  const dbDir = path.join(userDataDir, "database");
  const dbPath = path.join(dbDir, "smartreco.db");
  const logsDir = path.join(userDataDir, "logs");
  const configDir = path.join(userDataDir, "config");
  const runtimeEnvPath = path.join(configDir, "runtime.env");

  const backendExe = app.isPackaged
    ? path.join(process.resourcesPath, "backend", "smartreco-backend.exe")
    : path.join(
        __dirname,
        "..",
        "packaging",
        "dist",
        "smartreco-backend",
        "smartreco-backend.exe"
      );

  const frontendDistDir = app.isPackaged
    ? path.join(process.resourcesPath, "frontend", "dist")
    : path.join(__dirname, "..", "frontend", "dist");

  const seedDbPath = app.isPackaged
    ? path.join(process.resourcesPath, "seed", "smartreco.db")
    : path.join(__dirname, "assets", "seed", "smartreco.db");

  return {
    userDataDir,
    dbDir,
    dbPath,
    logsDir,
    configDir,
    runtimeEnvPath,
    backendExe,
    frontendDistDir,
    seedDbPath,
  };
}

function parseEnvFile(content) {
  const entries = new Map();
  const order = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = rawLine.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = rawLine.slice(0, eqIndex).trim();
    const val = rawLine.slice(eqIndex + 1).trim();
    if (!entries.has(key)) {
      order.push(key);
    }
    entries.set(key, val);
  }
  return { entries, order };
}

function ensureRuntimeEnv(runtimeEnvPath) {
  let existing = "";
  if (fs.existsSync(runtimeEnvPath)) {
    existing = fs.readFileSync(runtimeEnvPath, "utf8");
  }
  const { entries, order } = parseEnvFile(existing);
  let modified = !fs.existsSync(runtimeEnvPath);

  const setDefault = (key, value) => {
    if (!entries.has(key) || !entries.get(key)) {
      entries.set(key, value);
      if (!order.includes(key)) order.push(key);
      modified = true;
    }
  };

  setDefault("APP_NAME", "SmartReco AI");
  setDefault("ENVIRONMENT", "production");
  setDefault("ALGORITHM", "HS256");
  setDefault("ACCESS_TOKEN_EXPIRE_MINUTES", "60");
  setDefault("LOG_LEVEL", "INFO");
  setDefault("LOG_FORMAT", "json");

  const currentSecret = entries.get("SECRET_KEY") || "";
  if (
    currentSecret.length < 32 ||
    currentSecret.includes("change-this") ||
    currentSecret.includes("development-only")
  ) {
    entries.set("SECRET_KEY", crypto.randomBytes(48).toString("base64url"));
    if (!order.includes("SECRET_KEY")) order.push("SECRET_KEY");
    modified = true;
  }

  if (modified) {
    const lines = [
      "# SmartReco AI Desktop Runtime Configuration",
      "# Managed automatically; optional Razorpay keys can be added below if needed.",
      ...order.map((k) => `${k}=${entries.get(k)}`),
      "",
    ];
    fs.writeFileSync(runtimeEnvPath, lines.join("\n"), {
      encoding: "utf8",
      mode: 0o600,
    });
  }
}

function ensureUserDataInitialized(paths) {
  fs.mkdirSync(paths.dbDir, { recursive: true });
  fs.mkdirSync(paths.logsDir, { recursive: true });
  fs.mkdirSync(paths.configDir, { recursive: true });

  // First-launch database initialization: never overwrite an existing user database.
  const hasExistingDb =
    fs.existsSync(paths.dbPath) && fs.statSync(paths.dbPath).size > 0;
  if (!hasExistingDb) {
    if (!fs.existsSync(paths.seedDbPath)) {
      throw new Error(`Initial database snapshot not found: ${paths.seedDbPath}`);
    }
    const tempCopyPath = `${paths.dbPath}.init.tmp`;
    fs.copyFileSync(paths.seedDbPath, tempCopyPath);
    fs.renameSync(tempCopyPath, paths.dbPath);
    appendDesktopLog(
      paths.logsDir,
      `Initialized first-launch database at ${paths.dbPath}`
    );
  }

  ensureRuntimeEnv(paths.runtimeEnvPath);
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolve(port);
      });
    });
  });
}

function checkHealthOnce(port) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: "127.0.0.1",
        port,
        path: "/health",
        timeout: 2000,
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          if (res.statusCode !== 200) {
            resolve(false);
            return;
          }
          try {
            const parsed = JSON.parse(raw);
            resolve(
              parsed &&
                parsed.status === "healthy" &&
                parsed.database === "connected"
            );
          } catch {
            resolve(false);
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => {
      resolve(false);
    });
  });
}

function readLogTail(logFilePath, maxLines = 20) {
  try {
    if (!fs.existsSync(logFilePath)) {
      return "No backend.log output was written yet.";
    }
    const content = fs.readFileSync(logFilePath, "utf8");
    const lines = content
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0);
    if (lines.length === 0) {
      return "backend.log is empty.";
    }
    return lines.slice(-maxLines).join("\n");
  } catch (err) {
    return `Unable to read backend.log: ${err.message}`;
  }
}

function waitForBackendReady(port, childProc, logsDir) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + HEALTH_TIMEOUT_MS;
    let settled = false;
    let pollTimer = null;

    const cleanup = () => {
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      childProc.removeListener("exit", onEarlyExit);
      childProc.removeListener("error", onChildError);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onEarlyExit = (code, signal) => {
      const logTail = readLogTail(path.join(logsDir, "backend.log"));
      fail(
        new Error(
          `Backend process exited prematurely (code=${code}, signal=${signal}).\n\n${logTail}`
        )
      );
    };

    const onChildError = (err) => {
      fail(new Error(`Failed to launch backend executable: ${err.message}`));
    };

    childProc.once("exit", onEarlyExit);
    childProc.once("error", onChildError);

    const poll = async () => {
      if (settled) return;
      const healthy = await checkHealthOnce(port);
      if (settled) return;

      if (healthy) {
        settled = true;
        cleanup();
        resolve();
        return;
      }

      if (Date.now() >= deadline) {
        const logTail = readLogTail(path.join(logsDir, "backend.log"));
        fail(
          new Error(
            `Backend health check timed out after ${HEALTH_TIMEOUT_MS / 1000}s.\n\n${logTail}`
          )
        );
        return;
      }

      pollTimer = setTimeout(poll, HEALTH_POLL_INTERVAL_MS);
    };

    poll();
  });
}

function stopBackendProcess() {
  if (backendShutdownPromise) {
    return backendShutdownPromise;
  }

  const proc = backendProcess;
  const pid = backendPid;
  if (!proc || proc.exitCode !== null || !pid) {
    backendProcess = null;
    backendPid = null;
    return Promise.resolve();
  }

  backendShutdownPromise = new Promise((resolve) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      backendProcess = null;
      backendPid = null;
      backendShutdownPromise = null;
      resolve();
    };

    const fallbackTimer = setTimeout(() => {
      if (process.platform === "win32") {
        execFile(
          "taskkill.exe",
          ["/PID", String(pid), "/T", "/F"],
          { windowsHide: true },
          () => finish()
        );
      } else {
        try {
          proc.kill("SIGKILL");
        } catch {
          // Ignore if already exited
        }
        finish();
      }
    }, 2500);

    proc.once("exit", () => {
      clearTimeout(fallbackTimer);
      finish();
    });

    try {
      proc.kill("SIGTERM");
    } catch {
      clearTimeout(fallbackTimer);
      finish();
    }
  });

  return backendShutdownPromise;
}

function buildSanitizedBackendEnv(paths, port) {
  const dbUrl = `sqlite:///${paths.dbPath.replace(/\\/g, "/")}`;
  const env = {
    SYSTEMROOT: process.env.SYSTEMROOT || "C:\\Windows",
    WINDIR: process.env.WINDIR || "C:\\Windows",
    TEMP: process.env.TEMP || app.getPath("temp"),
    TMP: process.env.TMP || app.getPath("temp"),
    PATH: "C:\\Windows\\System32;C:\\Windows",
    APPDATA: process.env.APPDATA || "",
    LOCALAPPDATA: process.env.LOCALAPPDATA || "",
    ENVIRONMENT: "production",
    SMARTRECO_ENV_FILE: paths.runtimeEnvPath,
    SMARTRECO_DATA_DIR: paths.userDataDir,
    SMARTRECO_DB_PATH: paths.dbPath,
    DATABASE_URL: dbUrl,
    SMARTRECO_LOG_DIR: paths.logsDir,
    SMARTRECO_FRONTEND_DIR: paths.frontendDistDir,
    CORS_ORIGINS: `http://127.0.0.1:${port}`,
  };
  return env;
}

async function bootBackendAndLoadApp() {
  if (bootInFlight) return;
  bootInFlight = true;

  const paths = resolvePaths();
  const backendLogPath = path.join(paths.logsDir, "backend.log");

  try {
    await stopBackendProcess();

    updateShellStatus({
      phase: "initializing",
      message: "Preparing SmartReco AI workspace...",
      detail: "Checking database and secure configuration",
      errorDetail: "",
      logPath: backendLogPath,
    });

    ensureUserDataInitialized(paths);

    if (!fs.existsSync(paths.backendExe)) {
      throw new Error(
        `Backend executable not found at:\n${paths.backendExe}\n\nBuild the standalone backend first.`
      );
    }

    const indexHtmlPath = path.join(paths.frontendDistDir, "index.html");
    if (!fs.existsSync(indexHtmlPath)) {
      throw new Error(
        `Production frontend build not found at:\n${paths.frontendDistDir}\n\nRun the frontend production build first.`
      );
    }

    updateShellStatus({
      phase: "starting_backend",
      message: "Starting SmartReco AI backend...",
      detail: "Launching local FastAPI service and running schema checks",
    });

    const port = await findFreePort();
    allowedAppOrigin = `http://127.0.0.1:${port}`;
    const childEnv = buildSanitizedBackendEnv(paths, port);

    appendDesktopLog(
      paths.logsDir,
      `Launching backend exe=${paths.backendExe} on port=${port}`
    );

    const childProc = spawn(
      paths.backendExe,
      ["--host", "127.0.0.1", "--port", String(port)],
      {
        cwd: paths.userDataDir,
        env: childEnv,
        windowsHide: true,
        stdio: "ignore",
      }
    );

    backendProcess = childProc;
    backendPid = childProc.pid || null;

    childProc.on("exit", (code, signal) => {
      appendDesktopLog(
        paths.logsDir,
        `Backend process (pid=${childProc.pid}) exited code=${code} signal=${signal}`
      );
      if (backendProcess === childProc) {
        backendProcess = null;
        backendPid = null;
      }
    });

    updateShellStatus({
      phase: "waiting_health",
      message: "Connecting to recommendation engine...",
      detail: `Waiting for health check on 127.0.0.1:${port}`,
    });

    await waitForBackendReady(port, childProc, paths.logsDir);

    updateShellStatus({
      phase: "loading_ui",
      message: "Opening SmartReco AI...",
      detail: "Loading storefront and sign-in workspace",
    });

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`${allowedAppOrigin}/`);
      mainWindow.setTitle(WINDOW_TITLE);
    }
  } catch (err) {
    appendDesktopLog(paths.logsDir, `Startup failure: ${err.message}`);
    await stopBackendProcess();
    allowedAppOrigin = null;

    updateShellStatus({
      phase: "error",
      message:
        "SmartReco AI could not start its local backend service. Your database and order history are untouched.",
      detail: "Startup failed",
      errorDetail: err.message,
      logPath: backendLogPath,
    });

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadFile(errorFilePath);
      mainWindow.setTitle(WINDOW_TITLE);
    }
  } finally {
    bootInFlight = false;
  }
}

function createMainWindow() {
  const iconPath = path.join(__dirname, "assets", "icon.ico");
  mainWindow = new BrowserWindow({
    title: WINDOW_TITLE,
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    center: true,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#14213d",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on("page-title-updated", (event) => {
    event.preventDefault();
  });

  // Restrict navigation strictly to our local shell pages or active local app origin.
  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      const isShellPage =
        parsed.href === splashFileUrl || parsed.href === errorFileUrl;
      const isAppOrigin =
        Boolean(allowedAppOrigin) && parsed.origin === allowedAppOrigin;
      if (!isShellPage && !isAppOrigin) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  // Deny spawning secondary Electron windows; open trusted external HTTPS links in OS browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:") {
        shell.openExternal(url).catch(() => {});
      }
    } catch {
      // Ignore malformed URLs
    }
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadFile(splashFilePath).then(() => {
    bootBackendAndLoadApp();
  });
}

function registerIpcHandlers() {
  ipcMain.handle("desktop:get-status", (event) => {
    if (!isTrustedShellFrame(event.senderFrame)) {
      throw new Error("Unauthorized IPC caller");
    }
    return shellStatus;
  });

  ipcMain.handle("desktop:retry-backend", async (event) => {
    if (!isTrustedShellFrame(event.senderFrame)) {
      throw new Error("Unauthorized IPC caller");
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadFile(splashFilePath);
    }
    await bootBackendAndLoadApp();
    return true;
  });

  ipcMain.handle("desktop:open-logs", async (event) => {
    if (!isTrustedShellFrame(event.senderFrame)) {
      throw new Error("Unauthorized IPC caller");
    }
    const { logsDir } = resolvePaths();
    fs.mkdirSync(logsDir, { recursive: true });
    await shell.openPath(logsDir);
    return true;
  });
}

app.on("second-instance", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);

  // Deny privileged browser permission requests (camera, microphone, geolocation, etc.)
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => {
      callback(false);
    }
  );

  registerIpcHandlers();
  createMainWindow();
});

app.on("before-quit", (event) => {
  if (isQuitting) return;
  if (backendProcess && backendProcess.exitCode === null) {
    event.preventDefault();
    isQuitting = true;
    stopBackendProcess().finally(() => {
      app.quit();
    });
  }
});

app.on("window-all-closed", () => {
  app.quit();
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopBackendProcess().finally(() => {
      app.exit(0);
    });
  });
}
