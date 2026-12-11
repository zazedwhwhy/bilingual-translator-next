import { contextBridge, ipcRenderer } from "electron";
import type { Bridge } from "./api.ts";
const bridge: Bridge = {
  mac: process.platform === "darwin",
  reviewCards: true,
  study: (cmd, payload) => ipcRenderer.invoke("folio:study", cmd, payload),
  changes: (listener) => {
    ipcRenderer.on("folio:changed", () => listener());
  },
  startDaily: listener => { ipcRenderer.on("folio:start-daily", () => listener()); },
  quickCapture: listener => { ipcRenderer.on("folio:quick-capture", () => listener()); },
  lookup: (text) => ipcRenderer.invoke("folio:lookup", text),
  connect: (c) => ipcRenderer.invoke("folio:connect", c),
  disconnect: () => ipcRenderer.invoke("folio:disconnect"),
  status: () => ipcRenderer.invoke("folio:status"),
  assist: (q) => ipcRenderer.invoke("folio:assist", q),
  clipboard: () => ipcRenderer.invoke("folio:clipboard"),
  browserFolder: () => ipcRenderer.invoke("folio:folder"),
};
contextBridge.exposeInMainWorld("folio", bridge);
