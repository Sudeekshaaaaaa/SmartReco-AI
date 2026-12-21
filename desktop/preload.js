const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("smartrecoDesktop", {
  getStatus: () => ipcRenderer.invoke("desktop:get-status"),
  retryBackend: () => ipcRenderer.invoke("desktop:retry-backend"),
  openLogsFolder: () => ipcRenderer.invoke("desktop:open-logs"),
  onStatusUpdate: (callback) => {
    if (typeof callback !== "function") {
      return () => {};
    }
    const listener = (_event, payload) => {
      callback(payload);
    };
    ipcRenderer.on("desktop:status", listener);
    return () => {
      ipcRenderer.removeListener("desktop:status", listener);
    };
  },
});
