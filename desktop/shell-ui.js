(() => {
  const api = window.smartrecoDesktop;
  if (!api) return;

  const statusMessageEl = document.getElementById("status-message");
  const statusDetailEl = document.getElementById("status-detail");
  const errorDetailEl = document.getElementById("error-detail");
  const logPathEl = document.getElementById("log-path");
  const retryBtn = document.getElementById("retry-btn");
  const logsBtn = document.getElementById("logs-btn");

  const applyPayload = (payload) => {
    if (!payload) return;
    if (statusMessageEl && payload.message) {
      statusMessageEl.textContent = payload.message;
    }
    if (statusDetailEl && payload.detail) {
      statusDetailEl.textContent = payload.detail;
    }
    if (errorDetailEl && payload.errorDetail) {
      errorDetailEl.textContent = payload.errorDetail;
    }
    if (logPathEl && payload.logPath) {
      logPathEl.textContent = payload.logPath;
    }
  };

  api.getStatus().then(applyPayload).catch(() => {});
  api.onStatusUpdate(applyPayload);

  if (retryBtn) {
    retryBtn.addEventListener("click", async () => {
      retryBtn.disabled = true;
      retryBtn.textContent = "Retrying...";
      try {
        await api.retryBackend();
      } finally {
        retryBtn.disabled = false;
        retryBtn.textContent = "Retry Startup";
      }
    });
  }

  if (logsBtn) {
    logsBtn.addEventListener("click", () => {
      api.openLogsFolder().catch(() => {});
    });
  }
})();
