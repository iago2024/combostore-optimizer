const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, shell, safeStorage } = require("electron")
const { createOptimizerAI } = require('./optimizer-ai')
const { createModelService: createOwnerService } = require('./owner-auth')
const { spawn } = require("node:child_process")
const fs = require("node:fs")
const net = require("node:net")
const os = require("node:os")
const path = require("node:path")

// Single-instance lock: if already running in tray, focus existing window
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

let mainWin = null
let tray = null
let isQuitting = false
let timerResChild = null

const CONFIG_DIR = path.join(app.getPath("appData"), "ComboStore Optimizer")
const CONFIG_PATH = path.join(CONFIG_DIR, "config.json")
const optimizerAI = createOptimizerAI({ root: __dirname, userData: CONFIG_DIR, safeStorage, execute: runElevatedOrDirectPs,
  ownerAvailable: () => fs.existsSync(path.join(app.getPath('appData'), 'combostore-deepseek-harness', 'private-access.json')),
  resolveOwnerKey: async () => {
    const file = path.join(app.getPath('appData'), 'combostore-deepseek-harness', 'private-access.json')
    const policy = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    const service = createOwnerService({ policy, models: [{ id: 'gpt-6.1-sol', private: true }] })
    return (await service.resolveModel('gpt-6.1-sol')).apiKey
  },
  collectHardware: async () => {
    const result = await runElevatedOrDirectPs('ai-hardware', `
$ErrorActionPreference='Stop'
$cpu=Get-CimInstance Win32_Processor | Select-Object -First 1 Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed
$gpu=@(Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,AdapterRAM)
$os=Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber,TotalVisibleMemorySize,FreePhysicalMemory
$battery=@(Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object BatteryStatus,EstimatedChargeRemaining)
$disks=@(Get-PhysicalDisk -ErrorAction SilentlyContinue | Select-Object MediaType,Size,HealthStatus)
$plan=(powercfg /getactivescheme | Out-String).Trim()
@{cpu=$cpu;gpu=$gpu;os=$os;battery=$battery;disks=$disks;powerPlan=$plan;collectedAt=(Get-Date).ToUniversalTime().ToString('o')}|ConvertTo-Json -Depth 6 -Compress
`, true)
    if (!result.ok) throw new Error('Falha ao coletar hardware: ' + (result.err || 'consulta indisponível'))
    try { return JSON.parse(result.out.slice(result.out.indexOf('{'))) }
    catch { throw new Error('A coleta de hardware não retornou dados válidos.') }
  }
})

const DEFAULT_CONFIG = {
  autoCleanOnThreshold: true,
  ramThresholdPct: 85,
  cleanStandby: true,
  cleanWorkingSets: true,
  cleanFileCache: true,
  cleanModified: true,
  cleanCombine: true,
  notifyAfterClean: true,
  autoCleanIntervalEnabled: false,
  autoCleanIntervalMin: 30,

  autoPrioEnabled: true,
  boostForeground: true,
  foregroundPriority: "AboveNormal",
  backgroundPriority: "Idle",
  heavyCpuPct: 8,
  heavyRamMB: 300,
  reduceIoPriority: true,
  ioPriorityLevel: "Low",
  reduceMemPriority: true,
  memPriorityLevel: "Low",
  efficiencyMode: true,

  ultraMode: false,
  ultraPaused: false,
  pinnedProcesses: [],
  demoteProcesses: [],

  cpuCStates: "Desativado",
  cpuDisableCoreParking: false,
  cpuMinStatePct: 5,
  cpuAggressiveBoost: false,
  cpuActiveCooling: false,
  cpuMmcssGames: false,
  cpuFastClockResponse: false,
  timerResolution05ms: true,

  startWithWindows: false,
  minimizeToTray: true,
}

let appConfig = { ...DEFAULT_CONFIG }
let rtStats = {
  totalProcesses: 0,
  demotedCount: 0,
  sessionFreedMB: 0,
  foregroundName: "",
  foregroundPid: 0,
  lastDemoted: [],
  tickBusy: false,
  cleanBusy: false,
  timerResActive: false,
}
let rtLoopHandle = null
let cleanIntervalHandle = null
let lastThresholdCleanMs = 0

function getIconPath() {
  return [
    path.join(__dirname, "c2x.ico"),
    path.join(process.resourcesPath || "", "app", "c2x.ico"),
    path.join(process.resourcesPath || "", "c2x.ico"),
  ].find((p) => fs.existsSync(p))
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"))
      appConfig = { ...DEFAULT_CONFIG, ...raw }
      if (!Array.isArray(appConfig.pinnedProcesses)) appConfig.pinnedProcesses = []
      if (!Array.isArray(appConfig.demoteProcesses)) appConfig.demoteProcesses = []
    }
  } catch {
    appConfig = { ...DEFAULT_CONFIG }
  }
  return appConfig
}

function saveConfig(next) {
  if (next && typeof next === "object") {
    appConfig = { ...appConfig, ...next }
  }
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true })
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(appConfig, null, 2), "utf8")
  } catch (e) {
    emitLog("config", `Erro ao salvar config.json: ${e.message}`, "err")
  }
  setupCleanInterval()
  syncTimerResolutionDaemon()
  updateTrayMenu()
  return appConfig
}

function emitLog(id, line, level = "info") {
  if (mainWin && !mainWin.isDestroyed()) {
    const now = new Date()
    const ts = now.toTimeString().slice(0, 8)
    mainWin.webContents.send("opt:log", { id, line, level, ts })
  }
}

function showNotification(title, body) {
  try {
    if (Notification.isSupported()) {
      new Notification({ title, body, icon: getIconPath() }).show()
    }
  } catch {}
}

function runElevatedOrDirectPs(id, script, quiet = false) {
  return new Promise((resolve) => {
    if (typeof script !== 'string' || !script.trim() || script.length > 2 * 1024 * 1024) return resolve({ ok: false, code: -1, out: '', err: 'Comando inválido.' })
    const tmpFile = path.join(os.tmpdir(), `combo_opt_${Date.now()}_${Math.random().toString(36).slice(2)}.ps1`)
    fs.writeFileSync(tmpFile, "\uFEFF" + script, "utf8")
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmpFile],
      { windowsHide: true },
    )
    let out = ""
    let err = ""
    let settled = false
    const finish = result => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      try { fs.unlinkSync(tmpFile) } catch {}
      resolve(result)
    }
    const timeout = setTimeout(() => {
      finish({ ok: false, code: -1, out, err: 'Tempo limite de 120 segundos atingido. Verifique o estado antes de repetir o ajuste.' })
      try { child.kill() } catch {}
    }, 120000)
    child.stdout.on("data", (buf) => {
      const txt = buf.toString("utf8")
      out += txt
      if (!quiet) txt.split(/\r?\n/).filter(Boolean).forEach((l) => emitLog(id, l, "info"))
    })
    child.stderr.on("data", (buf) => {
      const txt = buf.toString("utf8")
      err += txt
      if (!quiet) txt.split(/\r?\n/).filter(Boolean).forEach((l) => emitLog(id, l, "warn"))
    })
    child.on("close", (code) => {
      finish({ ok: code === 0, code: code ?? -1, out, err })
    })
    child.on("error", (e) => {
      finish({ ok: false, code: -1, out, err: e.message })
    })
  })
}

// ==================== REAL-TIME 0.5ms TIMER RESOLUTION DAEMON (COMBO 2X) ====================
function syncTimerResolutionDaemon() {
  if (appConfig.timerResolution05ms) {
    if (timerResChild && !timerResChild.killed) {
      rtStats.timerResActive = true
      return
    }
    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ComboTimerRes {
    [DllImport("ntdll.dll", SetLastError = true)]
    public static extern int NtSetTimerResolution(uint DesiredResolution, bool SetResolution, out uint CurrentResolution);
    public static uint Enable() {
        uint cur = 0;
        NtSetTimerResolution(5000, true, out cur);
        return cur;
    }
}
"@
$cur = [ComboTimerRes]::Enable()
Write-Output "TIMER_RES_OK:$cur"
while ($true) { Start-Sleep -Seconds 30 }
`
    const tmpFile = path.join(os.tmpdir(), `combo_timer_res_${process.pid}.ps1`)
    fs.writeFileSync(tmpFile, "\uFEFF" + ps, "utf8")
    timerResChild = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmpFile], {
      windowsHide: true,
    })
    rtStats.timerResActive = true
    timerResChild.stdout.on("data", (buf) => {
      const t = buf.toString("utf8").trim()
      if (t.includes("TIMER_RES_OK:")) {
        emitLog("timer-res", `Timer Resolution 0.5ms ATIVO (${t.split(":")[1]} x 100ns).`, "ok")
      }
    })
    timerResChild.on("exit", () => {
      rtStats.timerResActive = false
      timerResChild = null
      try { fs.unlinkSync(tmpFile) } catch {}
    })
  } else {
    stopTimerResolutionDaemon()
  }
}

function stopTimerResolutionDaemon() {
  if (timerResChild && !timerResChild.killed) {
    try { timerResChild.kill() } catch {}
  }
  timerResChild = null
  rtStats.timerResActive = false
}

// ==================== NATIVE 5-LEVEL KERNEL RAM CLEANER ====================
async function performRamTrim(opts = {}, reason = "manual") {
  if (rtStats.cleanBusy) {
    return { ok: false, freedMB: 0, freeAfterGB: +(os.freemem() / 1024 ** 3).toFixed(2), log: "Limpeza já em andamento." }
  }
  rtStats.cleanBusy = true
  try {
    const before = os.freemem()
    const doWs = opts.workingSets ?? appConfig.cleanWorkingSets ?? true
    const doFileCache = opts.fileCache ?? appConfig.cleanFileCache ?? true
    const doStandby = opts.standby ?? appConfig.cleanStandby ?? true
    const doModified = opts.modified ?? appConfig.cleanModified ?? true
    const doCombine = opts.combine ?? appConfig.cleanCombine ?? true
    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class ComboMemEngine {
    [DllImport("psapi.dll")]
    public static extern bool EmptyWorkingSet(IntPtr hProcess);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool SetSystemFileCacheSize(IntPtr MinimumFileCacheSize, IntPtr MaximumFileCacheSize, uint Flags);

    [DllImport("ntdll.dll")]
    public static extern int NtSetSystemInformation(int SystemInformationClass, ref int SystemInformation, int SystemInformationLength);

    [DllImport("ntdll.dll")]
    public static extern int NtSetSystemInformation(int SystemInformationClass, ref MEMORY_COMBINE_INFORMATION_EX SystemInformation, int SystemInformationLength);

    [StructLayout(LayoutKind.Sequential)]
    public struct MEMORY_COMBINE_INFORMATION_EX {
        public IntPtr Handle;
        public UIntPtr PagesCombined;
        public uint Flags;
    }

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);

    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    public static extern bool LookupPrivilegeValue(string lpSystemName, string lpName, out long lpLuid);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool AdjustTokenPrivileges(IntPtr TokenHandle, bool DisableAllPrivileges, ref TOKEN_PRIVILEGES NewState, int BufferLength, IntPtr PreviousState, IntPtr ReturnLength);

    [StructLayout(LayoutKind.Sequential)]
    public struct TOKEN_PRIVILEGES {
        public int PrivilegeCount;
        public long Luid;
        public int Attributes;
    }

    public static void EnablePrivilege(string name) {
        IntPtr hTok;
        if (OpenProcessToken(Process.GetCurrentProcess().Handle, 0x28, out hTok)) {
            long luid;
            if (LookupPrivilegeValue(null, name, out luid)) {
                var tp = new TOKEN_PRIVILEGES { PrivilegeCount = 1, Luid = luid, Attributes = 2 };
                AdjustTokenPrivileges(hTok, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero);
            }
        }
    }

    public static string CleanAll(bool doWs, bool doFileCache, bool doStandby, bool doModified, bool doCombine) {
        EnablePrivilege("SeProfileSingleProcessPrivilege");
        EnablePrivilege("SeIncreaseQuotaPrivilege");
        EnablePrivilege("SeIncreaseBasePriorityPrivilege");
        int trimmed = 0;
        if (doWs) {
            foreach (var p in Process.GetProcesses()) {
                try { if (EmptyWorkingSet(p.Handle)) trimmed++; } catch {}
            }
            int cmdWs = 2;
            NtSetSystemInformation(80, ref cmdWs, 4);
        }
        if (doFileCache) {
            try { SetSystemFileCacheSize((IntPtr)(-1), (IntPtr)(-1), 0); } catch {}
        }
        if (doModified) {
            int cmdMod = 3;
            NtSetSystemInformation(80, ref cmdMod, 4);
        }
        if (doStandby) {
            int cmdLow = 5;
            NtSetSystemInformation(80, ref cmdLow, 4);
            int cmdStandby = 4;
            NtSetSystemInformation(80, ref cmdStandby, 4);
        }
        ulong combined = 0;
        if (doCombine) {
            try {
                var info = new MEMORY_COMBINE_INFORMATION_EX();
                NtSetSystemInformation(130, ref info, Marshal.SizeOf(info));
                combined = info.PagesCombined.ToUInt64();
            } catch {}
        }
        return "WorkingSets: " + trimmed + " | FileCache: " + (doFileCache ? "OK" : "OFF") + " | Standby/Modified: " + (doStandby ? "OK" : "OFF") + " | Paginas Combinadas: " + combined;
    }
}
"@
$summary = [ComboMemEngine]::CleanAll($${doWs}, $${doFileCache}, $${doStandby}, $${doModified}, $${doCombine})
Write-Output $summary
`
    const res = await runElevatedOrDirectPs("ram-trim", ps)
    const after = os.freemem()
    const freedMB = Math.max(0, Math.round((after - before) / 1024 / 1024))
    rtStats.sessionFreedMB += freedMB
    const freeAfterGB = +(after / 1024 ** 3).toFixed(2)
    if (appConfig.notifyAfterClean) {
      showNotification("ComboStore Optimizer — RAM Limpa", `Liberado: ${freedMB} MB (${reason}) • Livre agora: ${freeAfterGB} GB`)
    }
    updateTrayMenu()
    return { ok: res.ok, freedMB, freeAfterGB, sessionFreedMB: rtStats.sessionFreedMB, log: res.out }
  } finally {
    rtStats.cleanBusy = false
  }
}

// ==================== REAL-TIME PROCESS PRIORITY / IO / PAGE / ECOQOS ENGINE ====================
async function runRealtimePriorityPass(forceDemote = false, restoreAll = false) {
  if (rtStats.tickBusy && !forceDemote && !restoreAll) return rtStats
  rtStats.tickBusy = true
  try {
    const pinnedEsc = JSON.stringify((appConfig.pinnedProcesses || []).map((s) => String(s).toLowerCase())).replace(/'/g, "''")
    const demoteEsc = JSON.stringify((appConfig.demoteProcesses || []).map((s) => String(s).toLowerCase())).replace(/'/g, "''")
    const isUltra = !!appConfig.ultraMode && !appConfig.ultraPaused && !restoreAll
    const isAuto = (!!appConfig.autoPrioEnabled || forceDemote) && !restoreAll

    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class ComboRtEngine {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetPriorityClass(IntPtr h, uint cls);
    [DllImport("ntdll.dll")] public static extern int NtSetInformationProcess(IntPtr h, int infoClass, ref int info, int len);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetProcessInformation(IntPtr h, int infoClass, ref POWER_THROTTLING_STATE info, int len);

    [StructLayout(LayoutKind.Sequential)]
    public struct POWER_THROTTLING_STATE {
        public uint Version;
        public uint ControlMask;
        public uint StateMask;
    }

    public static uint MapPriority(string p) {
        switch (p) {
            case "Idle": return 0x00000040;
            case "BelowNormal": return 0x00004000;
            case "AboveNormal": return 0x00008000;
            case "High": return 0x00000080;
            default: return 0x00000020; // Normal
        }
    }

    public static bool ApplyToPid(int pid, string prio, bool setIo, int ioLvl, bool setMem, int memLvl, bool effMode) {
        IntPtr h = OpenProcess(0x0200 | 0x1000, false, pid); // PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION
        if (h == IntPtr.Zero) return false;
        try {
            bool ok = SetPriorityClass(h, MapPriority(prio));
            if (setIo) {
                int v = ioLvl;
                NtSetInformationProcess(h, 33, ref v, 4); // ProcessIoPriority
            }
            if (setMem) {
                int v = memLvl;
                NtSetInformationProcess(h, 39, ref v, 4); // ProcessPagePriority
            }
            var pt = new POWER_THROTTLING_STATE {
                Version = 1,
                ControlMask = 1, // PROCESS_POWER_THROTTLING_EXECUTION_SPEED (EcoQoS)
                StateMask = effMode ? 1u : 0u
            };
            SetProcessInformation(h, 4, ref pt, Marshal.SizeOf(pt));
            return ok;
        } catch {
            return false;
        } finally {
            CloseHandle(h);
        }
    }
}
"@

$pinned = @()
try { $pinned = @('${pinnedEsc}' | ConvertFrom-Json) } catch { $pinned = @() }
$markedDemote = @()
try { $markedDemote = @('${demoteEsc}' | ConvertFrom-Json) } catch { $markedDemote = @() }

$defaultSafeDemote = @(
  "chrome","msedge","brave","opera","firefox","discord","spotify","onedrive","steamwebhelper",
  "epicwebhelper","teams","ms-teams","slack","searchindexer","phoneexperiencehost","widgets",
  "widgetservice","xboxpcapp","gamebar","adobeipcbroker","ccxprocess","googleupdate","edgeupdate",
  "braveupdate","nvcontainer","nvdisplay.container","cefsharp.browsersubprocess","webview2","msedgewebview2"
)

$protected = @(
  "system","idle","registry","smss","csrss","wininit","winlogon","services","lsass","svchost",
  "dwm","audiodg","explorer","combooptimizer","electron","vgc","vgtray","easyanticheat","beservice",
  "securityhealthservice","msmpeng","nissrv","antigravity","sihost","taskhostw","ctfmon","conhost",
  "fontdrvhost","runtimebroker","searchhost","shellexperiencehost","startmenuexperiencehost","powershell","pwsh"
)

$fgHwnd = [ComboRtEngine]::GetForegroundWindow()
$fgPid = [uint32]0
[ComboRtEngine]::GetWindowThreadProcessId($fgHwnd, [ref]$fgPid) | Out-Null
$fgName = ""

$procs = Get-Process -ErrorAction SilentlyContinue
$total = $procs.Count
$demoted = 0
$demotedNames = New-Object System.Collections.Generic.List[string]

$restoreAll = $${restoreAll}
$isUltra = $${isUltra}
$isAuto = $${isAuto}
$boostFg = $${!!appConfig.boostForeground}
$fgPrio = "${String(appConfig.foregroundPriority || "AboveNormal").replace(/[^a-zA-Z]/g, "")}"
$bgPrio = "${String(appConfig.backgroundPriority || "Idle").replace(/[^a-zA-Z]/g, "")}"
$heavyRamBytes = [int64](${Number(appConfig.heavyRamMB) || 300}) * 1MB
$reduceIo = $${!!appConfig.reduceIoPriority}
$ioLvl = ${appConfig.ioPriorityLevel === "VeryLow" ? 0 : 1}
$reduceMem = $${!!appConfig.reduceMemPriority}
$memLvl = ${appConfig.memPriorityLevel === "VeryLow" ? 1 : 2}
$effMode = $${!!appConfig.efficiencyMode}

foreach ($p in $procs) {
  if ($p.Id -le 4) { continue }
  $lname = $p.ProcessName.ToLowerInvariant()
  if ($p.Id -eq $fgPid) { $fgName = $p.ProcessName }

  if ($protected -contains $lname) { continue }

  if ($restoreAll) {
    [ComboRtEngine]::ApplyToPid($p.Id, "Normal", $true, 2, $true, 5, $false) | Out-Null
    continue
  }

  $isPinned = ($pinned -contains $lname)
  if ($isPinned) {
    [ComboRtEngine]::ApplyToPid($p.Id, "High", $true, 2, $true, 5, $false) | Out-Null
    continue
  }

  if ($p.Id -eq $fgPid -and $boostFg -and ($isAuto -or $isUltra)) {
    [ComboRtEngine]::ApplyToPid($p.Id, $fgPrio, $true, 2, $true, 5, $false) | Out-Null
    continue
  }

  $shouldDemote = $false
  if ($isUltra) {
    $shouldDemote = $true
  } elseif ($isAuto) {
    if (($markedDemote -contains $lname) -or ($defaultSafeDemote -contains $lname) -or ($p.WorkingSet64 -ge $heavyRamBytes)) {
      $shouldDemote = $true
    }
  }

  if ($shouldDemote) {
    $applied = [ComboRtEngine]::ApplyToPid($p.Id, $bgPrio, $reduceIo, $ioLvl, $reduceMem, $memLvl, $effMode)
    if ($applied) {
      $demoted++
      if ($demotedNames.Count -lt 40 -and -not $demotedNames.Contains($p.ProcessName)) {
        $demotedNames.Add($p.ProcessName)
      }
    }
  }
}

@{
  totalProcesses = $total
  demotedCount = $demoted
  foregroundName = $fgName
  foregroundPid = [int]$fgPid
  lastDemoted = @($demotedNames)
} | ConvertTo-Json -Compress
`
    const res = await runElevatedOrDirectPs("rt-engine", ps, true)
    if (!res.ok && res.err) {
      emitLog("rt-engine", `Erro motor tempo real: ${res.err.trim().slice(0, 220)}`, "err")
    }
    try {
      const idx = res.out.indexOf("{")
      if (idx !== -1) {
        const parsed = JSON.parse(res.out.slice(idx))
        rtStats = { ...rtStats, ...parsed }
      }
    } catch {}
    updateTrayMenu()
    return rtStats
  } finally {
    rtStats.tickBusy = false
  }
}

// ==================== APPLY CPU SETTINGS FROM CONFIG ON BOOT ====================
async function applyCpuSetting(setting, value) {
  let ps = ""
  if (setting === "cstates") {
    if (value === "Desativado") {
      ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 0 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLESTATEMAX 0 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "C-States restaurado para padrão do Windows (Desativado)."
`
    } else if (value === "Leve") {
      ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 0 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLESTATEMAX 2 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "C-States modo Leve aplicado."
`
    } else if (value === "Médio") {
      ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 0 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLESTATEMAX 1 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "C-States modo Médio aplicado."
`
    } else {
      ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 1 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "C-States modo Extremo aplicado (CPU nunca dorme — latência mínima)."
`
    }
    saveConfig({ cpuCStates: value })
  } else if (setting === "coreParking") {
    const v = value ? 100 : 10
    ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES ${v} 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "Core Parking ${value ? "DESATIVADO (100% núcleos ativos)" : "restaurado (10%)"}."
`
    saveConfig({ cpuDisableCoreParking: !!value })
  } else if (setting === "minState") {
    const pct = Math.max(0, Math.min(100, Number(value) || 5))
    ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN ${pct} 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "Estado mínimo do processador definido para ${pct}%."
`
    saveConfig({ cpuMinStatePct: pct })
  } else if (setting === "aggressiveBoost") {
    const v = value ? 2 : 1
    ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFBOOSTMODE ${v} 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "Boost de clock agressivo ${value ? "ATIVADO (Aggressive)" : "restaurado (Enabled)"}."
`
    saveConfig({ cpuAggressiveBoost: !!value })
  } else if (setting === "activeCooling") {
    const v = value ? 1 : 0
    ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR SYSCOOLPOL ${v} 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "Política de resfriamento definida para ${value ? "Ativo (prioriza cooler)" : "Passivo"}."
`
    saveConfig({ cpuActiveCooling: !!value })
  } else if (setting === "mmcss") {
    ps = value
      ? `
$p = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games"
if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
Set-ItemProperty -Path $p -Name "GPU Priority" -Type DWord -Value 8
Set-ItemProperty -Path $p -Name "Priority" -Type DWord -Value 6
Set-ItemProperty -Path $p -Name "Scheduling Category" -Type String -Value "High"
Set-ItemProperty -Path $p -Name "SFIO Priority" -Type String -Value "High"
Write-Output "MMCSS Games aplicado (GPU Priority=8, Priority=6, High)."
`
      : `
$p = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games"
if (Test-Path $p) {
  Set-ItemProperty -Path $p -Name "GPU Priority" -Type DWord -Value 2
  Set-ItemProperty -Path $p -Name "Priority" -Type DWord -Value 2
  Set-ItemProperty -Path $p -Name "Scheduling Category" -Type String -Value "Medium"
  Set-ItemProperty -Path $p -Name "SFIO Priority" -Type String -Value "Normal"
}
Write-Output "MMCSS Games restaurado para padrão."
`
    saveConfig({ cpuMmcssGames: !!value })
  } else if (setting === "fastClock") {
    ps = value
      ? `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCPOL 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTHRESH 10 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTIME 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECPOL 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECTIME 2 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "Resposta de clock rápida sob demanda ATIVADA."
`
      : `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCPOL 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTHRESH 30 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTIME 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECPOL 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECTIME 1 2>$null
powercfg /setactive SCHEME_CURRENT
Write-Output "Resposta de clock restaurada para padrão."
`
    saveConfig({ cpuFastClockResponse: !!value })
  } else if (setting === "timerRes") {
    saveConfig({ timerResolution05ms: !!value })
    return { ok: true, out: value ? "Timer Resolution 0.5ms ativado." : "Timer Resolution 0.5ms desativado." }
  }
  if (!ps) return { ok: false, out: "Configuração desconhecida" }
  return runElevatedOrDirectPs(`cpu-${setting}`, ps)
}

async function applyAllSavedConfigOnBoot() {
  const c = appConfig
  const idledisable = c.cpuCStates === "Extremo" ? 1 : 0
  const idlestatemax = c.cpuCStates === "Leve" ? 2 : c.cpuCStates === "Médio" ? 1 : 0
  const cpMin = c.cpuDisableCoreParking ? 100 : 10
  const minState = Math.max(0, Math.min(100, Number(c.cpuMinStatePct) || 5))
  const boost = c.cpuAggressiveBoost ? 2 : 1
  const cool = c.cpuActiveCooling ? 1 : 0
  const ps = `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE ${idledisable} 2>$null
${idledisable === 0 ? `powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLESTATEMAX ${idlestatemax} 2>$null` : ""}
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES ${cpMin} 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN ${minState} 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFBOOSTMODE ${boost} 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR SYSCOOLPOL ${cool} 2>$null
${c.cpuFastClockResponse ? `
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCPOL 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTHRESH 10 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTIME 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECPOL 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECTIME 2 2>$null
` : ""}
powercfg /setactive SCHEME_CURRENT 2>$null
${c.cpuMmcssGames ? `
$p = "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games"
if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
Set-ItemProperty -Path $p -Name "GPU Priority" -Type DWord -Value 8
Set-ItemProperty -Path $p -Name "Priority" -Type DWord -Value 6
Set-ItemProperty -Path $p -Name "Scheduling Category" -Type String -Value "High"
Set-ItemProperty -Path $p -Name "SFIO Priority" -Type String -Value "High"
` : ""}
Write-Output "Configuracoes de CPU do config.json aplicadas no boot."
`
  await runElevatedOrDirectPs("boot-cpu", ps, true)
  syncTimerResolutionDaemon()
  if (c.autoPrioEnabled || (c.ultraMode && !c.ultraPaused)) {
    await runRealtimePriorityPass(false, false)
  }
}

// ==================== SCHEDULED TASK (START WITH WINDOWS ELEVATED, NO UAC) ====================
async function setStartupTask(enabled) {
  const desktopLauncher = path.join(os.homedir(), "Desktop", "ComboStore Optimizer.exe")
  const targetExe = fs.existsSync(desktopLauncher) ? desktopLauncher : process.execPath
  const safeExe = targetExe.replace(/'/g, "''")
  const ps = enabled
    ? `
$action = New-ScheduledTaskAction -Execute '${safeExe}' -Argument '--minimized'
$trigger = New-ScheduledTaskTrigger -AtLogOn
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 0) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'ComboStoreOptimizer' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Write-Output "Tarefa agendada ComboStoreOptimizer criada (elevada, sem UAC, inicia no Tray)."
`
    : `
Unregister-ScheduledTask -TaskName 'ComboStoreOptimizer' -Confirm:$false -ErrorAction SilentlyContinue
Write-Output "Tarefa agendada ComboStoreOptimizer removida."
`
  const res = await runElevatedOrDirectPs("startup-task", ps)
  saveConfig({ startWithWindows: !!enabled })
  return { ok: res.ok, enabled: !!enabled, out: res.out || res.err }
}

function setupCleanInterval() {
  if (cleanIntervalHandle) {
    clearInterval(cleanIntervalHandle)
    cleanIntervalHandle = null
  }
  if (appConfig.autoCleanIntervalEnabled && Number(appConfig.autoCleanIntervalMin) > 0) {
    const ms = Math.max(1, Number(appConfig.autoCleanIntervalMin)) * 60000
    cleanIntervalHandle = setInterval(() => {
      performRamTrim({}, `timer ${appConfig.autoCleanIntervalMin}m`).then((r) => {
        emitLog("ram-timer", `[Auto Timer] Liberado: ${r.freedMB} MB | Livre: ${r.freeAfterGB} GB`, "ok")
      })
    }, ms)
  }
}

function startRealtimeLoop() {
  if (rtLoopHandle) clearInterval(rtLoopHandle)
  rtLoopHandle = setInterval(async () => {
    try {
      const total = os.totalmem()
      const free = os.freemem()
      const usedPct = Math.round(((total - free) / total) * 100)
      if (
        appConfig.autoCleanOnThreshold &&
        Number(appConfig.ramThresholdPct) > 0 &&
        usedPct >= Number(appConfig.ramThresholdPct) &&
        Date.now() - lastThresholdCleanMs > 25000
      ) {
        lastThresholdCleanMs = Date.now()
        emitLog("ram-auto", `[Limite ${appConfig.ramThresholdPct}%] RAM em ${usedPct}%, limpando automaticamente...`, "warn")
        const r = await performRamTrim({}, `limite ${usedPct}%`)
        emitLog("ram-auto", `[Auto RAM] Liberado: ${r.freedMB} MB | Livre: ${r.freeAfterGB} GB`, "ok")
      }
      if (appConfig.autoPrioEnabled || (appConfig.ultraMode && !appConfig.ultraPaused)) {
        await runRealtimePriorityPass(false, false)
      }
    } catch {}
  }, 5000)
}

// ==================== DISCORD RICH PRESENCE (PURE IPC, ZERO DEPS) ====================
const DISCORD_CLIENT_ID = "1252024829259808849"
const DISCORD_BOOT_TS = Math.floor(Date.now() / 1000)
let discordSock = null
let discordReady = false
let discordTimer = null

function discordEncode(op, obj) {
  const data = Buffer.from(JSON.stringify(obj), "utf8")
  const hdr = Buffer.alloc(8)
  hdr.writeInt32LE(op, 0)
  hdr.writeInt32LE(data.length, 4)
  return Buffer.concat([hdr, data])
}

function discordSendActivity() {
  if (!discordSock || !discordReady) return
  const total = os.totalmem()
  const free = os.freemem()
  const usedPct = Math.round(((total - free) / total) * 100)
  const ultraArmed = !!appConfig.ultraMode && !appConfig.ultraPaused
  const stateTxt = ultraArmed
    ? `Modo Ultra ARMADO • RAM ${usedPct}%${appConfig.timerResolution05ms ? " • 0.5ms" : ""}`
    : `Otimização Ativa • RAM ${usedPct}% • Rebaixados: ${rtStats.demotedCount}`
  try {
    discordSock.write(
      discordEncode(1, {
        cmd: "SET_ACTIVITY",
        args: {
          pid: process.pid,
          activity: {
            details: "ComboStore Optimizer v2.0.2",
            state: stateTxt,
            timestamps: { start: DISCORD_BOOT_TS },
            assets: { large_image: "https://raw.githubusercontent.com/iago2024/codex-combostore/main/release/c2x-rpc.png", large_text: "ComboStore Optimizer" },
          },
        },
        nonce: `opt-${Date.now()}`,
      }),
    )
  } catch {}
}

function connectDiscordRpc(pipeIdx = 0) {
  if (discordSock || isQuitting) return
  if (pipeIdx > 9) return
  const sock = net.createConnection(`\\\\.\\pipe\\discord-ipc-${pipeIdx}`)
  sock.on("error", () => {
    try { sock.destroy() } catch {}
    if (discordSock === sock) {
      discordSock = null
      discordReady = false
    } else {
      connectDiscordRpc(pipeIdx + 1)
    }
  })
  sock.on("close", () => {
    if (discordSock === sock) {
      discordSock = null
      discordReady = false
    }
  })
  sock.on("connect", () => {
    discordSock = sock
    discordReady = false
    try {
      sock.write(discordEncode(0, { v: 1, client_id: DISCORD_CLIENT_ID }))
    } catch {}
  })
  sock.on("data", (buf) => {
    if (buf.length < 8) return
    const txt = buf.slice(8).toString("utf8")
    if (!discordReady && txt.includes("READY")) {
      discordReady = true
      discordSendActivity()
    }
  })
}

function startDiscordRpcLoop() {
  connectDiscordRpc(0)
  if (discordTimer) clearInterval(discordTimer)
  discordTimer = setInterval(() => {
    if (discordSock && discordReady) discordSendActivity()
    else connectDiscordRpc(0)
  }, 20000)
}

function stopDiscordRpc() {
  if (discordTimer) { clearInterval(discordTimer); discordTimer = null }
  if (discordSock) { try { discordSock.end(); discordSock.destroy() } catch {} }
  discordSock = null
  discordReady = false
}

// ==================== SYSTEM TRAY ====================
function updateTrayMenu() {
  if (!tray) return
  const total = os.totalmem()
  const free = os.freemem()
  const usedPct = Math.round(((total - free) / total) * 100)
  const ultraArmed = !!appConfig.ultraMode && !appConfig.ultraPaused
  tray.setToolTip(`ComboStore Optimizer v2.0.2 • RAM ${usedPct}% • Rebaixados: ${rtStats.demotedCount}${ultraArmed ? " • MODO ULTRA" : ""}`)

  const menu = Menu.buildFromTemplate([
    {
      label: `ComboStore Optimizer v2.0.2 (RAM ${usedPct}% | Rebaixados: ${rtStats.demotedCount})`,
      enabled: false,
    },
    { type: "separator" },
    {
      label: "Abrir Painel",
      click: () => {
        if (mainWin) {
          mainWin.show()
          if (mainWin.isMinimized()) mainWin.restore()
          mainWin.focus()
        }
      },
    },
    {
      label: "Limpar RAM Agora",
      click: () => performRamTrim({}, "tray"),
    },
    {
      label: "Rebaixar Processos Pesados Agora",
      click: () => runRealtimePriorityPass(true, false),
    },
    {
      label: ultraArmed ? "Modo Ultra: ARMADO (Clique para Desativar)" : "Modo Ultra: Desarmado (Clique para Armar)",
      click: async () => {
        const next = !ultraArmed
        saveConfig({ ultraMode: next, ultraPaused: false })
        if (!next) await runRealtimePriorityPass(false, true)
        else await runRealtimePriorityPass(false, false)
        if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("opt:configChanged", appConfig)
      },
    },
    {
      label: appConfig.timerResolution05ms ? "Timer Resolution 0.5ms: ATIVO" : "Timer Resolution 0.5ms: Desligado",
      click: () => {
        saveConfig({ timerResolution05ms: !appConfig.timerResolution05ms })
        if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("opt:configChanged", appConfig)
      },
    },
    { type: "separator" },
    {
      label: "Sair Completamente",
      click: async () => {
        isQuitting = true
        stopTimerResolutionDaemon()
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
}

function createTray() {
  const icoPath = getIconPath()
  const icon = icoPath ? nativeImage.createFromPath(icoPath) : nativeImage.createEmpty()
  tray = new Tray(icon)
  tray.on("double-click", () => {
    if (mainWin) {
      mainWin.show()
      if (mainWin.isMinimized()) mainWin.restore()
      mainWin.focus()
    }
  })
  tray.on("click", () => {
    if (mainWin) {
      if (mainWin.isVisible()) mainWin.focus()
      else {
        mainWin.show()
        mainWin.focus()
      }
    }
  })
  updateTrayMenu()
}

function createWindow(startMinimized = false) {
  const iconCandidate = getIconPath()

  mainWin = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1000,
    minHeight: 680,
    frame: false,
    show: !startMinimized,
    backgroundColor: "#06110e",
    icon: iconCandidate,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWin.loadFile(path.join(__dirname, "index.html"))

  mainWin.on("close", (e) => {
    if (!isQuitting && appConfig.minimizeToTray !== false) {
      e.preventDefault()
      mainWin.hide()
      showNotification("ComboStore Optimizer", "Rodando em 2º plano na bandeja do sistema (otimização em tempo real ativa).")
    }
  })
}

app.on("second-instance", () => {
  if (mainWin) {
    if (!mainWin.isVisible()) mainWin.show()
    if (mainWin.isMinimized()) mainWin.restore()
    mainWin.focus()
  }
})

app.whenReady().then(async () => {
  function trustedAI(event) {
    if (!mainWin || event.sender !== mainWin.webContents || event.senderFrame !== mainWin.webContents.mainFrame) throw new Error('Origem inválida.')
  }
  const aiResult = async (operation) => {
    try { return { ok: true, data: await operation() } }
    catch (error) { return { ok: false, error: error.name === 'AbortError' ? 'Análise interrompida ou tempo limite atingido.' : error.message } }
  }
  ipcMain.handle('ai:status', event => { trustedAI(event); return optimizerAI.status() })
  ipcMain.handle('ai:saveKey', (event, value) => { trustedAI(event); return aiResult(() => optimizerAI.saveKey(value)) })
  ipcMain.handle('ai:analyze', (event, goal, source) => { trustedAI(event); return aiResult(() => optimizerAI.analyze(goal, source)) })
  ipcMain.handle('ai:apply', (event, ids, mode) => { trustedAI(event); return aiResult(() => optimizerAI.apply(ids, mode)) })
  ipcMain.handle('ai:cancel', event => { trustedAI(event); optimizerAI.cancel(); return { ok: true } })
  const startMinimized = process.argv.includes("--minimized")
  loadConfig()
  setupCleanInterval()
  createTray()
  createWindow(startMinimized)
  startRealtimeLoop()
  applyAllSavedConfigOnBoot()
  startDiscordRpcLoop()

  ipcMain.handle("win:control", (_e, action) => {
    if (!mainWin || mainWin.isDestroyed()) return
    if (action === "min") mainWin.minimize()
    else if (action === "max") {
      if (mainWin.isMaximized()) mainWin.unmaximize()
      else mainWin.maximize()
    } else if (action === "close") {
      if (appConfig.minimizeToTray !== false) {
        mainWin.hide()
      } else {
        isQuitting = true
        stopTimerResolutionDaemon()
        mainWin.close()
      }
    }
  })

  ipcMain.handle("cfg:get", async () => {
    const checkStartup = await runElevatedOrDirectPs(
      "startup-check",
      `if (Get-ScheduledTask -TaskName 'ComboStoreOptimizer' -ErrorAction SilentlyContinue) { "ON" } else { "OFF" }`,
      true,
    )
    appConfig.startWithWindows = checkStartup.out.trim() === "ON"
    return { config: appConfig, configPath: CONFIG_PATH, rtStats }
  })

  ipcMain.handle("cfg:save", async (_e, partial) => {
    const prevUltra = appConfig.ultraMode && !appConfig.ultraPaused
    const saved = saveConfig(partial)
    const nowUltra = saved.ultraMode && !saved.ultraPaused
    if (prevUltra && !nowUltra) {
      await runRealtimePriorityPass(false, true)
    } else if (nowUltra || saved.autoPrioEnabled) {
      await runRealtimePriorityPass(false, false)
    }
    return { ok: true, config: saved, configPath: CONFIG_PATH, rtStats }
  })

  ipcMain.handle("cfg:setStartup", async (_e, enabled) => {
    return setStartupTask(!!enabled)
  })

  ipcMain.handle("rt:stats", async () => {
    return { ...rtStats, ultraActive: !!appConfig.ultraMode && !appConfig.ultraPaused }
  })

  // ==================== LIVE HARDWARE MONITOR (CPU, PER-CORE, GPU, TEMP, DISKS, NET) ====================
  let prevCpuTimes = os.cpus().map((c) => ({ ...c.times }))
  let hwCache = { ts: 0, data: null }

  function sampleCpuUsage() {
    const cur = os.cpus()
    const perCore = []
    let totIdle = 0
    let totTick = 0
    for (let i = 0; i < cur.length; i++) {
      const a = prevCpuTimes[i] || cur[i].times
      const b = cur[i].times
      const idle = b.idle - a.idle
      const total =
        (b.user - a.user) +
        (b.nice - a.nice) +
        (b.sys - a.sys) +
        (b.irq - a.irq) +
        idle
      const pct = total > 0 ? Math.max(0, Math.min(100, Math.round(((total - idle) / total) * 100))) : 0
      perCore.push(pct)
      totIdle += idle
      totTick += total
    }
    prevCpuTimes = cur.map((c) => ({ ...c.times }))
    const totalPct = totTick > 0 ? Math.max(0, Math.min(100, Math.round(((totTick - totIdle) / totTick) * 100))) : 0
    return { totalPct, perCore, speedMhz: cur[0]?.speed || 0, model: cur[0]?.model?.trim() || "CPU", cores: cur.length }
  }

  ipcMain.handle("hw:monitor", async () => {
    const cpuSample = sampleCpuUsage()
    const totalMem = os.totalmem()
    const freeMem = os.freemem()
    const ram = {
      totalGB: +(totalMem / 1024 ** 3).toFixed(1),
      usedGB: +((totalMem - freeMem) / 1024 ** 3).toFixed(1),
      freeGB: +(freeMem / 1024 ** 3).toFixed(1),
      usedPct: Math.round(((totalMem - freeMem) / totalMem) * 100),
    }

    const ps = `
$gpuObj = $null
try {
  $nv = (& nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,clocks.gr,clocks.mem,fan.speed,power.draw --format=csv,noheader,nounits 2>$null | Select-Object -First 1)
  if ($nv -and $nv -match ',') {
    $parts = $nv -split ',' | ForEach-Object { $_.Trim() }
    $gpuObj = @{
      name = $parts[0]
      tempC = if ($parts[1] -match '^[0-9.]+$') { [math]::Round([double]$parts[1], 1) } else { $null }
      loadPct = if ($parts[2] -match '^[0-9.]+$') { [int][double]$parts[2] } else { 0 }
      vramUsedMB = if ($parts[3] -match '^[0-9.]+$') { [int][double]$parts[3] } else { 0 }
      vramTotalMB = if ($parts[4] -match '^[0-9.]+$') { [int][double]$parts[4] } else { 0 }
      clockMhz = if ($parts[5] -match '^[0-9.]+$') { [int][double]$parts[5] } else { 0 }
      memClockMhz = if ($parts[6] -match '^[0-9.]+$') { [int][double]$parts[6] } else { 0 }
      fanPct = if ($parts[7] -match '^[0-9.]+$') { [int][double]$parts[7] } else { $null }
      powerW = if ($parts[8] -match '^[0-9.]+$') { [math]::Round([double]$parts[8], 1) } else { $null }
    }
  }
} catch {}

if (-not $gpuObj) {
  $v = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch 'Virtual|MuMu|Parsec|Basic Display|Indirect|Mirror' } | Select-Object -First 1
  if ($v) {
    $gpuObj = @{ name = $v.Name; tempC = $null; loadPct = 0; vramUsedMB = 0; vramTotalMB = [math]::Round($v.AdapterRAM / 1MB, 0); clockMhz = 0; memClockMhz = 0; fanPct = $null; powerW = $null }
  }
}

$cpuTemp = $null
try {
  $tz = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | ForEach-Object { [math]::Round(($_.CurrentTemperature / 10) - 273.15, 1) } | Where-Object { $_ -gt 10 -and $_ -lt 115 } | Measure-Object -Maximum
  if ($tz.Maximum) { $cpuTemp = [double]$tz.Maximum }
} catch {}
if (-not $cpuTemp) {
  try {
    $tz2 = Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation -ErrorAction SilentlyContinue | ForEach-Object { [math]::Round($_.Temperature - 273.15, 1) } | Where-Object { $_ -gt 10 -and $_ -lt 115 } | Measure-Object -Maximum
    if ($tz2.Maximum) { $cpuTemp = [double]$tz2.Maximum }
  } catch {}
}

$cpuClk = 0
try {
  $cp = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cp) { $cpuClk = [int]$cp.CurrentClockSpeed }
} catch {}

$disks = @(Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue | Where-Object { $_.Used -ne $null -and ($_.Used + $_.Free) -gt 0 } | ForEach-Object {
  $u = [math]::Round($_.Used / 1GB, 1)
  $f = [math]::Round($_.Free / 1GB, 1)
  $t = [math]::Round(($_.Used + $_.Free) / 1GB, 1)
  @{ name = "$($_.Name):"; usedGB = $u; freeGB = $f; totalGB = $t; usedPct = [math]::Round(($_.Used / ($_.Used + $_.Free)) * 100) }
})

$netDownKB = 0
$netUpKB = 0
try {
  $nics = Get-CimInstance Win32_PerfFormattedData_Tcpip_NetworkInterface -ErrorAction SilentlyContinue
  foreach ($n in $nics) {
    $netDownKB += [double]$n.BytesReceivedPersec / 1024
    $netUpKB += [double]$n.BytesSentPersec / 1024
  }
} catch {}

@{
  gpu = $gpuObj
  cpuTempC = $cpuTemp
  cpuClockMhz = $cpuClk
  disks = $disks
  netDownKB = [math]::Round($netDownKB, 1)
  netUpKB = [math]::Round($netUpKB, 1)
} | ConvertTo-Json -Depth 4 -Compress
`
    let extra = hwCache.data || {}
    if (Date.now() - hwCache.ts > 1600) {
      const res = await runElevatedOrDirectPs("hw-mon", ps, true)
      try {
        const idx = res.out.indexOf("{")
        if (idx !== -1) {
          extra = JSON.parse(res.out.slice(idx))
          hwCache = { ts: Date.now(), data: extra }
        }
      } catch {}
    }

    return {
      cpu: {
        ...cpuSample,
        clockMhz: extra.cpuClockMhz || cpuSample.speedMhz,
        tempC: extra.cpuTempC ?? null,
      },
      ram,
      gpu: extra.gpu || null,
      disks: Array.isArray(extra.disks) ? extra.disks : extra.disks ? [extra.disks] : [],
      net: { downKB: extra.netDownKB || 0, upKB: extra.netUpKB || 0 },
      uptimeSec: Math.floor(os.uptime()),
      procCount: rtStats.totalProcesses,
      demotedCount: rtStats.demotedCount,
      timerResActive: rtStats.timerResActive,
      ultraActive: !!appConfig.ultraMode && !appConfig.ultraPaused,
    }
  })

  ipcMain.handle("rt:demoteNow", async () => {
    emitLog("rt-demote", "Rebaixando processos pesados em 2º plano agora (Priority + I/O + Mem + EcoQoS)...", "warn")
    const stats = await runRealtimePriorityPass(true, false)
    emitLog("rt-demote", `Concluído: ${stats.demotedCount} processo(s) rebaixado(s) de verdade.`, "ok")
    return stats
  })

  ipcMain.handle("rt:restoreAll", async () => {
    emitLog("rt-restore", "Restaurando prioridade Normal de todos os processos...", "warn")
    const stats = await runRealtimePriorityPass(false, true)
    emitLog("rt-restore", "Prioridades restauradas.", "ok")
    return stats
  })

  ipcMain.handle("rt:listAllProcesses", async () => {
    const ps = `
Get-Process -ErrorAction SilentlyContinue |
  Where-Object { $_.Id -gt 4 } |
  Group-Object ProcessName |
  ForEach-Object {
    $first = $_.Group[0]
    $sumMem = ($_.Group | Measure-Object -Property WorkingSet64 -Sum).Sum
    $prio = "Normal"
    try { $prio = $first.PriorityClass.ToString() } catch {}
    [PSCustomObject]@{
      name = $_.Name
      pid = $first.Id
      count = $_.Count
      memMB = [math]::Round($sumMem / 1MB, 1)
      priority = $prio
    }
  } | Sort-Object name | ConvertTo-Json -Compress
`
    const res = await runElevatedOrDirectPs("rt-list", ps, true)
    try {
      const idx = res.out.indexOf("[")
      if (idx === -1) return []
      return JSON.parse(res.out.slice(idx))
    } catch {
      return []
    }
  })

  ipcMain.handle("rt:getForeground", async () => {
    const ps = `
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class FgQ { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }'
Start-Sleep -Milliseconds 1500
$h = [FgQ]::GetForegroundWindow()
$p = [uint32]0
[FgQ]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
$proc = Get-Process -Id $p -ErrorAction SilentlyContinue
if ($proc) { Write-Output $proc.ProcessName }
`
    const res = await runElevatedOrDirectPs("rt-fg", ps, true)
    return { name: res.out.trim() }
  })

  ipcMain.handle("cpu:applyRealtime", async (_e, { setting, value }) => {
    return applyCpuSetting(setting, value)
  })

  ipcMain.handle("sys:info", async () => {
    const totalMem = os.totalmem()
    const freeMem = os.freemem()
    const cpus = os.cpus()
    const res = await runElevatedOrDirectPs(
      "sysinfo",
      `
      $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
      $planRaw = (powercfg /getactivescheme) 2>$null
      $plan = if ("$planRaw" -match '\\(([^)]+)\\)') { $Matches[1] } else { "$planRaw" }
      $wua = (Get-Service wuauserv -ErrorAction SilentlyContinue).StartType
      $cDrive = Get-PSDrive C -ErrorAction SilentlyContinue
      $allGpus = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
      $realGpus = @($allGpus | Where-Object { $_ -and ($_ -notmatch 'Virtual|MuMu|Parsec|Basic Display|Indirect|Citrix|Spacedesk|Meta|Oray|RDP|AnyDesk|Luminon|Mirror') })
      $gpu = ($realGpus | Where-Object { $_ -match 'NVIDIA|GeForce|RTX|GTX|Quadro|Radeon|AMD|Arc' } | Select-Object -First 1)
      if (-not $gpu) { $gpu = ($realGpus | Select-Object -First 1) }
      if (-not $gpu) { $gpu = ($allGpus | Select-Object -First 1) }
      $procCount = (Get-Process -ErrorAction SilentlyContinue).Count
      @{
        isAdmin = $isAdmin
        plan = "$plan"
        wua = "$wua"
        cFreeGB = if ($cDrive) { [math]::Round($cDrive.Free / 1GB, 1) } else { 0 }
        cUsedGB = if ($cDrive) { [math]::Round($cDrive.Used / 1GB, 1) } else { 0 }
        gpu = "$gpu"
        procCount = $procCount
      } | ConvertTo-Json -Compress
      `,
      true,
    )
    let extra = {}
    try {
      const idx = res.out.indexOf("{")
      if (idx !== -1) extra = JSON.parse(res.out.slice(idx))
    } catch {}
    if (extra.procCount) rtStats.totalProcesses = extra.procCount
    return {
      hostname: os.hostname(),
      cpu: cpus[0]?.model?.trim() || "CPU",
      cores: cpus.length,
      totalMemGB: +(totalMem / 1024 ** 3).toFixed(1),
      usedMemGB: +((totalMem - freeMem) / 1024 ** 3).toFixed(1),
      freeMemGB: +(freeMem / 1024 ** 3).toFixed(1),
      usedMemPct: Math.round(((totalMem - freeMem) / totalMem) * 100),
      demotedCount: rtStats.demotedCount,
      sessionFreedGB: +(rtStats.sessionFreedMB / 1024).toFixed(2),
      sessionFreedMB: rtStats.sessionFreedMB,
      ultraActive: !!appConfig.ultraMode && !appConfig.ultraPaused,
      timerResActive: rtStats.timerResActive,
      ...extra,
    }
  })

  ipcMain.handle("ps:run", async (_e, { id, script }) => {
    emitLog(id || "task", `Executando tarefa: ${id || "script"}...`, "info")
    const res = await runElevatedOrDirectPs(id || "task", script)
    emitLog(id || "task", res.ok ? `Concluído (exit 0).` : `Finalizado com código ${res.code}.`, res.ok ? "ok" : "err")
    return res
  })

  ipcMain.handle("ram:trim", async (_e, opts = {}) => {
    return performRamTrim(opts, "manual")
  })

  ipcMain.handle("ram:processes", async () => {
    const ps = `
Get-Process -ErrorAction SilentlyContinue |
  Sort-Object WorkingSet64 -Descending |
  Select-Object -First 25 |
  ForEach-Object {
    $prio = "Normal"
    try { $prio = $_.PriorityClass.ToString() } catch {}
    [PSCustomObject]@{
      pid = $_.Id
      name = $_.ProcessName
      memMB = [math]::Round($_.WorkingSet64 / 1MB, 1)
      priority = $prio
    }
  } | ConvertTo-Json -Compress
`
    const res = await runElevatedOrDirectPs("ram-procs", ps, true)
    try {
      const parsed = JSON.parse(res.out.trim() || "[]")
      return Array.isArray(parsed) ? parsed : [parsed]
    } catch {
      return []
    }
  })

  ipcMain.handle("ram:boostProcess", async (_e, { pid, action }) => {
    const safePid = Number(pid) || 0
    if (!safePid) return { ok: false, out: "PID inválido" }
    const ps =
      action === "trim"
        ? `
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class PTrim { [DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr h); }'
$p = Get-Process -Id ${safePid} -ErrorAction Stop
[PTrim]::EmptyWorkingSet($p.Handle) | Out-Null
Write-Output "RAM limpa no processo: $($p.ProcessName) (PID ${safePid})"
`
        : `
$p = Get-Process -Id ${safePid} -ErrorAction Stop
$p.PriorityClass = "${action === "low" ? "Idle" : action === "normal" ? "Normal" : "High"}"
Write-Output "Prioridade $($p.PriorityClass) aplicada em: $($p.ProcessName) (PID ${safePid})"
`
    return runElevatedOrDirectPs("ram-boost", ps)
  })

  ipcMain.handle("power:importUltra", async () => {
    const powFile = [
      path.join(__dirname, "ComboUltra.pow"),
      path.join(process.resourcesPath || "", "app", "ComboUltra.pow"),
    ].find((p) => fs.existsSync(p))
    if (!powFile) return { ok: false, out: "ComboUltra.pow não encontrado" }
    const ps = `
$imp = (powercfg /import "${powFile.replace(/\\/g, "\\\\")}") 2>&1 | Out-String
if ($imp -match '([0-9a-fA-F-]{36})') {
  $g = $Matches[1]
  powercfg /changename $g "ComboStore Ultra Low Latency" "Plano Ultra de baixissima latencia ComboStore" | Out-Null
  powercfg /setactive $g | Out-Null
  powercfg /setacvalueindex $g SUB_PROCESSOR IDLEPROMOTE 100 2>$null | Out-Null
  powercfg /setacvalueindex $g SUB_PROCESSOR PROCTHROTTLEMIN 100 2>$null | Out-Null
  powercfg /setacvalueindex $g SUB_PROCESSOR SYSCOOLPOL 1 2>$null | Out-Null
  powercfg /setacvalueindex $g SUB_PROCESSOR PERFDECPOL 0 2>$null | Out-Null
  powercfg /setactive $g | Out-Null
  Write-Output "Plano ComboStore Ultra Low Latency importado e ativado ($g)."
} else {
  Write-Output "Saida powercfg: $imp"
}
`
    return runElevatedOrDirectPs("power-ultra", ps)
  })

  ipcMain.handle("disk:scan", async (_e, targetPath) => {
    const safeRoot = targetPath || "C:\\"
    const ps = `
$root = "${safeRoot.replace(/"/g, "")}"
$items = Get-ChildItem -LiteralPath $root -Force -ErrorAction SilentlyContinue | Select-Object -First 40
$list = foreach ($it in $items) {
  $size = 0L
  if ($it.PSIsContainer) {
    $sum = (Get-ChildItem -LiteralPath $it.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
    if ($sum) { $size = [long]$sum }
  } else {
    $size = [long]$it.Length
  }
  [PSCustomObject]@{
    name = $it.Name
    path = $it.FullName
    isDir = $it.PSIsContainer
    bytes = $size
  }
}
$list | Sort-Object bytes -Descending | Select-Object -First 20 | ConvertTo-Json -Compress
`
    const res = await runElevatedOrDirectPs("disk-scan", ps)
    try {
      const idx = res.out.indexOf("[")
      const objIdx = res.out.indexOf("{")
      const start = idx !== -1 ? idx : objIdx
      if (start === -1) return []
      const parsed = JSON.parse(res.out.slice(start))
      return Array.isArray(parsed) ? parsed : [parsed]
    } catch {
      return []
    }
  })

  ipcMain.handle("apps:list", async () => {
    const ps = `
$appx = Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { -not $_.NonRemovable -and $_.Name -notmatch 'VCLibs|NET\.Native|UI\.Xaml' } | Select-Object @{n='name';e={$_.Name}},@{n='id';e={$_.PackageFullName}},@{n='kind';e={'appx'}},@{n='pub';e={$_.PublisherDisplayName}}
$win32 = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -and $_.UninstallString } |
  Select-Object @{n='name';e={$_.DisplayName}},@{n='id';e={$_.UninstallString}},@{n='kind';e={'win32'}},@{n='pub';e={$_.Publisher}}
@($appx) + @($win32) | Sort-Object name | ConvertTo-Json -Compress
`
    const res = await runElevatedOrDirectPs("apps-list", ps)
    try {
      const start = res.out.indexOf("[")
      if (start === -1) return []
      return JSON.parse(res.out.slice(start))
    } catch {
      return []
    }
  })

  ipcMain.handle("apps:uninstall", async (_e, { kind, target }) => {
    const esc = String(target || "").replace(/'/g, "''")
    const ps =
      kind === "appx"
        ? `Remove-AppxPackage -Package '${esc}' -ErrorAction Stop; Write-Output "Removido Appx: ${esc}"`
        : `Start-Process cmd.exe -ArgumentList '/c', '${esc}' -Wait; Write-Output "Desinstalador executado."`
    return runElevatedOrDirectPs("uninstall", ps)
  })

  ipcMain.handle("shell:openPath", async (_e, p) => {
    if (!p || !fs.existsSync(p)) return { ok: false, error: 'Caminho não encontrado.' }
    const error = await shell.openPath(p)
    return error ? { ok: false, error } : { ok: true }
  })

  ipcMain.handle("shell:openExternal", async (_e, url) => {
    if (url) await shell.openExternal(url)
  })

  ipcMain.handle("dialog:pickWallpaper", async () => {
    const res = await dialog.showOpenDialog(mainWin, {
      title: "Escolher Papel de Parede Cyberpunk",
      filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
      properties: ["openFile"],
    })
    if (res.canceled || !res.filePaths[0]) return null
    const file = res.filePaths[0]
    const ext = path.extname(file).slice(1).toLowerCase() || "png"
    const b64 = fs.readFileSync(file).toString("base64")
    return `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${b64}`
  })
})

app.on("before-quit", () => {
  optimizerAI.cancel()
  isQuitting = true
  stopDiscordRpc()
  stopTimerResolutionDaemon()
  if (rtLoopHandle) clearInterval(rtLoopHandle)
  if (cleanIntervalHandle) clearInterval(cleanIntervalHandle)
})

app.on("window-all-closed", () => {
  // Keep alive in System Tray unless explicitly quitting
  if (isQuitting) app.quit()
})
