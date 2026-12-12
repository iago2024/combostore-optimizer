(() => {
  const api = window.optimizerApi;
  const themes = window.COMBO_THEMES || [];
  const wallpapers = window.CYBERPUNK_WALLPAPERS || [];
  const tweaks = window.OPTIMIZER_TWEAKS || {};

  const TAB_META = {
    ai: { title: "GPT Sol 6.1 · Otimização por Hardware", sub: "Analisa o PC medido e propõe ações do catálogo. Revise o plano e escolha o que aplicar.", hasBulk: false },
    quick: { title: "Visão geral", sub: "Confira o hardware e escolha um perfil de desempenho.", hasBulk: true },
    monitor: { title: "Monitoramento de Hardware Ao Vivo", sub: "Sensores em tempo real: uso e temperatura de CPU/GPU, clocks, VRAM, núcleos individuais, rede, discos e motor ComboMem.", hasBulk: false },
    ram: { title: "Dashboard RAM (ComboMem Tempo Real)", sub: "Resumo de hardware, gauge ao vivo, limpeza nativa de 5 níveis Kernel, auto-limpeza por limite/timer e processos.", hasBulk: false },
    autoprio: { title: "Priorização Automática", sub: "Eleva o app/jogo em foco e rebaixa processos pesados em 2º plano com I/O, Memória e Efficiency Mode (compatível com anti-cheats).", hasBulk: false },
    gameprio: { title: "Jogo / Prioridade", sub: "Processos fixados aqui sempre recebem prioridade Alta e NUNCA são rebaixados — mesmo fora de foco ou no Modo Ultra.", hasBulk: false },
    ultra: { title: "Modo Ultra", sub: "Modo agressivo para jogos CPU-bound: rebaixa TODOS os processos em execução exceto protegidos do sistema e os fixados em Jogo / Prioridade.", hasBulk: false },
    cpu: { title: "CPU, Energia & Kernel", sub: "C-States, Core Parking, estado mínimo, plano Combo Ultra, Boost agressivo, MMCSS, resposta rápida de clock e tweaks de kernel.", hasBulk: true },
    gpu: { title: "GPU, DirectX & Vídeo", sub: "MSI Mode, HAGS, Game Mode, otimização NVIDIA/AMD e limpeza de shader cache.", hasBulk: true },
    emulator: { title: "Emulador & Free Fire", sub: "BlueStacks 5 / MSI App Player: ExclusiveDelay : 1, prioridade High e correção F11.", hasBulk: true },
    network: { title: "Rede, Ping & Latência", sub: "TCPNoDelay, TcpAckFrequency, NetworkThrottlingIndex e flush de pilha de rede.", hasBulk: true },
    wintweaks: { title: "Tweaks Windows (Essential & Preferences)", sub: "Todos os tweaks essenciais e preferências do Windows executados 100% dentro do aplicativo, sem abrir janelas externas.", hasBulk: false },
    privacy: { title: "Privacidade & Windows Update", sub: "Bloqueio de Windows Update, corte de telemetria e debloat completo do sistema.", hasBulk: true },
    disk: { title: "Compactação LZX & Disco", sub: "Compactação LZX nativa Combo 2X e analisador de espaço em disco.", hasBulk: false },
    apps: { title: "Desinstalador Avançado", sub: "Lista e remove pacotes UWP (Appx) e programas Win32 instalados no sistema.", hasBulk: false },
    settings: { title: "Configurações", sub: "Inicialização elevada com o Windows sem UAC e persistência em config.json.", hasBulk: false },
    appearance: { title: "Temas UIX & Papel de Parede Cyberpunk", sub: "Todos os 14 temas do Codex Desktop + fundos animados Cyberpunk e imagem local.", hasBulk: false }
  };

  let currentTab = "quick";
  let sysInfo = null;
  let cfg = {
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
    startWithWindows: false
  };
  let configPath = "";
  let ramProcs = [];
  let allProcs = [];
  let selectedRunProc = "";
  let selectedPinnedProc = "";
  let diskPath = "C:\\";
  let diskItems = [];
  let appCache = [];
  let appSearch = "";
  let runningIds = new Set();

  // DOM refs
  const tabContent = document.getElementById("tab-content");
  const pageTitle = document.getElementById("page-title");
  const pageSub = document.getElementById("page-sub");
  const btnApplyAllTab = document.getElementById("btn-apply-all-tab");
  const consoleDrawer = document.getElementById("console-drawer");
  const consoleBody = document.getElementById("console-body");
  const adminBadge = document.getElementById("admin-badge");
  const wpLayer = document.getElementById("wallpaper-layer");
  const wpCustom = document.getElementById("wallpaper-custom");

  // ==================== CONSOLE LOGGING ====================
  function appendLog(line, level = "info", ts = "") {
    if (!line) return;
    const div = document.createElement("div");
    div.className = `log-line log-${level}`;
    const prefix = ts ? `[${ts}] ` : "";
    div.textContent = `${prefix}${line}`;
    consoleBody.appendChild(div);
    while (consoleBody.children.length > 350) {
      consoleBody.removeChild(consoleBody.firstChild);
    }
    consoleBody.scrollTop = consoleBody.scrollHeight;
  }

  api.onLog((msg) => {
    appendLog(msg.line, msg.level || "info", msg.ts || "");
  });

  if (api.onConfigChanged) {
    api.onConfigChanged((nextCfg) => {
      cfg = { ...cfg, ...nextCfg };
      updateSidebarRtBadge();
      renderTab();
    });
  }

  async function saveCfgPatch(patch, reRender = false) {
    cfg = { ...cfg, ...patch };
    const res = await api.saveConfig(patch);
    if (res && res.config) cfg = res.config;
    if (res && res.configPath) configPath = res.configPath;
    updateSidebarRtBadge();
    if (reRender) renderTab();
  }

  function updateSidebarRtBadge() {
    const el = document.getElementById("side-rt-status");
    if (!el) return;
    const ultraArmed = cfg.ultraMode && !cfg.ultraPaused;
    if (ultraArmed) {
      el.innerHTML = `<span class="rt-dot ultra"></span>Modo Ultra ARMADO`;
    } else if (cfg.autoPrioEnabled || cfg.autoCleanOnThreshold) {
      el.innerHTML = `<span class="rt-dot"></span>Otimização ativa`;
    } else {
      el.innerHTML = `<span class="rt-dot" style="background:#64748b;box-shadow:none;"></span>Em espera`;
    }
  }

  // ==================== WINDOW & HEADER CONTROLS ====================
  document.getElementById("win-min").onclick = () => api.winControl("min");
  document.getElementById("win-max").onclick = () => api.winControl("max");
  document.getElementById("win-close").onclick = () => api.winControl("close");

  document.getElementById("btn-toggle-console").onclick = () => {
    consoleDrawer.classList.toggle("collapsed");
  };
  document.getElementById("btn-hide-log").onclick = () => {
    consoleDrawer.classList.add("collapsed");
  };
  document.getElementById("btn-clear-log").onclick = () => {
    consoleBody.innerHTML = "";
  };

  document.getElementById("btn-restore-point").onclick = async () => {
    appendLog("Criando Ponto de Restauração do Sistema...", "warn");
    const cmd = `Enable-ComputerRestore -Drive "$env:SystemDrive\\" -ErrorAction SilentlyContinue; Checkpoint-Computer -Description "ComboStore Optimizer" -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop; Write-Output "Ponto de restauracao criado."`;
    const r = await api.runPowerShell("restore-point", cmd);
    appendLog(r.ok ? "Ponto de Restauração criado com sucesso." : (r.err || "Falha ao criar ponto de restauração (verifique se o limite de 24h do Windows está ativo)."), r.ok ? "ok" : "err");
  };

  document.getElementById("btn-wintweaks").onclick = () => {
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.tab === "wintweaks"));
    document.querySelector('.nav-item[data-tab="wintweaks"]').closest("details").open = true;
    currentTab = "wintweaks";
    renderTab();
  };

  // ==================== THEMES & CYBERPUNK WALLPAPERS ====================
  function applyTheme(themeId) {
    const t = themes.find(x => x.id === themeId) || themes[0];
    if (!t) return;
    const root = document.documentElement.style;
    root.setProperty("--bg-base", t.bgBase);
    root.setProperty("--bg-deep", t.bgDeep);
    root.setProperty("--layer-1", t.layer1);
    root.setProperty("--layer-2", t.layer2);
    root.setProperty("--border-subtle", t.borderSubtle);
    root.setProperty("--border-strong", t.borderStrong);
    root.setProperty("--accent", t.accent);
    root.setProperty("--accent-text", t.accentText);
    root.setProperty("--glow", t.glow);
    root.setProperty("--text-strong", t.textStrong);
    root.setProperty("--text-base", t.textBase);
    root.setProperty("--text-muted", t.textMuted);
    localStorage.setItem("combo_opt_theme", t.id);
    window.__ACTIVE_THEME = t;
    if (currentTab === "appearance") renderTab();
  }

  function applyWallpaper(wpId, customDataUrl) {
    localStorage.setItem("combo_opt_wp", wpId);
    if (customDataUrl) localStorage.setItem("combo_opt_wp_custom", customDataUrl);
    const savedCustom = customDataUrl || localStorage.getItem("combo_opt_wp_custom");
    wpLayer.className = "wallpaper-layer";
    wpCustom.classList.remove("active");

    if (wpId === "custom" && savedCustom) {
      wpLayer.classList.add("wp-none");
      wpCustom.style.backgroundImage = `url("${savedCustom}")`;
      wpCustom.classList.add("active");
    } else if (wpId === "none") {
      wpLayer.classList.add("wp-none");
    } else {
      wpLayer.classList.add(`wp-${wpId}`);
    }
    if (currentTab === "appearance") renderTab();
  }

  // ==================== TELEMETRY ====================
  async function refreshTelemetry() {
    try {
      sysInfo = await api.getSystemInfo();
      adminBadge.textContent = sysInfo.isAdmin ? "ADMIN ATIVO" : "SEM ADMIN";
      adminBadge.className = `status-badge ${sysInfo.isAdmin ? "ok" : "warn"}`;
      document.getElementById("side-ram").textContent = `${sysInfo.usedMemPct}%`;
      document.getElementById("side-ram-fill").style.width = `${sysInfo.usedMemPct}%`;
      document.getElementById("side-disk").textContent = `${sysInfo.cFreeGB} GB livres`;
      document.getElementById("side-plan").textContent = sysInfo.plan || "Padrão";
      updateSidebarRtBadge();

      if (currentTab === "quick" || currentTab === "ram") {
        updateLiveMetricsInView();
      }
    } catch {}
  }

  function updateLiveMetricsInView() {
    if (!sysInfo) return;
    const elRamPct = document.getElementById("live-ram-pct");
    const elRamSub = document.getElementById("live-ram-sub");
    if (elRamPct) elRamPct.textContent = `${sysInfo.usedMemPct}% em uso`;
    if (elRamSub) elRamSub.textContent = `${sysInfo.freeMemGB} GB livres de ${sysInfo.totalMemGB} GB`;

    const gaugePct = document.getElementById("cm-gauge-pct");
    const gaugeSub = document.getElementById("cm-gauge-sub");
    const gaugeFg = document.getElementById("cm-gauge-fg");
    const usageLine = document.getElementById("cm-usage-line");
    const demoteLine = document.getElementById("cm-demote-line");
    const cFree = document.getElementById("cm-card-free");
    const cProcs = document.getElementById("cm-card-procs");
    const cDemoted = document.getElementById("cm-card-demoted");
    const cFreed = document.getElementById("cm-card-freed");

    if (gaugePct) gaugePct.textContent = `${sysInfo.usedMemPct}%`;
    if (gaugeSub) gaugeSub.textContent = `${sysInfo.usedMemGB} / ${sysInfo.totalMemGB} GB`;
    if (gaugeFg) {
      const circ = 2 * Math.PI * 62;
      const offset = circ * (1 - Math.min(100, Math.max(0, sysInfo.usedMemPct)) / 100);
      gaugeFg.style.strokeDashoffset = `${offset}`;
    }
    if (usageLine) usageLine.textContent = `${sysInfo.usedMemGB} GB em uso de ${sysInfo.totalMemGB} GB`;
    if (demoteLine) demoteLine.textContent = `Rebaixando ${sysInfo.demotedCount ?? 0} processo(s) em 2º plano`;
    if (cFree) cFree.textContent = `${sysInfo.freeMemGB} GB`;
    if (cProcs) cProcs.textContent = `${sysInfo.procCount ?? "--"}`;
    if (cDemoted) cDemoted.textContent = `${sysInfo.demotedCount ?? 0}`;
    if (cFreed) cFreed.textContent = `${sysInfo.sessionFreedGB ?? "0.00"} GB`;
  }

  // ==================== TWEAK EXECUTION ====================
  async function executeTweak(item, mode = "apply") {
    const script = mode === "revert" ? item.revert : item.apply;
    if (!script) return;
    runningIds.add(item.id);
    renderTab();
    appendLog(`==> [${mode === "revert" ? "REVERTER" : "APLICAR"}] ${item.title}`, "warn");
    try {
      const res = await api.runPowerShell(item.id, script);
      appendLog(res.ok ? `Concluído: ${item.title}` : `Falha (${res.code}): ${item.title}. ${res.err || res.out || "Consulte a saída do comando."}`, res.ok ? "ok" : "err");
    } catch (error) { appendLog(`Falha em ${item.title}: ${error.message}`, "err"); }
    finally { runningIds.delete(item.id); await refreshTelemetry(); renderTab(); }
  }

  btnApplyAllTab.onclick = async () => {
    const list = tweaks[currentTab] || [];
    if (!list.length) return;
    btnApplyAllTab.disabled = true;
    try { for (const item of list) { await executeTweak(item, "apply"); } }
    finally { btnApplyAllTab.disabled = false; }
  };

  function makeSwitch(id, checked) {
    return `<label class="cm-switch"><input type="checkbox" id="${id}" ${checked ? "checked" : ""} /><span class="cm-slider"></span></label>`;
  }

  // ==================== RENDERERS ====================
  function renderTweakCards(list) {
    const grid = document.createElement("div");
    grid.className = "tweak-grid";
    for (const item of list) {
      const card = document.createElement("div");
      card.className = "tweak-card";
      const busy = runningIds.has(item.id);

      card.innerHTML = `
        <div>
          <div class="tweak-top">
            <div class="tweak-title">${item.title}</div>
            <span class="tweak-badge">${item.badge || "Tweak"}</span>
          </div>
          <p class="tweak-desc" style="margin-top:6px;">${item.desc}</p>
        </div>
        <div class="tweak-foot">
          <button class="primary-btn js-apply" ${busy ? "disabled" : ""}>
            ${busy ? "Executando..." : "Aplicar"}
          </button>
          ${item.revert ? `<button class="ghost-btn js-revert" ${busy ? "disabled" : ""}>Reverter</button>` : ""}
        </div>
      `;

      card.querySelector(".js-apply").onclick = () => executeTweak(item, "apply");
      const revBtn = card.querySelector(".js-revert");
      if (revBtn) revBtn.onclick = () => executeTweak(item, "revert");
      grid.appendChild(card);
    }
    return grid;
  }

  // ==================== 4 PRESETS ESCALONADOS (MÁXIMO AO MÍNIMO) ====================
  const TIER_PRESETS = [
    {
      id: "tier-extremo",
      rank: "NÍVEL 1 • MÁXIMO",
      name: "Extremo (FPS Máximo)",
      color: "#ef4444",
      summary: "Latência zero e FPS no teto. Liga Modo Ultra, C-States Extremo, Core Parking OFF, CPU 100%, Plano Combo Ultra, Boost Agressivo, MMCSS, HAGS, MPO Off, TCPNoDelay e limpeza RAM >= 75%.",
      cfg: {
        autoCleanOnThreshold: true, ramThresholdPct: 75, cleanStandby: true, cleanWorkingSets: true, cleanFileCache: true, cleanModified: true, cleanCombine: true,
        autoCleanIntervalEnabled: true, autoCleanIntervalMin: 15,
        autoPrioEnabled: true, boostForeground: true, foregroundPriority: "High", backgroundPriority: "Idle",
        heavyCpuPct: 5, heavyRamMB: 200, reduceIoPriority: true, ioPriorityLevel: "VeryLow", reduceMemPriority: true, memPriorityLevel: "VeryLow", efficiencyMode: true,
        ultraMode: true, ultraPaused: false,
        cpuCStates: "Extremo", cpuDisableCoreParking: true, cpuMinStatePct: 100, cpuAggressiveBoost: true, cpuActiveCooling: true, cpuMmcssGames: true, cpuFastClockResponse: true
      },
      importUltra: true,
      trimNow: true,
      restoreAll: false,
      ps: `
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "SystemResponsiveness" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "NetworkThrottlingIndex" /t REG_DWORD /d 4294967295 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Scheduling Category" /t REG_SZ /d "High" /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "SFIO Priority" /t REG_SZ /d "High" /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "GPU Priority" /t REG_DWORD /d 8 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Priority" /t REG_DWORD /d 6 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "Win32PrioritySeparation" /t REG_DWORD /d 38 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "IRQ8Priority" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling" /v "PowerThrottlingOff" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v "GlobalTimerResolutionRequests" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v "HwSchMode" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v "OverlayTestMode" /t REG_DWORD /d 5 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_Enabled" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_FSEBehaviorMode" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseSpeed" /t REG_SZ /d "0" /f | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold1" /t REG_SZ /d "0" /f | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold2" /t REG_SZ /d "0" /f | Out-Null
Get-ChildItem "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces" -ErrorAction SilentlyContinue | ForEach-Object {
  Set-ItemProperty -Path $_.PSPath -Name "TcpAckFrequency" -Value 1 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $_.PSPath -Name "TCPNoDelay" -Value 1 -Type DWord -ErrorAction SilentlyContinue
}
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 100 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 100 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFBOOSTMODE 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR SYSCOOLPOL 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCPOL 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTHRESH 10 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECPOL 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFDECTIME 2 2>$null
powercfg /setactive SCHEME_CURRENT 2>$null
Write-Output "Preset Nivel 1 (EXTREMO - FPS Maximo) aplicado."
`
    },
    {
      id: "tier-alto",
      rank: "NÍVEL 2 • ALTO",
      name: "Alto (Competitivo)",
      color: "#f59e0b",
      summary: "Alto ganho de FPS sem travar Discord/navegador. Priorização Automática + EcoQoS, C-States Médio, Core Parking OFF, CPU mín. 50%, Boost Agressivo, MMCSS, MPO Off, TCPNoDelay e RAM >= 80%.",
      cfg: {
        autoCleanOnThreshold: true, ramThresholdPct: 80, cleanStandby: true, cleanWorkingSets: true, cleanFileCache: true, cleanModified: true, cleanCombine: true,
        autoCleanIntervalEnabled: true, autoCleanIntervalMin: 30,
        autoPrioEnabled: true, boostForeground: true, foregroundPriority: "AboveNormal", backgroundPriority: "Idle",
        heavyCpuPct: 8, heavyRamMB: 300, reduceIoPriority: true, ioPriorityLevel: "Low", reduceMemPriority: true, memPriorityLevel: "Low", efficiencyMode: true,
        ultraMode: false, ultraPaused: false,
        cpuCStates: "Médio", cpuDisableCoreParking: true, cpuMinStatePct: 50, cpuAggressiveBoost: true, cpuActiveCooling: true, cpuMmcssGames: true, cpuFastClockResponse: true
      },
      importUltra: false,
      trimNow: true,
      restoreAll: false,
      ps: `
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "SystemResponsiveness" /t REG_DWORD /d 10 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Scheduling Category" /t REG_SZ /d "High" /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "SFIO Priority" /t REG_SZ /d "High" /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "GPU Priority" /t REG_DWORD /d 8 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Priority" /t REG_DWORD /d 6 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "Win32PrioritySeparation" /t REG_DWORD /d 38 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v "GlobalTimerResolutionRequests" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v "HwSchMode" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v "OverlayTestMode" /t REG_DWORD /d 5 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_Enabled" /t REG_DWORD /d 0 /f | Out-Null
Get-ChildItem "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces" -ErrorAction SilentlyContinue | ForEach-Object {
  Set-ItemProperty -Path $_.PSPath -Name "TcpAckFrequency" -Value 1 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $_.PSPath -Name "TCPNoDelay" -Value 1 -Type DWord -ErrorAction SilentlyContinue
}
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 0 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLESTATEMAX 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 100 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 50 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFBOOSTMODE 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR SYSCOOLPOL 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCPOL 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFINCTHRESH 10 2>$null
powercfg /setactive SCHEME_CURRENT 2>$null
Write-Output "Preset Nivel 2 (ALTO - Competitivo) aplicado."
`
    },
    {
      id: "tier-medio",
      rank: "NÍVEL 3 • MÉDIO",
      name: "Médio (Leve / Diário)",
      color: "#38bdf8",
      summary: "Equilíbrio entre FPS, temperatura baixa e multitarefa. Priorização suave (BelowNormal), C-States Leve, CPU mín. 15%, MMCSS Games, GameDVR Off e limpeza RAM >= 85%.",
      cfg: {
        autoCleanOnThreshold: true, ramThresholdPct: 85, cleanStandby: true, cleanWorkingSets: true, cleanFileCache: true, cleanModified: false, cleanCombine: true,
        autoCleanIntervalEnabled: false, autoCleanIntervalMin: 30,
        autoPrioEnabled: true, boostForeground: true, foregroundPriority: "AboveNormal", backgroundPriority: "BelowNormal",
        heavyCpuPct: 15, heavyRamMB: 600, reduceIoPriority: true, ioPriorityLevel: "Low", reduceMemPriority: false, memPriorityLevel: "Low", efficiencyMode: true,
        ultraMode: false, ultraPaused: false,
        cpuCStates: "Leve", cpuDisableCoreParking: false, cpuMinStatePct: 15, cpuAggressiveBoost: false, cpuActiveCooling: true, cpuMmcssGames: true, cpuFastClockResponse: false
      },
      importUltra: false,
      trimNow: false,
      restoreAll: false,
      ps: `
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Scheduling Category" /t REG_SZ /d "High" /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "GPU Priority" /t REG_DWORD /d 8 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games" /v "Priority" /t REG_DWORD /d 6 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_Enabled" /t REG_DWORD /d 0 /f | Out-Null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 0 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLESTATEMAX 2 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 10 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 15 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFBOOSTMODE 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR SYSCOOLPOL 1 2>$null
powercfg /setactive SCHEME_CURRENT 2>$null
Write-Output "Preset Nivel 3 (MEDIO - Leve/Diario) aplicado."
`
    },
    {
      id: "tier-minimo",
      rank: "NÍVEL 4 • MÍNIMO",
      name: "Mínimo (Seguro / Padrão)",
      color: "#22c55e",
      summary: "Mínima intervenção, silêncio e economia de energia. Desliga Modo Ultra e priorização automática, restaura prioridades para Normal, CPU padrão (5%, C-States padrão) e limpa RAM só >= 92%.",
      cfg: {
        autoCleanOnThreshold: true, ramThresholdPct: 92, cleanStandby: true, cleanWorkingSets: false, cleanFileCache: false, cleanModified: false, cleanCombine: false,
        autoCleanIntervalEnabled: false, autoCleanIntervalMin: 60,
        autoPrioEnabled: false, boostForeground: false, foregroundPriority: "Normal", backgroundPriority: "BelowNormal",
        heavyCpuPct: 25, heavyRamMB: 1024, reduceIoPriority: false, ioPriorityLevel: "Low", reduceMemPriority: false, memPriorityLevel: "Low", efficiencyMode: false,
        ultraMode: false, ultraPaused: false,
        cpuCStates: "Desativado", cpuDisableCoreParking: false, cpuMinStatePct: 5, cpuAggressiveBoost: false, cpuActiveCooling: false, cpuMmcssGames: false, cpuFastClockResponse: false
      },
      importUltra: false,
      trimNow: false,
      restoreAll: true,
      ps: `
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "SystemResponsiveness" /t REG_DWORD /d 20 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "Win32PrioritySeparation" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling" /v "PowerThrottlingOff" /t REG_DWORD /d 0 /f | Out-Null
powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLEDISABLE 0 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR IDLESTATEMAX 0 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR CPMINCORES 10 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PROCTHROTTLEMIN 5 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR PERFBOOSTMODE 1 2>$null
powercfg /setacvalueindex SCHEME_CURRENT SUB_PROCESSOR SYSCOOLPOL 0 2>$null
powercfg /setactive SCHEME_CURRENT 2>$null
Write-Output "Preset Nivel 4 (MINIMO - Seguro/Padrao) aplicado."
`
    }
  ];

  async function applyTierPreset(preset) {
    runningIds.add(preset.id);
    renderTab();
    appendLog(`==> Aplicando ${preset.rank}: ${preset.name}...`, "warn");
    if (preset.importUltra) {
      await api.importUltraPowerPlan();
    }
    const r = await api.runPowerShell(preset.id, preset.ps);
    await saveCfgPatch({ ...preset.cfg, activeTierPreset: preset.id }, false);
    if (preset.restoreAll) {
      await api.restoreAllPriorities();
    }
    if (preset.trimNow) {
      const tr = await api.trimRam({ workingSets: true, fileCache: true, standby: true, modified: true, combine: true });
      appendLog(`[${preset.name}] RAM limpa: ${tr.freedMB} MB liberados.`, "ok");
    }
    runningIds.delete(preset.id);
    appendLog(r.ok ? `${preset.name} aplicado com sucesso!` : `Finalizado com avisos (${r.code}).`, r.ok ? "ok" : "err");
    await refreshTelemetry();
    renderTab();
  }

  let quickTopic = "profiles";
  function renderQuickTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "16px";

    const s = sysInfo || {};
    const stats = document.createElement("div");
    stats.className = "stats-grid";
    stats.innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Processador</div>
        <div class="stat-val" title="${s.cpu || ""}">${s.cpu || "Detectando..."}</div>
        <div class="stat-sub">${s.cores || "--"} threads lógicas</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Memória RAM</div>
        <div class="stat-val" id="live-ram-pct">${s.usedMemPct ?? "--"}% em uso</div>
        <div class="stat-sub" id="live-ram-sub">${s.freeMemGB ?? "--"} GB livres de ${s.totalMemGB ?? "--"} GB</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">GPU Principal</div>
        <div class="stat-val" title="${s.gpu || ""}">${s.gpu || "Detectando..."}</div>
        <div class="stat-sub">Plano: ${s.plan || "--"}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Disco C: & Update</div>
        <div class="stat-val">${s.cFreeGB ?? "--"} GB livres</div>
        <div class="stat-sub">Windows Update: ${s.wua || "--"}</div>
      </div>
    `;
    wrap.appendChild(stats);

    // 4-Level Tier Presets Section (Max to Min)
    const tierBox = document.createElement("details");
    tierBox.className = "panel-box quick-topic";
    tierBox.innerHTML = `
      <summary>Perfis de desempenho</summary>
      <p style="font-size:12px;color:var(--text-muted);margin-bottom:12px;">
        Cada perfil altera ajustes de energia, CPU, GPU, memória, rede e Windows.
      </p>
      <div id="tier-grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;"></div>
    `;
    const tGrid = tierBox.querySelector("#tier-grid");
    for (const p of TIER_PRESETS) {
      const active = cfg.activeTierPreset === p.id;
      const busy = runningIds.has(p.id);
      const card = document.createElement("div");
      card.className = "tweak-card";
      card.style.borderColor = active ? p.color : "";
      card.style.boxShadow = active ? `0 0 18px ${p.color}33` : "";
      card.innerHTML = `
        <div>
          <div class="tweak-top">
            <div class="tweak-title">${p.name}</div>
            <span class="tweak-badge" style="border-color:${p.color};color:${p.color};">${active ? "ATIVO • " : ""}${p.rank}</span>
          </div>
          <p class="tweak-desc" style="margin-top:6px;">${p.summary}</p>
        </div>
        <div class="tweak-foot">
          <button class="${active ? "ghost-btn" : "primary-btn"} cm-full-btn js-tier-apply" ${busy ? "disabled" : ""}>
            ${busy ? "Aplicando..." : active ? "Reaplicar Preset" : `Aplicar ${p.name}`}
          </button>
        </div>
      `;
      card.querySelector(".js-tier-apply").onclick = () => applyTierPreset(p);
      tGrid.appendChild(card);
    }
    const quickBox = document.createElement("details");
    quickBox.className = "panel-box quick-topic";
    quickBox.innerHTML = "<summary>Ajustes rápidos</summary>";
    quickBox.append(renderTweakCards(tweaks.quick || []));
    for (const [key, panel] of [["profiles",tierBox],["tweaks",quickBox]]) {
      panel.name = "quick-sections";
      panel.open = key === quickTopic;
      panel.ontoggle = () => {
        if (!panel.isConnected) return;
        if (panel.open) quickTopic = key;
        else if (quickTopic === key) quickTopic = "";
      };
      wrap.append(panel);
    }
    return wrap;
  }

  // ==================== DASHBOARD RAM (COMBOMEM TEMPO REAL) ====================
  async function loadRamProcesses() {
    ramProcs = await api.getRamProcesses();
    if (currentTab === "ram") renderTab();
  }

  function renderRamTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";

    const s = sysInfo || {};
    const pct = s.usedMemPct ?? 0;
    const circ = 2 * Math.PI * 62;
    const dashOffset = circ * (1 - Math.min(100, Math.max(0, pct)) / 100);

    // Hardware Summary Cards right above Dashboard RAM
    const hwTop = document.createElement("div");
    hwTop.className = "stats-grid";
    hwTop.innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Processador</div>
        <div class="stat-val" title="${s.cpu || ""}">${s.cpu || "Detectando..."}</div>
        <div class="stat-sub">${s.cores || "--"} threads lógicas</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Memória RAM</div>
        <div class="stat-val" id="live-ram-pct">${s.usedMemPct ?? "--"}% em uso</div>
        <div class="stat-sub" id="live-ram-sub">${s.freeMemGB ?? "--"} GB livres de ${s.totalMemGB ?? "--"} GB</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">GPU Principal</div>
        <div class="stat-val" title="${s.gpu || ""}">${s.gpu || "Detectando..."}</div>
        <div class="stat-sub">Plano: ${s.plan || "--"}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Disco C: & Update</div>
        <div class="stat-val">${s.cFreeGB ?? "--"} GB livres</div>
        <div class="stat-sub">Windows Update: ${s.wua || "--"}</div>
      </div>
    `;
    wrap.appendChild(hwTop);

    // Top 2-column Dashboard (Gauge + Actions/Controls)
    const topGrid = document.createElement("div");
    topGrid.className = "cm-dash-top";

    const gaugeCard = document.createElement("div");
    gaugeCard.className = "panel-box cm-gauge-card";
    gaugeCard.innerHTML = `
      <div class="cm-sec-title" style="align-self:flex-start;">USO DE RAM</div>
      <div class="cm-gauge-wrap">
        <svg class="cm-gauge-svg" viewBox="0 0 152 152">
          <circle class="cm-gauge-bg" cx="76" cy="76" r="62"></circle>
          <circle id="cm-gauge-fg" class="cm-gauge-fg" cx="76" cy="76" r="62" stroke-dasharray="${circ}" stroke-dashoffset="${dashOffset}"></circle>
        </svg>
        <div class="cm-gauge-center">
          <div id="cm-gauge-pct" class="cm-gauge-pct">${pct}%</div>
          <div id="cm-gauge-sub" class="cm-gauge-sub">${s.usedMemGB ?? "--"} / ${s.totalMemGB ?? "--"} GB</div>
        </div>
      </div>
    `;

    const ctrlCard = document.createElement("div");
    ctrlCard.className = "panel-box";
    ctrlCard.innerHTML = `
      <div style="margin-bottom:12px;">
        <div id="cm-usage-line" style="font-size:14px;font-weight:700;color:var(--text-strong);">${s.usedMemGB ?? "--"} GB em uso de ${s.totalMemGB ?? "--"} GB</div>
        <div id="cm-demote-line" style="font-size:12px;color:#f59e0b;margin-top:3px;">Rebaixando ${s.demotedCount ?? 0} processo(s) em 2º plano</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
        <button id="btn-trim-now" class="primary-btn cm-full-btn">Limpar RAM agora</button>
        <button id="btn-demote-now" class="ghost-btn cm-full-btn">Rebaixar processos pesados agora</button>
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Limpeza automática ao atingir o limite</div></div>
        ${makeSwitch("sw-auto-thresh", cfg.autoCleanOnThreshold)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Limite de RAM (%)</div></div>
        <input type="number" id="inp-ram-thresh" class="cm-num-input" min="40" max="98" value="${cfg.ramThresholdPct}" />
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Limpar lista standby</div></div>
        ${makeSwitch("sw-standby", cfg.cleanStandby)}
      </div>
    `;

    topGrid.appendChild(gaugeCard);
    topGrid.appendChild(ctrlCard);
    wrap.appendChild(topGrid);

    // 4 Live Stat Cards
    const statsGrid = document.createElement("div");
    statsGrid.className = "stats-grid";
    statsGrid.innerHTML = `
      <div class="stat-card">
        <div class="stat-label">RAM LIVRE</div>
        <div id="cm-card-free" class="stat-val" style="font-size:22px;">${s.freeMemGB ?? "--"} GB</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">PROCESSOS</div>
        <div id="cm-card-procs" class="stat-val" style="font-size:22px;">${s.procCount ?? "--"}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">REBAIXADOS</div>
        <div id="cm-card-demoted" class="stat-val" style="font-size:22px;color:#f59e0b;">${s.demotedCount ?? 0}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">LIBERADO NA SESSÃO</div>
        <div id="cm-card-freed" class="stat-val" style="font-size:22px;">${s.sessionFreedGB ?? "0.00"} GB</div>
      </div>
    `;
    wrap.appendChild(statsGrid);

    // Auto Clean & Kernel Levels Box
    const autoBox = document.createElement("div");
    autoBox.className = "panel-box";
    autoBox.innerHTML = `
      <div class="cm-sec-title">LIMPEZA AUTOMÁTICA & NÍVEIS KERNEL</div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Notificar após cada limpeza</div></div>
        ${makeSwitch("sw-notify-clean", cfg.notifyAfterClean)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Limpar automaticamente a cada</div></div>
        <div style="display:flex;align-items:center;gap:10px;">
          ${makeSwitch("sw-timer-clean", cfg.autoCleanIntervalEnabled)}
          <input type="number" id="inp-timer-min" class="cm-num-input" min="1" max="240" value="${cfg.autoCleanIntervalMin}" />
          <span style="font-size:12px;color:var(--text-muted);">minutos</span>
        </div>
      </div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:12px;padding-top:10px;border-top:1px solid var(--border-subtle);font-size:12px;color:var(--text-base);">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="chk-ws" ${cfg.cleanWorkingSets ? "checked" : ""}/> Working Sets</label>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="chk-fc" ${cfg.cleanFileCache ? "checked" : ""}/> System File Cache</label>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="chk-md" ${cfg.cleanModified ? "checked" : ""}/> Modified Page List</label>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="chk-cb" ${cfg.cleanCombine ? "checked" : ""}/> Combine Memory</label>
      </div>
    `;
    wrap.appendChild(autoBox);

    // Bind Dashboard events
    ctrlCard.querySelector("#btn-trim-now").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Limpando RAM...";
      appendLog("Executando limpeza nativa de memória (5 níveis Kernel)...", "warn");
      const r = await api.trimRam({
        workingSets: cfg.cleanWorkingSets,
        fileCache: cfg.cleanFileCache,
        standby: cfg.cleanStandby,
        modified: cfg.cleanModified,
        combine: cfg.cleanCombine
      });
      appendLog(r.ok ? `RAM limpa! Liberado: ${r.freedMB} MB | Livre agora: ${r.freeAfterGB} GB` : `Erro: ${r.log}`, r.ok ? "ok" : "err");
      await refreshTelemetry();
      await loadRamProcesses();
      btn.disabled = false;
      btn.textContent = "Limpar RAM agora";
    };

    ctrlCard.querySelector("#btn-demote-now").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Rebaixando processos...";
      await api.demoteHeavyNow();
      await refreshTelemetry();
      await loadRamProcesses();
      btn.disabled = false;
      btn.textContent = "Rebaixar processos pesados agora";
    };

    ctrlCard.querySelector("#sw-auto-thresh").onchange = (e) => saveCfgPatch({ autoCleanOnThreshold: e.target.checked });
    ctrlCard.querySelector("#inp-ram-thresh").onchange = (e) => saveCfgPatch({ ramThresholdPct: Math.max(40, Math.min(98, Number(e.target.value) || 85)) });
    ctrlCard.querySelector("#sw-standby").onchange = (e) => saveCfgPatch({ cleanStandby: e.target.checked });

    autoBox.querySelector("#sw-notify-clean").onchange = (e) => saveCfgPatch({ notifyAfterClean: e.target.checked });
    autoBox.querySelector("#sw-timer-clean").onchange = (e) => saveCfgPatch({ autoCleanIntervalEnabled: e.target.checked });
    autoBox.querySelector("#inp-timer-min").onchange = (e) => saveCfgPatch({ autoCleanIntervalMin: Math.max(1, Number(e.target.value) || 30) });
    autoBox.querySelector("#chk-ws").onchange = (e) => saveCfgPatch({ cleanWorkingSets: e.target.checked });
    autoBox.querySelector("#chk-fc").onchange = (e) => saveCfgPatch({ cleanFileCache: e.target.checked });
    autoBox.querySelector("#chk-md").onchange = (e) => saveCfgPatch({ cleanModified: e.target.checked });
    autoBox.querySelector("#chk-cb").onchange = (e) => saveCfgPatch({ cleanCombine: e.target.checked });

    // Top 25 Process Manager Panel
    const procBox = document.createElement("div");
    procBox.className = "panel-box";
    procBox.innerHTML = `
      <div class="panel-row" style="margin-bottom:10px;">
        <div>
          <h3 style="color:var(--text-strong);font-size:14px;">Processos em Execução (Top 25 RAM)</h3>
          <p style="font-size:11.5px;color:var(--text-muted);">Limpe RAM, ajuste prioridade ou marque processos para rebaixar sempre em 2º plano.</p>
        </div>
        <div style="display:flex;gap:8px;">
          <button id="btn-restore-prios" class="ghost-btn">Restaurar Todos</button>
          <button id="btn-refresh-procs" class="ghost-btn">Atualizar Processos</button>
        </div>
      </div>
      <div id="proc-list" class="app-list"></div>
    `;
    const pList = procBox.querySelector("#proc-list");
    if (!ramProcs.length) {
      pList.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:6px 0;">Clique em "Atualizar Processos" para listar os maiores consumidores de RAM.</div>`;
    } else {
      const demSet = new Set((cfg.demoteProcesses || []).map(x => x.toLowerCase()));
      for (const pr of ramProcs) {
        const isMarked = demSet.has(pr.name.toLowerCase());
        const row = document.createElement("div");
        row.className = "app-row";
        row.innerHTML = `
          <div class="app-info">
            <div class="app-name">${pr.name} <span style="font-size:11px;color:var(--text-muted);font-weight:400;">(PID ${pr.pid})</span> ${isMarked ? `<span class="tweak-badge" style="margin-left:6px;">Rebaixar</span>` : ""}</div>
            <div class="app-meta">${pr.memMB} MB • Prioridade: ${pr.priority}</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="ghost-btn js-trim" style="padding:5px 9px;font-size:11.5px;">Trim</button>
            <button class="primary-btn js-high" style="padding:5px 9px;font-size:11.5px;">High</button>
            <button class="ghost-btn js-low" style="padding:5px 9px;font-size:11.5px;">Idle</button>
            <button class="${isMarked ? "danger-btn" : "ghost-btn"} js-mark" style="padding:5px 9px;font-size:11.5px;">${isMarked ? "Desmarcar" : "Rebaixar"}</button>
          </div>
        `;
        row.querySelector(".js-trim").onclick = async () => { await api.boostProcess(pr.pid, "trim"); loadRamProcesses(); };
        row.querySelector(".js-high").onclick = async () => { await api.boostProcess(pr.pid, "high"); loadRamProcesses(); };
        row.querySelector(".js-low").onclick = async () => { await api.boostProcess(pr.pid, "low"); loadRamProcesses(); };
        row.querySelector(".js-mark").onclick = async () => {
          const list = new Set(cfg.demoteProcesses || []);
          const key = pr.name;
          if (demSet.has(key.toLowerCase())) {
            for (const x of Array.from(list)) if (x.toLowerCase() === key.toLowerCase()) list.delete(x);
          } else {
            list.add(key);
          }
          await saveCfgPatch({ demoteProcesses: Array.from(list) }, true);
        };
        pList.appendChild(row);
      }
    }
    procBox.querySelector("#btn-refresh-procs").onclick = loadRamProcesses;
    procBox.querySelector("#btn-restore-prios").onclick = async () => {
      await api.restoreAllPriorities();
      await refreshTelemetry();
      await loadRamProcesses();
    };
    wrap.appendChild(procBox);

    return wrap;
  }

  // ==================== PRIORIZAÇÃO AUTOMÁTICA ====================
  function renderAutoPrioTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";

    const mainBox = document.createElement("div");
    mainBox.className = "panel-box";
    mainBox.innerHTML = `
      <p style="font-size:12px;color:var(--text-muted);margin-bottom:10px;line-height:1.45;">
        Processos marcados como "Rebaixar" na aba Dashboard RAM (baixo risco, sem utilidade durante o jogo) são sempre rebaixados, estejam pesados ou não. O limite de CPU/RAM abaixo é um critério extra para pegar processos desconhecidos fora da lista.
      </p>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Ativar priorização automática</div></div>
        ${makeSwitch("sw-autoprio", cfg.autoPrioEnabled)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Aumentar prioridade do app em foco</div></div>
        ${makeSwitch("sw-boostfg", cfg.boostForeground)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Prioridade do app em foco</div></div>
        <select id="sel-fg-prio" class="cm-select">
          <option value="AboveNormal" ${cfg.foregroundPriority === "AboveNormal" ? "selected" : ""}>AboveNormal</option>
          <option value="High" ${cfg.foregroundPriority === "High" ? "selected" : ""}>High</option>
          <option value="Normal" ${cfg.foregroundPriority === "Normal" ? "selected" : ""}>Normal</option>
        </select>
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Prioridade de fundo (rebaixados)</div></div>
        <select id="sel-bg-prio" class="cm-select">
          <option value="Idle" ${cfg.backgroundPriority === "Idle" ? "selected" : ""}>Idle</option>
          <option value="BelowNormal" ${cfg.backgroundPriority === "BelowNormal" ? "selected" : ""}>BelowNormal</option>
        </select>
      </div>
    `;

    const critBox = document.createElement("div");
    critBox.className = "panel-box";
    critBox.innerHTML = `
      <div class="cm-sec-title">CRITÉRIO EXTRA</div>
      <p style="font-size:11.5px;color:var(--text-muted);margin-bottom:10px;">Critério para pegar processos desconhecidos fora da lista.</p>
      <div class="cm-setting-row" style="border-bottom:none;">
        <div class="cm-setting-info"><div class="cm-setting-title">Considerar pesado acima de</div></div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <input type="number" id="inp-heavy-cpu" class="cm-num-input" min="1" max="100" value="${cfg.heavyCpuPct}" />
          <span style="font-size:12px;color:var(--text-muted);">% CPU &nbsp; ou</span>
          <input type="number" id="inp-heavy-ram" class="cm-num-input" min="50" max="16384" value="${cfg.heavyRamMB}" />
          <span style="font-size:12px;color:var(--text-muted);">MB de RAM</span>
        </div>
      </div>
    `;

    const advBox = document.createElement("div");
    advBox.className = "panel-box";
    advBox.innerHTML = `
      <div class="cm-sec-title">REBAIXAMENTO AVANÇADO</div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Também reduzir prioridade de I/O</div></div>
        <div style="display:flex;align-items:center;gap:10px;">
          <select id="sel-io-lvl" class="cm-select">
            <option value="Low" ${cfg.ioPriorityLevel === "Low" ? "selected" : ""}>Low</option>
            <option value="VeryLow" ${cfg.ioPriorityLevel === "VeryLow" ? "selected" : ""}>VeryLow</option>
          </select>
          ${makeSwitch("sw-red-io", cfg.reduceIoPriority)}
        </div>
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Também reduzir prioridade de memória</div></div>
        <div style="display:flex;align-items:center;gap:10px;">
          <select id="sel-mem-lvl" class="cm-select">
            <option value="Low" ${cfg.memPriorityLevel === "Low" ? "selected" : ""}>Low</option>
            <option value="VeryLow" ${cfg.memPriorityLevel === "VeryLow" ? "selected" : ""}>VeryLow</option>
          </select>
          ${makeSwitch("sw-red-mem", cfg.reduceMemPriority)}
        </div>
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Efficiency Mode (throttling de energia/CPU)</div>
          <div class="cm-setting-desc">Funciona mesmo com anti-cheats como Vanguard ativos (usa EcoQoS, não faz trim de memória no processo).</div>
        </div>
        ${makeSwitch("sw-eff-mode", cfg.efficiencyMode)}
      </div>
    `;

    mainBox.querySelector("#sw-autoprio").onchange = (e) => saveCfgPatch({ autoPrioEnabled: e.target.checked });
    mainBox.querySelector("#sw-boostfg").onchange = (e) => saveCfgPatch({ boostForeground: e.target.checked });
    mainBox.querySelector("#sel-fg-prio").onchange = (e) => saveCfgPatch({ foregroundPriority: e.target.value });
    mainBox.querySelector("#sel-bg-prio").onchange = (e) => saveCfgPatch({ backgroundPriority: e.target.value });

    critBox.querySelector("#inp-heavy-cpu").onchange = (e) => saveCfgPatch({ heavyCpuPct: Math.max(1, Number(e.target.value) || 8) });
    critBox.querySelector("#inp-heavy-ram").onchange = (e) => saveCfgPatch({ heavyRamMB: Math.max(50, Number(e.target.value) || 300) });

    advBox.querySelector("#sel-io-lvl").onchange = (e) => saveCfgPatch({ ioPriorityLevel: e.target.value });
    advBox.querySelector("#sw-red-io").onchange = (e) => saveCfgPatch({ reduceIoPriority: e.target.checked });
    advBox.querySelector("#sel-mem-lvl").onchange = (e) => saveCfgPatch({ memPriorityLevel: e.target.value });
    advBox.querySelector("#sw-red-mem").onchange = (e) => saveCfgPatch({ reduceMemPriority: e.target.checked });
    advBox.querySelector("#sw-eff-mode").onchange = (e) => saveCfgPatch({ efficiencyMode: e.target.checked });

    wrap.appendChild(mainBox);
    wrap.appendChild(critBox);
    wrap.appendChild(advBox);
    return wrap;
  }

  // ==================== JOGO / PRIORIDADE ====================
  async function loadAllProcesses() {
    allProcs = await api.listAllProcesses();
    if (currentTab === "gameprio" || currentTab === "ultra") renderTab();
  }

  async function addPinnedProcess(name) {
    const clean = String(name || "").trim().replace(/\.exe$/i, "");
    if (!clean) return;
    const exists = (cfg.pinnedProcesses || []).some(x => x.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      const next = [...(cfg.pinnedProcesses || []), clean];
      await saveCfgPatch({ pinnedProcesses: next }, true);
      appendLog(`[Jogo / Prioridade] Fixado como prioridade Alta / Isento do Ultra: ${clean}`, "ok");
    }
  }

  async function removePinnedProcess(name) {
    if (!name) return;
    const next = (cfg.pinnedProcesses || []).filter(x => x.toLowerCase() !== name.toLowerCase());
    selectedPinnedProc = "";
    await saveCfgPatch({ pinnedProcesses: next }, true);
    appendLog(`[Jogo / Prioridade] Removido da lista de fixados: ${name}`, "info");
  }

  function renderGamePrioTab() {
    const box = document.createElement("div");
    box.className = "panel-box";
    box.innerHTML = `
      <p style="font-size:12px;color:var(--text-muted);line-height:1.45;">
        Processos fixados aqui sempre recebem prioridade alta e NUNCA são rebaixados, mesmo que não estejam com a janela em foco — use para o jogo (ou launcher/anti-cheat dele). É a mesma lista usada pela aba "Modo Ultra" para decidir o que não rebaixar.
      </p>
      <div class="cm-dual-lists">
        <div>
          <div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">PROCESSOS EM EXECUÇÃO (${allProcs.length})</div>
          <div id="gp-run-list" class="cm-listbox"></div>
        </div>
        <div>
          <div style="font-size:11.5px;font-weight:700;color:var(--accent);margin-bottom:6px;">FIXADOS / PRIORIDADE ALTA (${(cfg.pinnedProcesses || []).length})</div>
          <div id="gp-pin-list" class="cm-listbox"></div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px;">
        <button id="gp-refresh" class="ghost-btn cm-full-btn">Atualizar lista</button>
        <button id="gp-remove" class="danger-btn cm-full-btn">Remover selecionado</button>
      </div>
      <div style="margin-top:10px;">
        <button id="gp-add-sel" class="primary-btn cm-full-btn">Adicionar processo selecionado >></button>
      </div>

      <div style="display:flex;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap;">
        <span style="font-size:12px;color:var(--text-muted);">Ou digite o nome manualmente</span>
        <input id="gp-manual-inp" class="search-input" placeholder="nome do processo, ex: valorant" style="flex:1;min-width:180px;" />
        <button id="gp-manual-add" class="ghost-btn">Adicionar</button>
        <button id="gp-add-fg" class="ghost-btn">Adicionar processo em foco</button>
      </div>
    `;

    const runEl = box.querySelector("#gp-run-list");
    if (!allProcs.length) {
      runEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:10px;">Carregando processos...</div>`;
    } else {
      for (const p of allProcs) {
        const it = document.createElement("div");
        it.className = `cm-list-item ${selectedRunProc === p.name ? "selected" : ""}`;
        it.innerHTML = `<span>${p.name}</span><span style="font-size:11px;opacity:0.75;">${p.memMB} MB</span>`;
        it.onclick = () => { selectedRunProc = p.name; renderTab(); };
        it.ondblclick = () => addPinnedProcess(p.name);
        runEl.appendChild(it);
      }
    }

    const pinEl = box.querySelector("#gp-pin-list");
    const pinned = cfg.pinnedProcesses || [];
    if (!pinned.length) {
      pinEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:10px;">Nenhum processo fixado ainda.</div>`;
    } else {
      for (const name of pinned) {
        const it = document.createElement("div");
        it.className = `cm-list-item ${selectedPinnedProc === name ? "selected" : ""}`;
        it.innerHTML = `<span>${name}</span><span style="font-size:11px;opacity:0.8;">Prioridade Alta</span>`;
        it.onclick = () => { selectedPinnedProc = name; renderTab(); };
        pinEl.appendChild(it);
      }
    }

    box.querySelector("#gp-refresh").onclick = loadAllProcesses;
    box.querySelector("#gp-remove").onclick = () => removePinnedProcess(selectedPinnedProc);
    box.querySelector("#gp-add-sel").onclick = () => addPinnedProcess(selectedRunProc);
    box.querySelector("#gp-manual-add").onclick = () => {
      const val = box.querySelector("#gp-manual-inp").value;
      addPinnedProcess(val);
    };
    box.querySelector("#gp-add-fg").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Aguardando 1.5s (foca o jogo)...";
      appendLog("Mude o foco para o jogo/app em 1.5 segundos...", "warn");
      const r = await api.getForegroundProcess();
      if (r && r.name) await addPinnedProcess(r.name);
      else appendLog("Não foi possível detectar processo em foco.", "err");
      btn.disabled = false;
      btn.textContent = "Adicionar processo em foco";
    };

    return box;
  }

  // ==================== MODO ULTRA ====================
  function renderUltraTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";

    const armed = cfg.ultraMode && !cfg.ultraPaused;
    const statusTxt = armed ? "ARMADO — REBAIXANDO TODOS OS PROCESSOS" : cfg.ultraMode && cfg.ultraPaused ? "PAUSADO" : "DESARMADO";

    const banner = document.createElement("div");
    banner.className = `cm-ultra-banner ${armed ? "armed" : ""}`;
    banner.innerHTML = `
      <div class="cm-ultra-title">MODO ULTRA</div>
      <div class="cm-ultra-sub">● ${statusTxt}</div>
    `;
    wrap.appendChild(banner);

    const ctrl = document.createElement("div");
    ctrl.className = "panel-box";
    ctrl.innerHTML = `
      <p style="font-size:12px;color:var(--text-muted);line-height:1.5;margin-bottom:12px;">
        Modo Ultra rebaixa a prioridade de TODOS os processos em execução — sem critério de CPU/RAM, sem lista de "seguro rebaixar" — exceto os processos fixados na aba "Jogo / Prioridade" e os protegidos do sistema. É o modo mais agressivo do app, pensado para jogos CPU-bound onde cada núcleo disponível importa. Outros apps abertos (Discord, navegador, etc.) ficam mais lentos enquanto estiver ativo — fixe o que não quiser afetado antes de ligar.
      </p>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Ativar Modo Ultra</div>
          <div class="cm-setting-desc">${armed ? "Modo Ultra ativo — priorização agressiva em execução." : "Modo Ultra desativado — usando a priorização automática normal."}</div>
        </div>
        ${makeSwitch("sw-ultra-mode", cfg.ultraMode)}
      </div>
      <div style="margin-top:12px;">
        <button id="btn-ultra-pause" class="ghost-btn cm-full-btn" ${!cfg.ultraMode ? "disabled" : ""}>
          ${cfg.ultraPaused ? "Retomar Modo Ultra" : "Pausar Modo Ultra"}
        </button>
      </div>
    `;

    ctrl.querySelector("#sw-ultra-mode").onchange = async (e) => {
      const on = e.target.checked;
      appendLog(on ? "MODO ULTRA ARMADO!" : "Modo Ultra desarmado — restaurando prioridades...", on ? "warn" : "ok");
      await saveCfgPatch({ ultraMode: on, ultraPaused: false }, true);
      await refreshTelemetry();
    };
    ctrl.querySelector("#btn-ultra-pause").onclick = async () => {
      const nextPaused = !cfg.ultraPaused;
      appendLog(nextPaused ? "Modo Ultra pausado." : "Modo Ultra retomado.", "warn");
      await saveCfgPatch({ ultraPaused: nextPaused }, true);
      await refreshTelemetry();
    };
    wrap.appendChild(ctrl);

    const exemptBox = document.createElement("div");
    exemptBox.className = "panel-box";
    exemptBox.innerHTML = `
      <div class="cm-sec-title">APPS ISENTOS DO MODO ULTRA</div>
      <p style="font-size:11.5px;color:var(--text-muted);margin-bottom:10px;">Mesma lista da aba "Jogo / Prioridade" — processos aqui nunca são rebaixados pelo Modo Ultra.</p>
      <div class="cm-dual-lists">
        <div class="cm-listbox" id="ultra-run-box"></div>
        <div class="cm-listbox" id="ultra-pin-box"></div>
      </div>
    `;
    const uRun = exemptBox.querySelector("#ultra-run-box");
    const uPin = exemptBox.querySelector("#ultra-pin-box");
    for (const p of allProcs) {
      const it = document.createElement("div");
      it.className = "cm-list-item";
      it.innerHTML = `<span>${p.name}</span><span style="font-size:11px;opacity:0.7;">+ Fixar</span>`;
      it.onclick = () => addPinnedProcess(p.name);
      uRun.appendChild(it);
    }
    const pinned = cfg.pinnedProcesses || [];
    if (!pinned.length) {
      uPin.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:10px;">Nenhum app isento configurado. Clique em um processo à esquerda para isentar.</div>`;
    } else {
      for (const name of pinned) {
        const it = document.createElement("div");
        it.className = "cm-list-item";
        it.innerHTML = `<span>${name}</span><span style="font-size:11px;color:#ef4444;">Remover</span>`;
        it.onclick = () => removePinnedProcess(name);
        uPin.appendChild(it);
      }
    }
    wrap.appendChild(exemptBox);

    return wrap;
  }

  // ==================== CPU & ENERGIA (TEMPO REAL + TWEAKS) ====================
  function renderCpuTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";

    const cpuRtBox = document.createElement("div");
    cpuRtBox.className = "panel-box";
    cpuRtBox.innerHTML = `
      <p style="font-size:12px;color:var(--text-muted);margin-bottom:12px;line-height:1.45;">
        Ajustes de energia da CPU no plano de energia atual do Windows (só afeta o modo "ligado na tomada" — a bateria não é tocada). Reduz microstutters causados pela CPU entrando em estados de baixo consumo, ao custo de mais calor/energia.
      </p>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Modo ocioso da CPU (C-States)</div>
          <div class="cm-setting-desc">Desativado = padrão do Windows. Leve = bloqueia só o estado MAIS profundo. Médio = equilíbrio entre economia e latência. Extremo = CPU nunca dorme (menor latência possível).</div>
        </div>
        <select id="cpu-cstates" class="cm-select">
          <option value="Desativado" ${cfg.cpuCStates === "Desativado" ? "selected" : ""}>Desativado</option>
          <option value="Leve" ${cfg.cpuCStates === "Leve" ? "selected" : ""}>Leve</option>
          <option value="Médio" ${cfg.cpuCStates === "Médio" ? "selected" : ""}>Médio</option>
          <option value="Extremo" ${cfg.cpuCStates === "Extremo" ? "selected" : ""}>Extremo</option>
        </select>
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info"><div class="cm-setting-title">Desativar Core Parking</div></div>
        ${makeSwitch("sw-core-park", cfg.cpuDisableCoreParking)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Estado mínimo do processador</div>
          <div class="cm-setting-desc">100% mantém a CPU sempre no clock máximo (mais calor); valores baixos economizam energia.</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <input type="number" id="inp-cpu-min" class="cm-num-input" min="0" max="100" value="${cfg.cpuMinStatePct}" />
          <span style="font-size:12px;color:var(--text-muted);">%</span>
          <button id="btn-cpu-min-apply" class="ghost-btn">Aplicar</button>
        </div>
      </div>
      <div style="margin-top:12px;">
        <button id="btn-combo-ultra-plan" class="primary-btn cm-full-btn">Ativar plano de energia Combo Ultra</button>
      </div>
    `;

    const cpuMoreBox = document.createElement("div");
    cpuMoreBox.className = "panel-box";
    cpuMoreBox.innerHTML = `
      <div class="cm-sec-title">MAIS OPÇÕES DE CPU</div>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Boost de clock agressivo</div>
          <div class="cm-setting-desc">Deixa a CPU turbinar acima do clock base com mais disposição durante picos do jogo — reduz quedas de frametime em jogos CPU-bound.</div>
        </div>
        ${makeSwitch("sw-cpu-boost", cfg.cpuAggressiveBoost)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Resfriamento ativo (prioriza cooler, não o clock)</div>
          <div class="cm-setting-desc">Em vez de baixar o clock pra esfriar, deixa a ventoinha trabalhar mais e mantém os núcleos no clock alto — evita throttling térmico em jogos longos.</div>
        </div>
        ${makeSwitch("sw-cpu-cool", cfg.cpuActiveCooling)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Priorizar threads de jogo no agendador (MMCSS)</div>
          <div class="cm-setting-desc">Aumenta a prioridade que o Windows dá às threads de jogos DirectX no agendador (GPU Priority=8, Priority=6, High).</div>
        </div>
        ${makeSwitch("sw-cpu-mmcss", cfg.cpuMmcssGames)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Resposta de clock rápida sob demanda</div>
          <div class="cm-setting-desc">Faz a CPU pular direto pro clock mais alto assim que precisar, sem descer o clock às pressas nos micro-momentos ociosos.</div>
        </div>
        ${makeSwitch("sw-cpu-fastclk", cfg.cpuFastClockResponse)}
      </div>
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Timer Resolution 0.5ms em tempo real (Combo Kernel)</div>
          <div class="cm-setting-desc">Trava o relógio do kernel Windows em 0.5ms (NtSetTimerResolution) enquanto o otimizador está rodando na bandeja — reduz input lag e micro-stutters.</div>
        </div>
        ${makeSwitch("sw-cpu-timer05", cfg.timerResolution05ms !== false)}
      </div>
    `;

    cpuRtBox.querySelector("#cpu-cstates").onchange = async (e) => {
      cfg.cpuCStates = e.target.value;
      await api.applyCpuRealtime("cstates", e.target.value);
      await refreshTelemetry();
    };
    cpuRtBox.querySelector("#sw-core-park").onchange = async (e) => {
      cfg.cpuDisableCoreParking = e.target.checked;
      await api.applyCpuRealtime("coreParking", e.target.checked);
    };
    cpuRtBox.querySelector("#btn-cpu-min-apply").onclick = async () => {
      const val = Number(cpuRtBox.querySelector("#inp-cpu-min").value) || 5;
      cfg.cpuMinStatePct = val;
      await api.applyCpuRealtime("minState", val);
    };
    cpuRtBox.querySelector("#btn-combo-ultra-plan").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Ativando Plano Combo Ultra...";
      appendLog("Importando e ativando plano ComboStore Ultra Low Latency (.pow)...", "warn");
      const r = await api.importUltraPowerPlan();
      appendLog(r.ok ? "Plano ComboStore Ultra Low Latency ativado!" : (r.err || r.out), r.ok ? "ok" : "err");
      await refreshTelemetry();
      btn.disabled = false;
      btn.textContent = "Ativar plano de energia Combo Ultra";
    };

    cpuMoreBox.querySelector("#sw-cpu-boost").onchange = async (e) => {
      cfg.cpuAggressiveBoost = e.target.checked;
      await api.applyCpuRealtime("aggressiveBoost", e.target.checked);
    };
    cpuMoreBox.querySelector("#sw-cpu-cool").onchange = async (e) => {
      cfg.cpuActiveCooling = e.target.checked;
      await api.applyCpuRealtime("activeCooling", e.target.checked);
    };
    cpuMoreBox.querySelector("#sw-cpu-mmcss").onchange = async (e) => {
      cfg.cpuMmcssGames = e.target.checked;
      await api.applyCpuRealtime("mmcss", e.target.checked);
    };
    cpuMoreBox.querySelector("#sw-cpu-fastclk").onchange = async (e) => {
      cfg.cpuFastClockResponse = e.target.checked;
      await api.applyCpuRealtime("fastClock", e.target.checked);
    };
    cpuMoreBox.querySelector("#sw-cpu-timer05").onchange = async (e) => {
      cfg.timerResolution05ms = e.target.checked;
      await api.applyCpuRealtime("timerRes", e.target.checked);
    };

    wrap.appendChild(cpuRtBox);
    wrap.appendChild(cpuMoreBox);
    wrap.appendChild(renderTweakCards(tweaks.cpu || []));
    return wrap;
  }

  // ==================== CONFIGURAÇÕES ====================
  function renderSettingsTab() {
    const box = document.createElement("div");
    box.className = "panel-box";
    box.innerHTML = `
      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Iniciar com o Windows (elevado, sem UAC)</div>
          <div class="cm-setting-desc">ComboStore Optimizer roda como Administrador via Tarefa Agendada (RL HIGHEST) já minimizado na bandeja (System Tray), aplicando seu config.json automaticamente no boot.</div>
        </div>
        ${makeSwitch("sw-win-startup", cfg.startWithWindows)}
      </div>

      <div class="cm-setting-row">
        <div class="cm-setting-info">
          <div class="cm-setting-title">Manter rodando na bandeja do relógio (System Tray) ao fechar</div>
          <div class="cm-setting-desc">Ao clicar no X, minimiza para o ícone C2X perto do relógio mantendo limpeza de RAM, priorização automática, Modo Ultra e Timer 0.5ms ativos.</div>
        </div>
        ${makeSwitch("sw-min-tray", cfg.minimizeToTray !== false)}
      </div>

      <div style="margin-top:16px;">
        <div class="cm-sec-title">ARQUIVO DE CONFIGURAÇÃO</div>
        <input type="text" class="search-input" value="${configPath || "%APPDATA%\\ComboStore Optimizer\\config.json"}" readonly style="width:100%;margin-bottom:12px;opacity:0.85;" />
        <button id="btn-save-cfg" class="ghost-btn cm-full-btn">Salvar configurações</button>
      </div>
    `;

    box.querySelector("#sw-win-startup").onchange = async (e) => {
      const enabled = e.target.checked;
      appendLog(enabled ? "Criando tarefa elevada de inicialização com o Windows..." : "Removendo tarefa de inicialização com o Windows...", "warn");
      const r = await api.setStartup(enabled);
      cfg.startWithWindows = enabled;
      appendLog(r.ok ? (enabled ? "Inicialização elevada (sem UAC, inicia na bandeja) ativada!" : "Inicialização com o Windows desativada.") : `Erro: ${r.out}`, r.ok ? "ok" : "err");
    };

    box.querySelector("#sw-min-tray").onchange = async (e) => {
      await saveCfgPatch({ minimizeToTray: e.target.checked });
      appendLog(e.target.checked ? "Minimizar para a bandeja (System Tray) ativado." : "Fechar a janela encerrará o app.", "info");
    };

    box.querySelector("#btn-save-cfg").onclick = async () => {
      await saveCfgPatch(cfg, false);
      appendLog(`Configurações salvas em: ${configPath}`, "ok");
    };

    return box;
  }

  function formatBytes(bytes) {
    if (!bytes) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    let v = bytes;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v.toFixed(i >= 2 ? 2 : 0)} ${units[i]}`;
  }

  async function runDiskScan(target) {
    diskPath = target;
    appendLog(`Analisando espaço em disco (Combo Disk): ${diskPath}`, "info");
    diskItems = await api.scanDisk(diskPath);
    if (currentTab === "disk") renderTab();
  }

  function renderDiskTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "16px";

    wrap.appendChild(renderTweakCards(tweaks.disk || []));

    const treeBox = document.createElement("div");
    treeBox.className = "panel-box";
    treeBox.innerHTML = `
      <div class="panel-row" style="margin-bottom:12px;">
        <div>
          <h3 style="color:var(--text-strong);font-size:15px;">Analisador de Disco (Combo Disk)</h3>
          <p style="font-size:12px;color:var(--text-muted);">Caminho atual: <strong>${diskPath}</strong> (clique em uma pasta para abrir)</p>
        </div>
        <div style="display:flex;gap:8px;">
          <input id="disk-path-input" class="search-input" value="${diskPath}" style="width:200px;" />
          <button id="btn-disk-up" class="ghost-btn">Subir</button>
          <button id="btn-disk-scan" class="primary-btn">Analisar</button>
        </div>
      </div>
      <div id="disk-rows"></div>
    `;

    const rowsEl = treeBox.querySelector("#disk-rows");
    if (!diskItems.length) {
      rowsEl.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:8px 0;">Clique em "Analisar" para mapear as maiores pastas e arquivos.</div>`;
    } else {
      const maxBytes = Math.max(...diskItems.map(x => x.bytes), 1);
      for (const it of diskItems) {
        const row = document.createElement("div");
        row.className = "disk-row";
        const pct = Math.max(2, Math.round((it.bytes / maxBytes) * 100));
        row.innerHTML = `
          <div class="disk-name">${it.isDir ? "[Pasta] " : ""}${it.name}</div>
          <div class="disk-bar-bg"><div class="disk-bar-fill" style="width:${pct}%"></div></div>
          <div class="disk-size">${formatBytes(it.bytes)}</div>
        `;
        row.onclick = () => {
          if (it.isDir) runDiskScan(it.path);
          else api.openPath(it.path);
        };
        rowsEl.appendChild(row);
      }
    }

    treeBox.querySelector("#btn-disk-scan").onclick = () => {
      const val = treeBox.querySelector("#disk-path-input").value.trim() || "C:\\";
      runDiskScan(val);
    };
    treeBox.querySelector("#btn-disk-up").onclick = () => {
      const clean = diskPath.replace(/\\+$/, "");
      const idx = clean.lastIndexOf("\\");
      const parent = idx > 2 ? clean.slice(0, idx) : clean.slice(0, 2) + "\\";
      runDiskScan(parent);
    };
    wrap.appendChild(treeBox);
    return wrap;
  }

  async function loadApps() {
    appendLog("Carregando lista de aplicativos Win32 e UWP...", "info");
    appCache = await api.getAppList();
    appendLog(`Encontrados ${appCache.length} aplicativos/pacotes.`, "ok");
    if (currentTab === "apps") renderTab();
  }

  function renderAppsTab() {
    const box = document.createElement("div");
    box.className = "panel-box";
    box.innerHTML = `
      <div class="panel-row">
        <div>
          <h3 style="color:var(--text-strong);font-size:15px;">Desinstalador de Apps & Bloatware</h3>
          <p style="font-size:12px;color:var(--text-muted);">Remove pacotes UWP (Appx) e dispara desinstaladores Win32.</p>
        </div>
        <div style="display:flex;gap:8px;">
          <input id="app-search-input" class="search-input" placeholder="Filtrar aplicativo..." value="${appSearch}" />
          <button id="btn-reload-apps" class="primary-btn">Atualizar Lista</button>
        </div>
      </div>
      <div id="app-list-wrap" class="app-list"></div>
    `;

    const listWrap = box.querySelector("#app-list-wrap");
    const filtered = appCache.filter(a => !appSearch || a.name.toLowerCase().includes(appSearch.toLowerCase()));
    if (!appCache.length) {
      listWrap.innerHTML = `<div style="font-size:12px;color:var(--text-muted);padding:12px 0;">Clique em "Atualizar Lista" para listar os programas instalados.</div>`;
    } else {
      for (const app of filtered.slice(0, 120)) {
        const row = document.createElement("div");
        row.className = "app-row";
        row.innerHTML = `
          <div class="app-info">
            <div class="app-name">${app.name}</div>
            <div class="app-meta">${app.kind.toUpperCase()} • ${app.pub || "Sem editor"}</div>
          </div>
          <button class="danger-btn">Desinstalar</button>
        `;
        row.querySelector("button").onclick = async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = "Removendo...";
          appendLog(`Desinstalando [${app.kind}] ${app.name}...`, "warn");
          const r = await api.uninstallApp(app.kind, app.id);
          appendLog(r.ok ? `Removido: ${app.name}` : `Falha ao remover: ${r.err}`, r.ok ? "ok" : "err");
          await loadApps();
        };
        listWrap.appendChild(row);
      }
    }

    box.querySelector("#btn-reload-apps").onclick = loadApps;
    box.querySelector("#app-search-input").oninput = (e) => {
      appSearch = e.target.value;
      renderTab();
      const inp = document.getElementById("app-search-input");
      if (inp) { inp.focus(); inp.setSelectionRange(appSearch.length, appSearch.length); }
    };
    return box;
  }

  function renderAppearanceTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "16px";

    const activeTheme = localStorage.getItem("combo_opt_theme") || themes[0]?.id;
    const activeWp = localStorage.getItem("combo_opt_wp") || "night-city";

    const tBox = document.createElement("div");
    tBox.className = "panel-box";
    tBox.innerHTML = `<h3 style="color:var(--text-strong);font-size:15px;">Temas UIX (14 temas do Codex Desktop)</h3><div class="theme-grid"></div>`;
    const tGrid = tBox.querySelector(".theme-grid");
    for (const t of themes) {
      const card = document.createElement("div");
      card.className = `theme-card ${t.id === activeTheme ? "active" : ""}`;
      card.innerHTML = `
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-strong);">${t.name}</div>
          <div style="font-size:11px;color:var(--text-muted);">${t.tag}</div>
        </div>
        <div class="theme-swatch" style="background:linear-gradient(135deg, ${t.bgBase}, ${t.accent});"></div>
      `;
      card.onclick = () => applyTheme(t.id);
      tGrid.appendChild(card);
    }

    const wBox = document.createElement("div");
    wBox.className = "panel-box";
    wBox.innerHTML = `
      <div class="panel-row">
        <div>
          <h3 style="color:var(--text-strong);font-size:15px;">Papel de Parede Cyberpunk</h3>
          <p style="font-size:12px;color:var(--text-muted);">Escolha um fundo animado Cyberpunk ou carregue uma imagem local.</p>
        </div>
        <button id="btn-pick-wp" class="primary-btn">Escolher Imagem Local</button>
      </div>
      <div class="theme-grid" id="wp-grid"></div>
    `;
    const wGrid = wBox.querySelector("#wp-grid");
    for (const w of wallpapers) {
      const card = document.createElement("div");
      card.className = `theme-card ${w.id === activeWp ? "active" : ""}`;
      card.innerHTML = `
        <div>
          <div style="font-size:13px;font-weight:700;color:var(--text-strong);">${w.name}</div>
          <div style="font-size:11px;color:var(--text-muted);">${w.desc}</div>
        </div>
      `;
      card.onclick = () => applyWallpaper(w.id);
      wGrid.appendChild(card);
    }
    wBox.querySelector("#btn-pick-wp").onclick = async () => {
      const dataUrl = await api.pickWallpaper();
      if (dataUrl) {
        applyWallpaper("custom", dataUrl);
        appendLog("Papel de parede personalizado aplicado.", "ok");
      }
    };

    wrap.appendChild(tBox);
    wrap.appendChild(wBox);
    return wrap;
  }

  const essentialTweaks = window.WIN_ESSENTIAL_TWEAKS || [];
  const prefTweaks = window.WIN_PREF_TWEAKS || [];
  let selectedWinTweaks = new Set(essentialTweaks.filter(x => x.group.includes("standard")).map(x => x.id));

  function renderWinTweaksTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";

    const bar = document.createElement("div");
    bar.className = "panel-box";
    bar.innerHTML = `
      <div class="panel-row">
        <div>
          <h3 style="color:var(--text-strong);font-size:14px;">Seleção Rápida (100% Nativo — Sem Janela Externa)</h3>
          <p style="font-size:11.5px;color:var(--text-muted);">Escolha um perfil de seleção ou marque individualmente abaixo.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="wt-sel-std" class="ghost-btn">Standard (Recomendado)</button>
          <button id="wt-sel-min" class="ghost-btn">Minimal</button>
          <button id="wt-sel-adv" class="ghost-btn">Advanced (Tudo)</button>
          <button id="wt-sel-clr" class="ghost-btn">Limpar</button>
        </div>
      </div>
    `;
    bar.querySelector("#wt-sel-std").onclick = () => { selectedWinTweaks = new Set(essentialTweaks.filter(x => x.group.includes("standard")).map(x => x.id)); renderTab(); };
    bar.querySelector("#wt-sel-min").onclick = () => { selectedWinTweaks = new Set(essentialTweaks.filter(x => x.group.includes("minimal")).map(x => x.id)); renderTab(); };
    bar.querySelector("#wt-sel-adv").onclick = () => { selectedWinTweaks = new Set(essentialTweaks.map(x => x.id)); renderTab(); };
    bar.querySelector("#wt-sel-clr").onclick = () => { selectedWinTweaks = new Set(); renderTab(); };
    wrap.appendChild(bar);

    const cols = document.createElement("div");
    cols.style.display = "grid";
    cols.style.gridTemplateColumns = "repeat(2, minmax(0, 1fr))";
    cols.style.gap = "14px";

    const left = document.createElement("div");
    left.className = "panel-box";
    left.innerHTML = `<h3 style="color:var(--accent);font-size:14px;margin-bottom:10px;">Essential Tweaks (${selectedWinTweaks.size}/${essentialTweaks.length})</h3><div id="wt-ess-list" style="display:flex;flex-direction:column;gap:7px;"></div>`;
    const essList = left.querySelector("#wt-ess-list");
    for (const item of essentialTweaks) {
      const lbl = document.createElement("label");
      lbl.style.cssText = "display:flex;align-items:center;gap:9px;font-size:12.5px;color:var(--text-base);cursor:pointer;padding:4px 6px;border-radius:6px;";
      lbl.innerHTML = `<input type="checkbox" ${selectedWinTweaks.has(item.id) ? "checked" : ""} /> <span>${item.name}</span>`;
      lbl.querySelector("input").onchange = (e) => {
        if (e.target.checked) selectedWinTweaks.add(item.id);
        else selectedWinTweaks.delete(item.id);
        left.querySelector("h3").textContent = `Essential Tweaks (${selectedWinTweaks.size}/${essentialTweaks.length})`;
      };
      essList.appendChild(lbl);
    }

    const right = document.createElement("div");
    right.className = "panel-box";
    right.innerHTML = `<h3 style="color:var(--accent);font-size:14px;margin-bottom:10px;">Customize Preferences (Aplica ao Alternar)</h3><div id="wt-pref-list" style="display:flex;flex-direction:column;gap:7px;"></div>`;
    const prefList = right.querySelector("#wt-pref-list");
    for (const p of prefTweaks) {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12.5px;color:var(--text-base);padding:4px 6px;border-radius:6px;";
      row.innerHTML = `
        <span>${p.name}</span>
        <div style="display:flex;gap:5px;flex-shrink:0;">
          <button class="primary-btn js-on" style="padding:3px 9px;font-size:11px;">Ativar</button>
          <button class="ghost-btn js-off" style="padding:3px 9px;font-size:11px;">Desativar</button>
        </div>
      `;
      row.querySelector(".js-on").onclick = async () => {
        appendLog(`[Preferência] Ativando: ${p.name}`, "warn");
        const r = await api.runPowerShell(p.id, p.apply);
        appendLog(r.ok ? `Ativado: ${p.name}` : `Erro: ${r.err}`, r.ok ? "ok" : "err");
      };
      row.querySelector(".js-off").onclick = async () => {
        appendLog(`[Preferência] Desativando: ${p.name}`, "warn");
        const r = await api.runPowerShell(p.id, p.revert);
        appendLog(r.ok ? `Desativado: ${p.name}` : `Erro: ${r.err}`, r.ok ? "ok" : "err");
      };
      prefList.appendChild(row);
    }

    cols.appendChild(left);
    cols.appendChild(right);
    wrap.appendChild(cols);

    const foot = document.createElement("div");
    foot.style.cssText = "display:flex;gap:10px;";
    foot.innerHTML = `
      <button id="wt-run-sel" class="primary-btn">Aplicar Tweaks Selecionados</button>
      <button id="wt-undo-sel" class="ghost-btn">Reverter Tweaks Selecionados</button>
    `;
    foot.querySelector("#wt-run-sel").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Aplicando...";
      const items = essentialTweaks.filter(x => selectedWinTweaks.has(x.id));
      appendLog(`Aplicando ${items.length} Essential Tweaks selecionados...`, "warn");
      for (const it of items) await api.runPowerShell(it.id, it.apply);
      appendLog(`Concluído! ${items.length} tweaks aplicados.`, "ok");
      await refreshTelemetry();
      btn.disabled = false;
      btn.textContent = "Aplicar Tweaks Selecionados";
    };
    foot.querySelector("#wt-undo-sel").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Revertendo...";
      const items = essentialTweaks.filter(x => selectedWinTweaks.has(x.id));
      appendLog(`Revertendo ${items.length} Essential Tweaks selecionados...`, "warn");
      for (const it of items) await api.runPowerShell(it.id, it.revert);
      appendLog(`Concluído! ${items.length} tweaks revertidos.`, "ok");
      await refreshTelemetry();
      btn.disabled = false;
      btn.textContent = "Reverter Tweaks Selecionados";
    };
    wrap.appendChild(foot);
    return wrap;
  }

  // ==================== MONITORAMENTO DE HARDWARE AO VIVO ====================
  let hwData = null;
  let hwHistory = { cpu: [], gpu: [], gpuTemp: [], cpuTemp: [], ram: [] };
  let hwTimer = null;

  function pushHist(arr, val) {
    arr.push(Number.isFinite(val) ? val : 0);
    if (arr.length > 60) arr.shift();
  }

  function formatUptime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
  }

  function formatSpeed(kb) {
    const v = Number(kb) || 0;
    if (v >= 1024) return `${(v / 1024).toFixed(2)} MB/s`;
    return `${v.toFixed(0)} KB/s`;
  }

  function tempClass(t) {
    if (t == null) return "";
    if (t >= 78) return "hot";
    if (t >= 60) return "warm";
    return "";
  }

  function drawSparkline(canvasId, seriesList, maxY = 100, unit = "%") {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(90, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle horizontal grid
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = Math.round((h / 4) * g) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    for (const ser of seriesList) {
      const data = ser.data || [];
      if (data.length < 2) continue;
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = (i / Math.max(1, 59)) * w;
        const clamped = Math.max(0, Math.min(maxY, data[i]));
        const y = h - 8 - (clamped / maxY) * (h - 18);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ser.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Fill area under line
      ctx.lineTo(((data.length - 1) / 59) * w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = ser.fill;
      ctx.fill();
    }

    // Legend top-left
    ctx.font = "600 11px Segoe UI, sans-serif";
    let lx = 8;
    for (const ser of seriesList) {
      const last = ser.data && ser.data.length ? ser.data[ser.data.length - 1] : 0;
      ctx.fillStyle = ser.color;
      const txt = `${ser.label}: ${Math.round(last)}${unit}`;
      ctx.fillText(txt, lx, 15);
      lx += ctx.measureText(txt).width + 14;
    }
  }

  function updateMonitorViewInPlace() {
    if (!hwData) return;
    const circ = 2 * Math.PI * 48;
    const setRing = (id, pct) => {
      const el = document.getElementById(id);
      if (el) el.style.strokeDashoffset = `${circ * (1 - Math.min(100, Math.max(0, pct)) / 100)}`;
    };
    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

    const cpu = hwData.cpu || {};
    const gpu = hwData.gpu || {};
    const ram = hwData.ram || {};
    const vramPct = gpu.vramTotalMB > 0 ? Math.round((gpu.vramUsedMB / gpu.vramTotalMB) * 100) : 0;

    setRing("mon-ring-cpu", cpu.totalPct || 0);
    setText("mon-val-cpu", `${cpu.totalPct ?? 0}%`);
    setText("mon-sub-cpu", `${cpu.clockMhz || "--"} MHz`);
    const elCpuTemp = document.getElementById("mon-temp-cpu");
    if (elCpuTemp) {
      elCpuTemp.textContent = cpu.tempC != null ? `${cpu.tempC} °C` : "N/D";
      elCpuTemp.className = `mon-temp-pill ${tempClass(cpu.tempC)}`;
    }

    setRing("mon-ring-gpu", gpu.loadPct || 0);
    setText("mon-val-gpu", `${gpu.loadPct ?? 0}%`);
    setText("mon-sub-gpu", `${gpu.clockMhz || "--"} MHz`);
    const elGpuTemp = document.getElementById("mon-temp-gpu");
    if (elGpuTemp) {
      elGpuTemp.textContent = gpu.tempC != null ? `${gpu.tempC} °C • Fan ${gpu.fanPct ?? "--"}%` : "N/D";
      elGpuTemp.className = `mon-temp-pill ${tempClass(gpu.tempC)}`;
    }

    setRing("mon-ring-ram", ram.usedPct || 0);
    setText("mon-val-ram", `${ram.usedPct ?? 0}%`);
    setText("mon-sub-ram", `${ram.usedGB ?? "--"} / ${ram.totalGB ?? "--"} GB`);
    setText("mon-ram-free-pill", `${ram.freeGB ?? "--"} GB livres`);

    setRing("mon-ring-vram", vramPct);
    setText("mon-val-vram", `${vramPct}%`);
    setText("mon-sub-vram", `${gpu.vramUsedMB ?? 0} / ${gpu.vramTotalMB ?? 0} MB`);
    setText("mon-vram-clk-pill", `Mem ${gpu.memClockMhz || "--"} MHz`);

    // Per-core bars
    const coresEl = document.getElementById("mon-cores-wrap");
    if (coresEl && Array.isArray(cpu.perCore)) {
      coresEl.innerHTML = cpu.perCore.map((p, idx) => `
        <div class="mon-core-item">
          <div class="mon-core-top"><span style="color:var(--text-muted);">Core ${idx}</span><strong style="color:var(--text-strong);">${p}%</strong></div>
          <div class="mon-bar-bg"><div class="mon-bar-fill" style="width:${p}%;background:${p >= 85 ? "#ef4444" : p >= 60 ? "#f59e0b" : "var(--accent)"}"></div></div>
        </div>
      `).join("");
    }

    // Disks
    const disksEl = document.getElementById("mon-disks-wrap");
    if (disksEl && Array.isArray(hwData.disks)) {
      disksEl.innerHTML = hwData.disks.map(d => `
        <div style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
            <strong style="color:var(--text-strong);">Disco ${d.name}</strong>
            <span style="color:var(--text-muted);">${d.usedGB} GB usados / ${d.totalGB} GB (${d.freeGB} GB livres)</span>
          </div>
          <div class="mon-bar-bg"><div class="mon-bar-fill" style="width:${d.usedPct}%;background:${d.usedPct >= 90 ? "#ef4444" : d.usedPct >= 75 ? "#f59e0b" : "var(--accent)"}"></div></div>
        </div>
      `).join("");
    }

    // Network & Status
    setText("mon-net-down", formatSpeed(hwData.net?.downKB));
    setText("mon-net-up", formatSpeed(hwData.net?.upKB));
    setText("mon-uptime", formatUptime(hwData.uptimeSec));
    setText("mon-procs", `${hwData.procCount ?? "--"} (${hwData.demotedCount ?? 0} rebaixados)`);
    setText("mon-timer", hwData.timerResActive ? "0.5ms ATIVO" : "Padrão");
    setText("mon-ultra", hwData.ultraActive ? "ARMADO" : "Desarmado");

    // Draw live sparklines
    const accent = (window.__ACTIVE_THEME && window.__ACTIVE_THEME.accent) || "#38bdf8";
    drawSparkline("mon-chart-load", [
      { label: "CPU", data: hwHistory.cpu, color: accent, fill: `${accent}24` },
      { label: "GPU", data: hwHistory.gpu, color: "#a855f7", fill: "rgba(168,85,247,0.16)" }
    ], 100, "%");
    drawSparkline("mon-chart-temp", [
      { label: "GPU", data: hwHistory.gpuTemp, color: "#f59e0b", fill: "rgba(245,158,11,0.18)" },
      { label: "CPU", data: hwHistory.cpuTemp, color: "#ef4444", fill: "rgba(239,68,68,0.14)" }
    ], 100, "°C");
    drawSparkline("mon-chart-ram", [
      { label: "RAM", data: hwHistory.ram, color: "#22c55e", fill: "rgba(34,197,94,0.18)" }
    ], 100, "%");
  }

  async function pollHardwareMonitor() {
    try {
      const data = await api.getHardwareMonitor();
      if (!data) return;
      hwData = data;
      pushHist(hwHistory.cpu, data.cpu?.totalPct || 0);
      pushHist(hwHistory.gpu, data.gpu?.loadPct || 0);
      pushHist(hwHistory.gpuTemp, data.gpu?.tempC || 0);
      pushHist(hwHistory.cpuTemp, data.cpu?.tempC || 0);
      pushHist(hwHistory.ram, data.ram?.usedPct || 0);
      if (currentTab === "monitor") updateMonitorViewInPlace();
    } catch {}
  }

  function renderMonitorTab() {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "14px";

    const circ = 2 * Math.PI * 48;
    const cpu = hwData?.cpu || {};
    const gpu = hwData?.gpu || {};
    const ram = hwData?.ram || {};

    // 4 Circular SVG Gauges
    const gauges = document.createElement("div");
    gauges.className = "mon-gauges-grid";
    gauges.innerHTML = `
      <div class="panel-box mon-gauge-card">
        <div class="cm-sec-title" style="margin-bottom:2px;">CPU</div>
        <div style="font-size:11px;color:var(--text-muted);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${cpu.model || sysInfo?.cpu || "Processador"}</div>
        <div class="mon-ring-wrap">
          <svg class="mon-ring-svg" viewBox="0 0 118 118">
            <circle class="mon-ring-bg" cx="59" cy="59" r="48"></circle>
            <circle id="mon-ring-cpu" class="mon-ring-fg" cx="59" cy="59" r="48" stroke-dasharray="${circ}" stroke-dashoffset="${circ}"></circle>
          </svg>
          <div class="mon-ring-center">
            <div id="mon-val-cpu" class="mon-ring-val">--%</div>
            <div id="mon-sub-cpu" class="mon-ring-sub">-- MHz</div>
          </div>
        </div>
        <span id="mon-temp-cpu" class="mon-temp-pill">-- °C</span>
      </div>

      <div class="panel-box mon-gauge-card">
        <div class="cm-sec-title" style="margin-bottom:2px;">GPU</div>
        <div style="font-size:11px;color:var(--text-muted);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${gpu.name || sysInfo?.gpu || "Placa de Vídeo"}</div>
        <div class="mon-ring-wrap">
          <svg class="mon-ring-svg" viewBox="0 0 118 118">
            <circle class="mon-ring-bg" cx="59" cy="59" r="48"></circle>
            <circle id="mon-ring-gpu" class="mon-ring-fg" cx="59" cy="59" r="48" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" style="stroke:#a855f7;"></circle>
          </svg>
          <div class="mon-ring-center">
            <div id="mon-val-gpu" class="mon-ring-val">--%</div>
            <div id="mon-sub-gpu" class="mon-ring-sub">-- MHz</div>
          </div>
        </div>
        <span id="mon-temp-gpu" class="mon-temp-pill">-- °C</span>
      </div>

      <div class="panel-box mon-gauge-card">
        <div class="cm-sec-title" style="margin-bottom:2px;">MEMÓRIA RAM</div>
        <div style="font-size:11px;color:var(--text-muted);">Uso de Memória Física</div>
        <div class="mon-ring-wrap">
          <svg class="mon-ring-svg" viewBox="0 0 118 118">
            <circle class="mon-ring-bg" cx="59" cy="59" r="48"></circle>
            <circle id="mon-ring-ram" class="mon-ring-fg" cx="59" cy="59" r="48" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" style="stroke:#22c55e;"></circle>
          </svg>
          <div class="mon-ring-center">
            <div id="mon-val-ram" class="mon-ring-val">--%</div>
            <div id="mon-sub-ram" class="mon-ring-sub">-- / -- GB</div>
          </div>
        </div>
        <span id="mon-ram-free-pill" class="mon-temp-pill">-- GB livres</span>
      </div>

      <div class="panel-box mon-gauge-card">
        <div class="cm-sec-title" style="margin-bottom:2px;">VRAM GPU</div>
        <div style="font-size:11px;color:var(--text-muted);">Memória Dedicada de Vídeo</div>
        <div class="mon-ring-wrap">
          <svg class="mon-ring-svg" viewBox="0 0 118 118">
            <circle class="mon-ring-bg" cx="59" cy="59" r="48"></circle>
            <circle id="mon-ring-vram" class="mon-ring-fg" cx="59" cy="59" r="48" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" style="stroke:#f59e0b;"></circle>
          </svg>
          <div class="mon-ring-center">
            <div id="mon-val-vram" class="mon-ring-val">--%</div>
            <div id="mon-sub-vram" class="mon-ring-sub">-- / -- MB</div>
          </div>
        </div>
        <span id="mon-vram-clk-pill" class="mon-temp-pill">Mem -- MHz</span>
      </div>
    `;
    wrap.appendChild(gauges);

    // 3 Live Rolling Sparkline Charts
    const charts = document.createElement("div");
    charts.className = "mon-charts-grid";
    charts.innerHTML = `
      <div class="panel-box">
        <div class="cm-sec-title">USO AO VIVO (CPU vs GPU)</div>
        <canvas id="mon-chart-load" class="mon-canvas"></canvas>
      </div>
      <div class="panel-box">
        <div class="cm-sec-title">TEMPERATURAS (°C)</div>
        <canvas id="mon-chart-temp" class="mon-canvas"></canvas>
      </div>
      <div class="panel-box">
        <div class="cm-sec-title">HISTÓRICO DE RAM (%)</div>
        <canvas id="mon-chart-ram" class="mon-canvas"></canvas>
      </div>
    `;
    wrap.appendChild(charts);

    // Per-Core CPU Live Bars
    const coresBox = document.createElement("div");
    coresBox.className = "panel-box";
    coresBox.innerHTML = `
      <div class="cm-sec-title">USO POR NÚCLEO / THREAD DA CPU</div>
      <div id="mon-cores-wrap" class="mon-cores-grid"></div>
    `;
    wrap.appendChild(coresBox);

    // Bottom 2-column: Disks + Network/System Status
    const bottom = document.createElement("div");
    bottom.className = "mon-bottom-grid";
    bottom.innerHTML = `
      <div class="panel-box">
        <div class="cm-sec-title">UNIDADES DE DISCO</div>
        <div id="mon-disks-wrap"><div style="font-size:12px;color:var(--text-muted);">Lendo unidades...</div></div>
      </div>
      <div class="panel-box">
        <div class="cm-sec-title">REDE, SISTEMA & MOTOR COMBOMEM</div>
        <div class="cm-setting-row"><span style="font-size:12.5px;color:var(--text-muted);">Download (Rede)</span><strong id="mon-net-down" style="color:var(--accent);">--</strong></div>
        <div class="cm-setting-row"><span style="font-size:12.5px;color:var(--text-muted);">Upload (Rede)</span><strong id="mon-net-up" style="color:var(--text-strong);">--</strong></div>
        <div class="cm-setting-row"><span style="font-size:12.5px;color:var(--text-muted);">Tempo Ligado (Uptime)</span><strong id="mon-uptime" style="color:var(--text-strong);">--</strong></div>
        <div class="cm-setting-row"><span style="font-size:12.5px;color:var(--text-muted);">Processos Ativos</span><strong id="mon-procs" style="color:var(--text-strong);">--</strong></div>
        <div class="cm-setting-row"><span style="font-size:12.5px;color:var(--text-muted);">Timer Resolution</span><strong id="mon-timer" style="color:#4ade80;">--</strong></div>
        <div class="cm-setting-row"><span style="font-size:12.5px;color:var(--text-muted);">Modo Ultra</span><strong id="mon-ultra" style="color:#f59e0b;">--</strong></div>
      </div>
    `;
    wrap.appendChild(bottom);

    setTimeout(() => {
      updateMonitorViewInPlace();
      pollHardwareMonitor();
    }, 50);

    return wrap;
  }

  let aiPlan = null;
  let aiSource = null;
  let aiBusy = false;
  let aiResults = new Map();
  let aiGoal = "Jogos com estabilidade e baixa latência, preservando o uso normal do PC.";
  let aiMessage = "A análise envia à Xingchi os modelos de CPU/GPU, memória, Windows, discos, bateria e plano de energia. Não inclui hostname, números de série ou arquivos pessoais.";
  const aiSelected = new Set();
  function renderAiTab() {
    const wrapper = document.createElement("div"); wrapper.className = "ai-optimizer";
    const settings = document.createElement("section"); settings.className = "panel-box";
    settings.innerHTML = `<h3>Conexão Combo 2X com o GPT 6.1 Sol</h3><div class="ai-actions">
      <select class="search-input" id="ai-source" aria-label="Conexão do GPT Sol" disabled></select>
      <span id="ai-key-status" role="status">Verificando conexões…</span>
    </div>
    <div id="ai-personal" hidden><div class="ai-actions">
      <input id="ai-key" class="search-input" type="password" autocomplete="off" placeholder="Chave pessoal"/>
      <button id="ai-save-key" class="ghost-btn">Salvar chave</button>
    </div></div><label for="ai-goal">Objetivo para este PC</label><textarea id="ai-goal" rows="3" maxlength="2000"></textarea><div class="ai-actions"><button id="ai-analyze" class="primary-btn">Analisar meu PC</button><button id="ai-cancel" class="ghost-btn">Parar análise</button></div><p id="ai-message" role="status"></p>`;
    wrapper.append(settings);
    settings.querySelector("#ai-goal").value = aiGoal;
    settings.querySelector("#ai-goal").oninput = event => { aiGoal = event.target.value; };
    settings.querySelector("#ai-message").textContent = aiMessage;
    const source = settings.querySelector("#ai-source");
    const keyStatus = settings.querySelector("#ai-key-status");
    const analyze = settings.querySelector("#ai-analyze");
    analyze.disabled = true;
    settings.querySelector("#ai-cancel").disabled = !aiBusy;
    api.aiStatus().then(state => {
      const labels = { free: "GPT Sol 6.1 Free", owner: "Pro privado", personal: "Chave pessoal", environment: "Chave do ambiente" };
      const options = [...new Set([...state.sources, "personal"])];
      for (const id of options) source.add(new Option(labels[id], id));
      source.value = options.includes(aiSource) ? aiSource : state.configured ? state.source : "personal";
      source.disabled = aiBusy;
      source.onchange = () => {
        aiSource = source.value;
        const available = state.sources.includes(aiSource);
        settings.querySelector("#ai-personal").hidden = aiSource !== "personal";
        settings.querySelector("#ai-save-key").disabled = aiBusy;
        keyStatus.textContent = {
          free: "Cota da comunidade",
          owner: "Valida o PC, o perfil do Windows e o IP ao analisar",
          personal: available ? "Chave salva neste Windows" : "Salve sua chave para analisar",
          environment: "Configurada no ambiente"
        }[aiSource];
        analyze.disabled = aiBusy || !available;
      };
      source.onchange();
    }).catch(error => { keyStatus.textContent = error.message; });
    settings.querySelector("#ai-save-key").onclick = async event => {
      event.currentTarget.disabled = true;
      try {
        const result = await api.aiSaveKey(settings.querySelector("#ai-key").value);
        aiMessage = result.ok ? "Chave criptografada e salva neste perfil." : result.error;
        settings.querySelector("#ai-key").value = "";
      } catch (error) { aiMessage = error.message; }
      renderTab();
    };
    settings.querySelector("#ai-cancel").onclick = () => api.aiCancel();
    settings.querySelector("#ai-analyze").onclick = async () => {
      aiBusy = true; aiPlan = null; aiResults.clear(); aiSelected.clear(); aiMessage = "Coletando hardware e consultando o modelo. Limite de 90 segundos."; renderTab();
      try {
        const result = await api.aiAnalyze(aiGoal, aiSource);
        if (!result.ok) throw new Error(result.error);
        aiPlan = result.data; aiMessage = aiPlan.actions.length ? "Marque os ajustes que deseja aplicar." : "Nenhum ajuste indicado. Revise o objetivo para fazer outra análise.";
      } catch (error) { aiMessage = error.message; }
      finally { aiBusy = false; if (currentTab === "ai") { renderTab(); tabContent.scrollTop = 0; } }
    };
    if (aiPlan) {
      settings.querySelector("#ai-message").hidden = true;
      const setup = document.createElement("details");
      setup.className = "ai-setup";
      const toggle = document.createElement("summary");
      toggle.textContent = "Objetivo e conexão · Nova análise";
      setup.append(toggle, settings);
      wrapper.append(setup);

      const planBox = document.createElement("section");
      planBox.className = "panel-box ai-plan";
      const header = document.createElement("div");
      header.className = "ai-plan-heading";
      const title = document.createElement("h3");
      title.textContent = "Recomendações para este PC";
      const reset = document.createElement("button");
      reset.className = "ghost-btn";
      reset.textContent = "Nova análise";
      reset.disabled = aiBusy;
      reset.onclick = () => { setup.open = true; settings.querySelector("#ai-goal").focus(); };
      header.append(title, reset);
      const summary = document.createElement("p");
      summary.textContent = aiPlan.summary;
      planBox.append(header, summary);
      wrapper.prepend(planBox);
      for (const warning of aiPlan.warnings || []) {
        const line = document.createElement("p");
        line.className = "ai-plan-warning"; line.textContent = warning;
        planBox.append(line);
      }
      const status = document.createElement("p");
      status.className = "ai-selection-status";
      status.setAttribute("role","status");
      status.textContent = aiMessage;
      if (!aiPlan.actions.length) {
        planBox.append(status);
        setup.open = true;
        return wrapper;
      }

      const bar = document.createElement("div");
      bar.className = "ai-plan-bar";
      bar.innerHTML = '<div class="ai-actions"><label><input type="checkbox" id="ai-select-all"> Selecionar todas</label><span id="ai-count"></span><button class="primary-btn" id="ai-apply">Aplicar selecionadas</button><button class="ghost-btn" id="ai-revert">Reverter selecionadas</button></div>';
      bar.append(status);
      planBox.append(bar);
      const all = bar.querySelector("#ai-select-all");
      const apply = bar.querySelector("#ai-apply");
      const revert = bar.querySelector("#ai-revert");
      const checks = new Map();
      const updateSelection = () => {
        const total = aiPlan.actions.length;
        const count = aiSelected.size;
        bar.querySelector("#ai-count").textContent = count + " de " + total;
        all.checked = count === total;
        all.indeterminate = count > 0 && count < total;
        all.disabled = aiBusy;
        apply.disabled = revert.disabled = aiBusy || !count;
        for (const [id, input] of checks) {
          input.checked = aiSelected.has(id);
          input.disabled = aiBusy;
        }
      };
      const selectionChanged = () => {
        aiMessage = aiSelected.size ? "Apenas os ajustes marcados serão alterados." : "Marque os ajustes que deseja aplicar.";
        status.textContent = aiMessage;
        updateSelection();
      };
      all.onchange = () => {
        aiSelected.clear();
        if (all.checked) for (const action of aiPlan.actions) aiSelected.add(action.id);
        selectionChanged();
      };
      for (const action of aiPlan.actions) {
        const row = document.createElement("label");
        row.className = "ai-plan-action";
        const input = document.createElement("input");
        input.type = "checkbox";
        checks.set(action.id, input);
        input.onchange = () => {
          if (input.checked) aiSelected.add(action.id);
          else aiSelected.delete(action.id);
          selectionChanged();
        };
        const text = document.createElement("span");
        const name = document.createElement("strong"); name.textContent = action.title;
        const reason = document.createElement("p"); reason.textContent = action.reason;
        text.append(name, reason);
        const result = aiResults.get(action.id);
        if (result) {
          const line = document.createElement("small");
          line.className = result.ok ? "ai-ok" : "ai-failure";
          line.textContent = result.ok ? (result.mode === "apply" ? "Aplicado" : "Revertido") :
            "Falhou (" + result.code + ") · " + (result.error || "Confira o console.");
          text.append(line);
        }
        row.append(input, text);
        planBox.append(row);
      }
      const note = document.createElement("p");
      note.className = "ai-note";
      note.textContent = "Antes de aplicar, crie um ponto de restauração. Reverter usa os valores padrão do catálogo e pode diferir da configuração anterior.";
      planBox.append(note);
      updateSelection();
      async function executeSelection(mode) {
        if (aiBusy || !aiSelected.size) return;
        const ids = aiPlan.actions.filter(a => aiSelected.has(a.id)).map(a => a.id);
        aiBusy = true;
        updateSelection();
        aiMessage = mode === "apply" ? "Aplicando ajustes…" : "Revertendo ajustes…";
        for (const id of ids) aiResults.delete(id);
        renderTab();
        try {
          const result = await api.aiApply(ids, mode);
          if (!result.ok) throw new Error(result.error);
          const results = result.data.results;
          for (const item of results) aiResults.set(item.id, item);
          const completed = results.filter(item => item.ok).length;
          const skipped = ids.length - results.length;
          aiMessage = completed + " de " + ids.length + (mode === "apply" ? " aplicados." : " revertidos.");
          if (!result.data.ok) aiMessage += " Falha em " + (results.find(item => !item.ok)?.title || "um ajuste") + ".";
          if (skipped) aiMessage += " Sem executar: " + skipped + ".";
          appendLog(aiMessage, result.data.ok ? "ok" : "err");
        } catch (error) { aiMessage = error.message; }
        finally { aiBusy = false; if (currentTab === "ai") renderTab(); }
      }
      apply.onclick = () => executeSelection("apply");
      revert.onclick = () => executeSelection("revert");
    }
    return wrapper;
  }

  function renderTab() {
    const meta = TAB_META[currentTab] || TAB_META.quick;
    pageTitle.textContent = meta.title;
    pageSub.textContent = meta.sub;
    btnApplyAllTab.style.display = meta.hasBulk ? "inline-flex" : "none";

    if (hwTimer) { clearInterval(hwTimer); hwTimer = null; }

    tabContent.innerHTML = "";
    if (currentTab === "ai") tabContent.appendChild(renderAiTab());
    else if (currentTab === "quick") tabContent.appendChild(renderQuickTab());
    else if (currentTab === "monitor") {
      tabContent.appendChild(renderMonitorTab());
      hwTimer = setInterval(pollHardwareMonitor, 2000);
    }
    else if (currentTab === "ram") tabContent.appendChild(renderRamTab());
    else if (currentTab === "autoprio") tabContent.appendChild(renderAutoPrioTab());
    else if (currentTab === "gameprio") tabContent.appendChild(renderGamePrioTab());
    else if (currentTab === "ultra") tabContent.appendChild(renderUltraTab());
    else if (currentTab === "cpu") tabContent.appendChild(renderCpuTab());
    else if (currentTab === "settings") tabContent.appendChild(renderSettingsTab());
    else if (currentTab === "wintweaks") tabContent.appendChild(renderWinTweaksTab());
    else if (currentTab === "disk") tabContent.appendChild(renderDiskTab());
    else if (currentTab === "apps") tabContent.appendChild(renderAppsTab());
    else if (currentTab === "appearance") tabContent.appendChild(renderAppearanceTab());
    else tabContent.appendChild(renderTweakCards(tweaks[currentTab] || []));
  }

  // ==================== NAV SWITCHING ====================
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentTab = btn.dataset.tab;
      tabContent.scrollTop = 0;
      renderTab();
      if (currentTab === "apps" && !appCache.length) loadApps();
      if (currentTab === "ram" && !ramProcs.length) loadRamProcesses();
      if ((currentTab === "gameprio" || currentTab === "ultra") && !allProcs.length) loadAllProcesses();
    };
  });

  // ==================== PARTICLES / MATRIX CANVAS ====================
  function startParticles() {
    const canvas = document.getElementById("particles-canvas");
    const ctx = canvas.getContext("2d");
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);
    window.addEventListener("resize", () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    });

    const dots = Array.from({ length: 46 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vy: 0.25 + Math.random() * 0.55,
      vx: (Math.random() - 0.5) * 0.25,
      r: 1 + Math.random() * 1.6,
      a: 0.2 + Math.random() * 0.5
    }));

    function frame() {
      ctx.clearRect(0, 0, w, h);
      const accent = (window.__ACTIVE_THEME && window.__ACTIVE_THEME.accent) || "#38bdf8";
      ctx.fillStyle = accent;
      for (const d of dots) {
        d.x += d.vx;
        d.y -= d.vy;
        if (d.y < -6) { d.y = h + 6; d.x = Math.random() * w; }
        if (d.x < -6) d.x = w + 6;
        if (d.x > w + 6) d.x = -6;
        ctx.globalAlpha = d.a;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // ==================== BOOT ====================
  (async () => {
    const savedTheme = localStorage.getItem("combo_opt_theme") || "cyber-neon";
    const savedWp = localStorage.getItem("combo_opt_wp") || "night-city";
    applyTheme(savedTheme);
    applyWallpaper(savedWp);
    startParticles();
    try {
      const loaded = await api.getConfig();
      if (loaded && loaded.config) cfg = { ...cfg, ...loaded.config };
      if (loaded && loaded.configPath) configPath = loaded.configPath;
    } catch {}
    updateSidebarRtBadge();
    renderTab();
    refreshTelemetry();
    setInterval(refreshTelemetry, 3500);
    appendLog("ComboStore Optimizer v2.0.3 iniciado. Motor ComboMem Tempo Real + Modo Ultra + CPU prontos.", "ok");
  })();
})();
