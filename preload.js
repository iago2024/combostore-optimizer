const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("optimizerApi", {
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  aiSaveKey: key => ipcRenderer.invoke('ai:saveKey', key),
  aiAnalyze: (goal, source) => ipcRenderer.invoke('ai:analyze', goal, source),
  aiApply: (ids, mode) => ipcRenderer.invoke('ai:apply', ids, mode),
  aiCancel: () => ipcRenderer.invoke('ai:cancel'),
  winControl: (action) => ipcRenderer.invoke("win:control", action),
  getSystemInfo: () => ipcRenderer.invoke("sys:info"),
  getHardwareMonitor: () => ipcRenderer.invoke("hw:monitor"),
  runPowerShell: (id, script) => ipcRenderer.invoke("ps:run", { id, script }),
  trimRam: (opts) => ipcRenderer.invoke("ram:trim", opts || {}),
  getRamProcesses: () => ipcRenderer.invoke("ram:processes"),
  boostProcess: (pid, action) => ipcRenderer.invoke("ram:boostProcess", { pid, action }),
  importUltraPowerPlan: () => ipcRenderer.invoke("power:importUltra"),
  scanDisk: (targetPath) => ipcRenderer.invoke("disk:scan", targetPath),
  openPath: (targetPath) => ipcRenderer.invoke("shell:openPath", targetPath),
  openExternal: (url) => ipcRenderer.invoke("shell:openExternal", url),
  pickWallpaper: () => ipcRenderer.invoke("dialog:pickWallpaper"),
  getAppList: () => ipcRenderer.invoke("apps:list"),
  uninstallApp: (kind, target) => ipcRenderer.invoke("apps:uninstall", { kind, target }),
  getConfig: () => ipcRenderer.invoke("cfg:get"),
  saveConfig: (partial) => ipcRenderer.invoke("cfg:save", partial),
  setStartup: (enabled) => ipcRenderer.invoke("cfg:setStartup", enabled),
  getRealtimeStats: () => ipcRenderer.invoke("rt:stats"),
  demoteHeavyNow: () => ipcRenderer.invoke("rt:demoteNow"),
  restoreAllPriorities: () => ipcRenderer.invoke("rt:restoreAll"),
  listAllProcesses: () => ipcRenderer.invoke("rt:listAllProcesses"),
  getForegroundProcess: () => ipcRenderer.invoke("rt:getForeground"),
  applyCpuRealtime: (setting, value) => ipcRenderer.invoke("cpu:applyRealtime", { setting, value }),
  onLog: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on("opt:log", handler)
    return () => ipcRenderer.removeListener("opt:log", handler)
  },
  onConfigChanged: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on("opt:configChanged", handler)
    return () => ipcRenderer.removeListener("opt:configChanged", handler)
  },
})
