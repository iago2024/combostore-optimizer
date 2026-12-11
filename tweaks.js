window.OPTIMIZER_TWEAKS = {
  // ==================== 1. INÍCIO / PRESET ====================
  quick: [
    {
      id: "restore-point",
      title: "Criar Ponto de Restauração",
      badge: "Seguro",
      desc: "Cria um ponto de restauração do Windows antes de aplicar qualquer preset (1 Create A Restore Point).",
      apply: `
Enable-ComputerRestore -Drive "$env:SystemDrive\\" -ErrorAction SilentlyContinue
Checkpoint-Computer -Description "ComboStore Optimizer Backup" -RestorePointType "MODIFY_SETTINGS" -ErrorAction Stop
Write-Output "Ponto de restauracao criado com sucesso."
`,
    },
    {
      id: "preset-competitivo-fps",
      title: "Preset 1: Competitivo FPS & Baixa Latência",
      badge: "Preset 1-Clique",
      desc: "Aplica o pacote completo para FPS estável e input lag mínimo: Plano Low Latency, Win32Priority=26, Timer 0.5ms, HAGS + Game Mode, MPO Off, GameBar/FSO Off, TCPNoDelay e Mouse 1:1.",
      apply: `
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "SystemResponsiveness" /t REG_DWORD /d 10 /f | Out-Null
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
$ramKB = [int]([math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1KB))
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control" /v "SvcHostSplitThresholdInKB" /t REG_DWORD /d $ramKB /f | Out-Null
Get-ChildItem "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces" -ErrorAction SilentlyContinue | ForEach-Object {
  Set-ItemProperty -Path $_.PSPath -Name "TcpAckFrequency" -Value 1 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $_.PSPath -Name "TCPNoDelay" -Value 1 -Type DWord -ErrorAction SilentlyContinue
}
$dup = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61) 2>&1 | Out-String
if ($dup -match '([0-9a-fA-F-]{36})') {
  $guid = $Matches[1]
  powercfg -changename $guid "ComboStore Low Latency" "Preset Competitivo FPS" | Out-Null
  powercfg -setactive $guid | Out-Null
}
Write-Output "Preset 1 (Competitivo FPS & Baixa Latencia) aplicado com sucesso."
`,
    },
    {
      id: "preset-emulador-ff",
      title: "Preset 2: Full Emulador & Free Fire",
      badge: "Preset 1-Clique",
      desc: "Aplica ExclusiveDelay=1 (BlueStacks/MSI), prioridade High nos emuladores (HD-Player, BstkSVC, LDPlayer, GameLoop), F11 Fix, exclusões Defender, USB sem suspensão e Win32Priority=26.",
      apply: `
$roots = @("C:\\ProgramData\\BlueStacks_nxt\\Engine\\UserData\\InputMapper\\UserFiles", "C:\\ProgramData\\BlueStacks_msi5\\Engine\\UserData\\InputMapper\\UserFiles")
foreach ($root in $roots) {
  if (Test-Path $root) {
    Get-ChildItem -Path $root -Filter "*.cfg" -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
      $c = Get-Content $_.FullName -Raw
      if ($c -match 'ExclusiveDelay') {
        $c2 = $c -replace '"ExclusiveDelay"\s*:\s*\d+', '"ExclusiveDelay" : 1'
        Set-Content -Path $_.FullName -Value $c2 -NoNewline -Encoding UTF8
        Write-Output "ExclusiveDelay=1 aplicado: $($_.Name)"
      }
    }
  }
}
@("HD-Player.exe","BstkSVC.exe","BlueStacksServices.exe","dnplayer.exe","AndroidEmulatorEn.exe") | ForEach-Object {
  reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\$_\\PerfOptions" /v "CpuPriorityClass" /t REG_DWORD /d 3 /f | Out-Null
  Add-MpPreference -ExclusionProcess $_ -ErrorAction SilentlyContinue
}
@("C:\\Program Files\\BlueStacks_nxt\\HD-Player.exe","C:\\Program Files\\BlueStacks_msi5\\HD-Player.exe") | ForEach-Object {
  if (Test-Path $_) {
    reg add "HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Layers" /v "$_" /t REG_SZ /d "~ DISABLEDXMAXIMIZEDWINDOWEDMODE HIGHDPIAWARE" /f | Out-Null
  }
}
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "Win32PrioritySeparation" /t REG_DWORD /d 38 /f | Out-Null
powercfg -setacvalueindex scheme_current 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0 | Out-Null
powercfg -setactive scheme_current | Out-Null
Write-Output "Preset 2 (Full Emulador & Free Fire) aplicado com sucesso."
`,
    },
    {
      id: "preset-amd-full",
      title: "Preset 3: AMD Full Pro (Ryzen + Radeon)",
      badge: "Preset AMD",
      desc: "Otimização completa para kit AMD: Unpark 100% + Boost Agressivo no Ryzen, Radeon ULPS Off + SclkDeepSleep Off + StutterMode Off + ShaderCache Always On + MPO Off + MSI Mode na GPU.",
      apply: `
powercfg -setacvalueindex scheme_current sub_processor CPMINCORES 100 | Out-Null
powercfg -setacvalueindex scheme_current sub_processor CPMAXCORES 100 | Out-Null
powercfg -setacvalueindex scheme_current sub_processor PERFBOOSTMODE 2 | Out-Null
powercfg -setacvalueindex scheme_current sub_processor PROCTHROTTLEMIN 100 | Out-Null
powercfg -setactive scheme_current | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v "GlobalTimerResolutionRequests" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v "OverlayTestMode" /t REG_DWORD /d 5 /f | Out-Null
$base = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}"
Get-ChildItem $base -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\\d{4}$' } | ForEach-Object {
  $p = $_.PSPath
  $desc = (Get-ItemProperty -Path $p -Name "DriverDesc" -ErrorAction SilentlyContinue).DriverDesc
  if ($desc -match "AMD|Radeon|ATI") {
    Set-ItemProperty -Path $p -Name "EnableUlps" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PP_SclkDeepSleepDisable" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PP_ThermalAutoThrottlingEnable" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "StutterMode" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "KMD_EnableInternalLargePage" -Value 2 -Type DWord -ErrorAction SilentlyContinue
    $umd = Join-Path $p "UMD"
    if (Test-Path $umd) {
      Set-ItemProperty -Path $umd -Name "ShaderCache" -Value ([byte[]](0x32,0x00)) -Type Binary -ErrorAction SilentlyContinue
      Set-ItemProperty -Path $umd -Name "FlipQueueSize" -Value ([byte[]](0x31,0x00)) -Type Binary -ErrorAction SilentlyContinue
    }
    Write-Output "Radeon otimizada: $desc"
  }
}
Get-PnpDevice -Class Display -Status OK -ErrorAction SilentlyContinue | ForEach-Object {
  $msi = "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$($_.InstanceId)\\Device Parameters\\Interrupt Management\\MessageSignaledInterruptProperties"
  if (Test-Path $msi) { Set-ItemProperty -Path $msi -Name "MSISupported" -Value 1 -Type DWord -ErrorAction SilentlyContinue }
}
sc.exe config "AMD Crash Defender Service" start= disabled 2>$null | Out-Null
Write-Output "Preset 3 (AMD Full Pro - Ryzen + Radeon) concluido."
`,
    },
    {
      id: "preset-nvidia-full",
      title: "Preset 4: NVIDIA Full Pro (GeForce + Baixa Latência)",
      badge: "Preset NVIDIA",
      desc: "Otimização completa para placas NVIDIA: NvTelemetry Off, DisableDynamicPstate=1, RMHdcpKeyglobZero=1, PowerMizer P0, MSI Mode na GPU, MPO Off, HAGS + Game Mode e limpeza de NV_Cache.",
      apply: `
sc.exe stop NvTelemetryContainer 2>$null | Out-Null
sc.exe config NvTelemetryContainer start= disabled 2>$null | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v "HwSchMode" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v "OverlayTestMode" /t REG_DWORD /d 5 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_Enabled" /t REG_DWORD /d 0 /f | Out-Null
$base = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}"
Get-ChildItem $base -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\\d{4}$' } | ForEach-Object {
  $p = $_.PSPath
  $desc = (Get-ItemProperty -Path $p -Name "DriverDesc" -ErrorAction SilentlyContinue).DriverDesc
  if ($desc -match "NVIDIA") {
    Set-ItemProperty -Path $p -Name "DisableDynamicPstate" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "RMHdcpKeyglobZero" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PowerMizerEnable" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PerfLevelSrc" -Value 0x2222 -Type DWord -ErrorAction SilentlyContinue
    Write-Output "NVIDIA otimizada: $desc"
  }
}
Get-PnpDevice -Class Display -Status OK -ErrorAction SilentlyContinue | ForEach-Object {
  $msi = "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$($_.InstanceId)\\Device Parameters\\Interrupt Management\\MessageSignaledInterruptProperties"
  if (Test-Path $msi) { Set-ItemProperty -Path $msi -Name "MSISupported" -Value 1 -Type DWord -ErrorAction SilentlyContinue }
}
@("$env:LOCALAPPDATA\\NVIDIA\\DXCache","$env:PROGRAMDATA\\NVIDIA Corporation\\NV_Cache") | ForEach-Object {
  if (Test-Path $_) { Remove-Item "$_\\*" -Recurse -Force -ErrorAction SilentlyContinue }
}
Write-Output "Preset 4 (NVIDIA Full Pro) concluido."
`,
    },
    {
      id: "preset-pc-fraco-max",
      title: "Preset 5: PC Fraco / Debloat Máximo & Espaço",
      badge: "Preset Lite",
      desc: "Focado em liberar RAM, CPU e SSD: bloqueia Windows Update, corta Telemetria/Copilot/Background Apps, desativa serviços inúteis e Hibernação, aplica NTFS Turbo e limpa Temporários.",
      apply: `
@("wuauserv","dosvc","UsoSvc","BITS","DiagTrack","dmwappushservice","SysMain","Fax","MapsBroker","RetailDemo","XblAuthManager","XblGameSave") | ForEach-Object {
  sc.exe stop $_ 2>$null | Out-Null
  sc.exe config $_ start= disabled 2>$null | Out-Null
}
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU" /v "NoAutoUpdate" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v "AllowTelemetry" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot" /v "TurnOffWindowsCopilot" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy" /v "LetAppsRunInBackground" /t REG_DWORD /d 2 /f | Out-Null
powercfg -h off | Out-Null
fsutil behavior set disablelastaccess 1 | Out-Null
fsutil behavior set disable8dot3 1 | Out-Null
@("$env:TEMP","$env:SystemRoot\\Temp","$env:SystemRoot\\Prefetch") | ForEach-Object {
  if (Test-Path $_) { Remove-Item "$_\\*" -Recurse -Force -ErrorAction SilentlyContinue }
}
Write-Output "Preset 5 (PC Fraco / Debloat Maximo) aplicado com sucesso."
`,
    },
    {
      id: "defender-gaming-exclusions",
      title: "Excluir Jogos & Emuladores do Defender",
      badge: "Extra Pro",
      desc: "Adiciona pastas de emuladores (BlueStacks, MSI, LDPlayer) e jogos (Steam, Riot, Epic) na lista de exclusão do Windows Defender para eliminar stutter de I/O.",
      apply: `
$paths = @(
  "C:\\ProgramData\\BlueStacks_nxt",
  "C:\\ProgramData\\BlueStacks_msi5",
  "C:\\Program Files\\BlueStacks_nxt",
  "C:\\Program Files\\BlueStacks_msi5",
  "C:\\LDPlayer",
  "C:\\Program Files (x86)\\Steam\\steamapps\\common",
  "C:\\Riot Games",
  "C:\\Program Files\\Epic Games"
)
foreach ($p in $paths) {
  if (Test-Path $p) {
    Add-MpPreference -ExclusionPath $p -ErrorAction SilentlyContinue
    Write-Output "Excluido do Defender: $p"
  }
}
$procs = @("HD-Player.exe","BstkSVC.exe","dnplayer.exe","AndroidEmulatorEn.exe")
foreach ($pr in $procs) {
  Add-MpPreference -ExclusionProcess $pr -ErrorAction SilentlyContinue
}
Write-Output "Exclusoes Gaming aplicadas no Windows Defender."
`,
    },
  ],

  // ==================== 2. CPU, ENERGIA & PERIF�0RICOS ====================
  cpu: [
    {
      id: "ultimate-power",
      title: "Plano Desempenho Máximo / ComboStore Low Latency",
      badge: "ComboStore Ultra",
      desc: "Ativa o esquema Ultimate Performance sem suspensão de PCIe, CPU em 100% mínimo e zero throttling de energia.",
      apply: `
$dup = (powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61) 2>&1 | Out-String
if ($dup -match '([0-9a-fA-F-]{36})') {
  $guid = $Matches[1]
  powercfg -changename $guid "ComboStore Ultimate Low Latency" "Zero throttling" | Out-Null
  powercfg -setactive $guid | Out-Null
} else {
  powercfg -setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c | Out-Null
}
powercfg -setacvalueindex scheme_current sub_processor PROCTHROTTLEMIN 100 | Out-Null
powercfg -setacvalueindex scheme_current sub_processor PROCTHROTTLEMAX 100 | Out-Null
powercfg -setacvalueindex scheme_current sub_pciexpress ASPM 0 | Out-Null
powercfg -setactive scheme_current | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling" /v "PowerThrottlingOff" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Plano Desempenho Maximo ativo."
`,
      revert: `
powercfg -setactive 381b4222-f694-41f0-9685-ff5bb260df2e | Out-Null
reg delete "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling" /v "PowerThrottlingOff" /f 2>$null
Write-Output "Plano Balanceado restaurado."
`,
    },
    {
      id: "amd-ryzen-cpu",
      title: "AMD Ryzen CPU Pro (Unpark + Boost + CPPC)",
      badge: "AMD Ryzen",
      desc: "Desativa Core Parking (100% dos núcleos ativos), ativa Boost Agressivo no plano de energia, ajusta SvcHostSplit pela RAM e ativa GlobalTimerResolutionRequests.",
      apply: `
# Desativa Core Parking (minimo 100% de nucleos ativos)
powercfg -setacvalueindex scheme_current sub_processor CPMINCORES 100 | Out-Null
powercfg -setacvalueindex scheme_current sub_processor CPMAXCORES 100 | Out-Null
# Boost agressivo (2 = Aggressive)
powercfg -setacvalueindex scheme_current sub_processor PERFBOOSTMODE 2 | Out-Null
powercfg -setacvalueindex scheme_current sub_processor PROCTHROTTLEMIN 100 | Out-Null
powercfg -setactive scheme_current | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v "GlobalTimerResolutionRequests" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling" /v "PowerThrottlingOff" /t REG_DWORD /d 1 /f | Out-Null
$ramKB = [int]([math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1KB))
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control" /v "SvcHostSplitThresholdInKB" /t REG_DWORD /d $ramKB /f | Out-Null
Write-Output "AMD Ryzen CPU Pro aplicado (Core Parking OFF + Boost Agressivo + Timer 0.5ms)."
`,
      revert: `
powercfg -setacvalueindex scheme_current sub_processor CPMINCORES 10 | Out-Null
powercfg -setacvalueindex scheme_current sub_processor PERFBOOSTMODE 1 | Out-Null
powercfg -setactive scheme_current | Out-Null
reg delete "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v "GlobalTimerResolutionRequests" /f 2>$null
Write-Output "AMD Ryzen CPU restaurado ao padrao."
`,
    },
    {
      id: "win32-priority",
      title: "Win32PrioritySeparation = 26 (Hex) + CSRSS High",
      badge: "ComboStore Kernel",
      desc: "Quantum curto variável para menor input lag (valor decimal 38 / 0x26), IRQ8Priority=1 e prioridade High para csrss.exe.",
      apply: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "Win32PrioritySeparation" /t REG_DWORD /d 38 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "IRQ8Priority" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe\\PerfOptions" /v "CpuPriorityClass" /t REG_DWORD /d 4 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe\\PerfOptions" /v "IoPriority" /t REG_DWORD /d 3 /f | Out-Null
Write-Output "Win32PrioritySeparation=0x26 e csrss.exe High aplicados."
`,
      revert: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\PriorityControl" /v "Win32PrioritySeparation" /t REG_DWORD /d 2 /f | Out-Null
reg delete "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\csrss.exe\\PerfOptions" /f 2>$null
Write-Output "Win32PrioritySeparation restaurado."
`,
    },
    {
      id: "timer-bcdedit-lowlat",
      title: "Timer 0.5ms + BCDEDIT Low Latency",
      badge: "ComboStore Pro",
      desc: "Desativa Dynamic Ticking, ajusta tscsyncpolicy Enhanced, useplatformtick yes e GlobalTimerResolutionRequests=1 para frametime constante.",
      apply: `
bcdedit /set disabledynamictick yes | Out-Null
bcdedit /set tscsyncpolicy Enhanced | Out-Null
bcdedit /set useplatformtick yes | Out-Null
bcdedit /deletevalue useplatformclock 2>$null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v "GlobalTimerResolutionRequests" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Timer 0.5ms e BCDEDIT Low Latency configurados (reinicie para efeito total)."
`,
      revert: `
bcdedit /deletevalue disabledynamictick 2>$null
bcdedit /deletevalue tscsyncpolicy 2>$null
bcdedit /deletevalue useplatformtick 2>$null
reg delete "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\kernel" /v "GlobalTimerResolutionRequests" /f 2>$null
Write-Output "BCDEDIT e Timer restaurados ao padrao."
`,
    },
    {
      id: "usb-zero-input-lag",
      title: "USB & Mouse Zero Input Lag (xHCI MSI + Sem Suspensão)",
      badge: "Extra Pro",
      desc: "Desativa USB Selective Suspend, economia de energia nos Root Hubs USB, desativa aceleração do mouse (1:1 Raw), MenuShowDelay=0 e liga MSI Mode nos controladores USB.",
      apply: `
powercfg -setacvalueindex scheme_current 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0 | Out-Null
powercfg -setactive scheme_current | Out-Null
Get-ChildItem "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\USB" -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -eq "Device Parameters" } | ForEach-Object {
  Set-ItemProperty -Path $_.PSPath -Name "EnhancedPowerManagementEnabled" -Value 0 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $_.PSPath -Name "AllowIdleIrpInD3" -Value 0 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $_.PSPath -Name "DeviceSelectiveSuspended" -Value 0 -Type DWord -ErrorAction SilentlyContinue
}
Get-PnpDevice -Class USB -Status OK -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match "xHCI|Host Controller" } | ForEach-Object {
  $msi = "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$($_.InstanceId)\\Device Parameters\\Interrupt Management\\MessageSignaledInterruptProperties"
  if (Test-Path $msi) { Set-ItemProperty -Path $msi -Name "MSISupported" -Value 1 -Type DWord -ErrorAction SilentlyContinue }
}
reg add "HKCU\\Control Panel\\Mouse" /v "MouseSpeed" /t REG_SZ /d "0" /f | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold1" /t REG_SZ /d "0" /f | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold2" /t REG_SZ /d "0" /f | Out-Null
reg add "HKCU\\Control Panel\\Desktop" /v "MenuShowDelay" /t REG_SZ /d "0" /f | Out-Null
Write-Output "USB Zero Input Lag e Mouse 1:1 aplicados."
`,
      revert: `
powercfg -setacvalueindex scheme_current 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 1 | Out-Null
powercfg -setactive scheme_current | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseSpeed" /t REG_SZ /d "1" /f | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold1" /t REG_SZ /d "6" /f | Out-Null
reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold2" /t REG_SZ /d "10" /f | Out-Null
Write-Output "USB e Mouse restaurados."
`,
    },
    {
      id: "disable-hibernation-fastboot",
      title: "Desativar Hibernação & Fast Startup",
      badge: "ComboStore Core",
      desc: "Libera gigabytes do hiberfil.sys e garante boot limpo do kernel sem estado congelado.",
      apply: `
powercfg -h off | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power" /v "HiberbootEnabled" /t REG_DWORD /d 0 /f | Out-Null
Write-Output "Hibernacao e Fast Startup desativados."
`,
      revert: `
powercfg -h on | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power" /v "HiberbootEnabled" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Hibernacao reativada."
`,
    },
    {
      id: "disable-core-isolation",
      title: "Desativar Core Isolation (VBS / HVCI)",
      badge: "ComboStore Core",
      desc: "Desliga virtualização de integridade de memória (HVCI) para ganhar até 5-15% de FPS em jogos e emuladores.",
      apply: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard\\Scenarios\\HypervisorEnforcedCodeIntegrity" /v "Enabled" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard" /v "EnableVirtualizationBasedSecurity" /t REG_DWORD /d 0 /f | Out-Null
Write-Output "Core Isolation (HVCI/VBS) desativado (reinicie o PC)."
`,
      revert: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceGuard\\Scenarios\\HypervisorEnforcedCodeIntegrity" /v "Enabled" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Core Isolation reativado."
`,
    },
  ],

  // ==================== 3. GPU, DIRECTX & VÍDEO ====================
  gpu: [
    {
      id: "amd-radeon-pro",
      title: "AMD Radeon Pro Tweaks (ULPS Off + Stutter + Shader Cache)",
      badge: "AMD Radeon",
      desc: "Desativa ULPS, SclkDeepSleep, ThermalAutoThrottling e StutterMode; ativa KMD_EnableInternalLargePage=2, Shader Cache Always On, FlipQueueSize otimizado e limpa DxCache/GLCache/VkCache.",
      apply: `
$base = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}"
$foundAmd = $false
Get-ChildItem $base -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\\d{4}$' } | ForEach-Object {
  $p = $_.PSPath
  $desc = (Get-ItemProperty -Path $p -Name "DriverDesc" -ErrorAction SilentlyContinue).DriverDesc
  if ($desc -match "AMD|Radeon|ATI") {
    $foundAmd = $true
    Set-ItemProperty -Path $p -Name "EnableUlps" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "EnableUlps_NA" -Value "0" -Type String -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PP_SclkDeepSleepDisable" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PP_ThermalAutoThrottlingEnable" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "StutterMode" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "KMD_EnableInternalLargePage" -Value 2 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "DisableDMACopy" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "DisableBlockWrite" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    $umd = Join-Path $p "UMD"
    if (Test-Path $umd) {
      Set-ItemProperty -Path $umd -Name "ShaderCache" -Value ([byte[]](0x32,0x00)) -Type Binary -ErrorAction SilentlyContinue
      Set-ItemProperty -Path $umd -Name "FlipQueueSize" -Value ([byte[]](0x31,0x00)) -Type Binary -ErrorAction SilentlyContinue
      Set-ItemProperty -Path $umd -Name "Main3D" -Value ([byte[]](0x31,0x00)) -Type Binary -ErrorAction SilentlyContinue
    }
    Write-Output "AMD Radeon otimizada: $desc"
  }
}
sc.exe config "AMD Crash Defender Service" start= disabled 2>$null | Out-Null
sc.exe stop "AMD Crash Defender Service" 2>$null | Out-Null
@("$env:LOCALAPPDATA\\AMD\\DxCache","$env:LOCALAPPDATA\\AMD\\GLCache","$env:LOCALAPPDATA\\AMD\\VkCache") | ForEach-Object {
  if (Test-Path $_) { Remove-Item "$_\\*" -Recurse -Force -ErrorAction SilentlyContinue; Write-Output "Cache limpo: $_" }
}
if (-not $foundAmd) { Write-Output "Nenhuma GPU AMD Radeon detectada neste PC (caches/servicos verificados)." }
else { Write-Output "AMD Radeon Pro Tweaks concluidos (reinicie para efeito completo)." }
`,
      revert: `
$base = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}"
Get-ChildItem $base -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\\d{4}$' } | ForEach-Object {
  $p = $_.PSPath
  $desc = (Get-ItemProperty -Path $p -Name "DriverDesc" -ErrorAction SilentlyContinue).DriverDesc
  if ($desc -match "AMD|Radeon|ATI") {
    Set-ItemProperty -Path $p -Name "EnableUlps" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PP_SclkDeepSleepDisable" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "StutterMode" -Value 2 -Type DWord -ErrorAction SilentlyContinue
  }
}
sc.exe config "AMD Crash Defender Service" start= auto 2>$null | Out-Null
Write-Output "AMD Radeon restaurada ao padrao."
`,
    },
    {
      id: "nvidia-geforce-pro",
      title: "NVIDIA GeForce Pro (Sem Telemetria + P0 + Shader Cache)",
      badge: "NVIDIA",
      desc: "Desativa NvTelemetryContainer, desativa Dynamic P-State (evita queda de clock em jogos leves), desativa HDCP overhead (RMHdcpKeyglobZero=1) e limpa NV_Cache/DXCache.",
      apply: `
sc.exe stop NvTelemetryContainer 2>$null | Out-Null
sc.exe config NvTelemetryContainer start= disabled 2>$null | Out-Null
$base = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}"
$foundNv = $false
Get-ChildItem $base -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\\d{4}$' } | ForEach-Object {
  $p = $_.PSPath
  $desc = (Get-ItemProperty -Path $p -Name "DriverDesc" -ErrorAction SilentlyContinue).DriverDesc
  if ($desc -match "NVIDIA") {
    $foundNv = $true
    Set-ItemProperty -Path $p -Name "DisableDynamicPstate" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "RMHdcpKeyglobZero" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PowerMizerEnable" -Value 0 -Type DWord -ErrorAction SilentlyContinue
    Set-ItemProperty -Path $p -Name "PerfLevelSrc" -Value 0x2222 -Type DWord -ErrorAction SilentlyContinue
    Write-Output "NVIDIA otimizada: $desc"
  }
}
@("$env:LOCALAPPDATA\\NVIDIA\\DXCache","$env:LOCALAPPDATA\\NVIDIA\\GLCache","$env:PROGRAMDATA\\NVIDIA Corporation\\NV_Cache") | ForEach-Object {
  if (Test-Path $_) { Remove-Item "$_\\*" -Recurse -Force -ErrorAction SilentlyContinue; Write-Output "Cache limpo: $_" }
}
if (-not $foundNv) { Write-Output "Nenhuma GPU NVIDIA detectada neste PC." }
else { Write-Output "NVIDIA GeForce Pro Tweaks concluidos." }
`,
      revert: `
sc.exe config NvTelemetryContainer start= auto 2>$null | Out-Null
$base = "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}"
Get-ChildItem $base -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\\d{4}$' } | ForEach-Object {
  $p = $_.PSPath
  $desc = (Get-ItemProperty -Path $p -Name "DriverDesc" -ErrorAction SilentlyContinue).DriverDesc
  if ($desc -match "NVIDIA") {
    Remove-ItemProperty -Path $p -Name "DisableDynamicPstate" -ErrorAction SilentlyContinue
    Remove-ItemProperty -Path $p -Name "RMHdcpKeyglobZero" -ErrorAction SilentlyContinue
    Remove-ItemProperty -Path $p -Name "PowerMizerEnable" -ErrorAction SilentlyContinue
  }
}
Write-Output "NVIDIA restaurada ao padrao."
`,
    },
    {
      id: "disable-mpo",
      title: "Desativar MPO (Multi-Plane Overlay)",
      badge: "AMD + NVIDIA",
      desc: "Aplica OverlayTestMode=5 no DWM. Corrige micro-stuttering, tela preta em Alt+Tab e travamentos em placas AMD Radeon e NVIDIA.",
      apply: `
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v "OverlayTestMode" /t REG_DWORD /d 5 /f | Out-Null
Write-Output "MPO desativado (OverlayTestMode=5). Reinicie o PC."
`,
      revert: `
reg delete "HKLM\\SOFTWARE\\Microsoft\\Windows\\Dwm" /v "OverlayTestMode" /f 2>$null
Write-Output "MPO reativado."
`,
    },
    {
      id: "gpu-msi-mode",
      title: "Ativar Modo MSI na GPU (Baixa Latência)",
      badge: "ComboStore Kernel",
      desc: "Habilita Message Signaled Interrupts (MSISupported=1) e prioridade High para placas de vídeo PCIe (AMD, NVIDIA e Intel).",
      apply: `
$gpus = Get-PnpDevice -Class Display -Status OK -ErrorAction SilentlyContinue
foreach ($g in $gpus) {
  $regPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$($g.InstanceId)\\Device Parameters\\Interrupt Management\\MessageSignaledInterruptProperties"
  $affPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$($g.InstanceId)\\Device Parameters\\Interrupt Management\\Affinity Policy"
  if (Test-Path $regPath) {
    Set-ItemProperty -Path $regPath -Name "MSISupported" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    New-Item -Path $affPath -Force -ErrorAction SilentlyContinue | Out-Null
    Set-ItemProperty -Path $affPath -Name "DevicePriority" -Value 3 -Type DWord -ErrorAction SilentlyContinue
    Write-Output "MSI Mode + High Priority ativado em: $($g.FriendlyName)"
  }
}
`,
    },
    {
      id: "hags-gamemode",
      title: "Ativar HAGS + Game Mode + Windowed Optimizations",
      badge: "ComboStore Core",
      desc: "Liga Hardware-Accelerated GPU Scheduling (HwSchMode=2), Modo de Jogo e otimização de jogos em janela.",
      apply: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v "HwSchMode" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\GameBar" /v "AllowAutoGameMode" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\GameBar" /v "AutoGameModeEnabled" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences" /v "DirectXUserGlobalSettings" /t REG_SZ /d "SwapEffectUpgradeEnable=1;" /f | Out-Null
Write-Output "HAGS, Game Mode e Windowed Optimizations ativados."
`,
      revert: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers" /v "HwSchMode" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "HAGS revertido."
`,
    },
    {
      id: "disable-gamebar",
      title: "Desativar Xbox Game Bar, DVR & FSO Global",
      badge: "ComboStore Pro",
      desc: "Remove overlay GameBar, gravação automática GameDVR e desativa Otimizações de Tela Cheia globais para menor input lag.",
      apply: `
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_Enabled" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_FSEBehaviorMode" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_HonorUserFSEBehaviorMode" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_DXGIHonorFSEWindowsCompatible" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR" /v "AllowGameDVR" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR" /v "AppCaptureEnabled" /t REG_DWORD /d 0 /f | Out-Null
Write-Output "Xbox Game Bar, DVR e FSO desativados."
`,
      revert: `
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_Enabled" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\System\\GameConfigStore" /v "GameDVR_FSEBehaviorMode" /t REG_DWORD /d 0 /f | Out-Null
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\GameDVR" /v "AllowGameDVR" /f 2>$null
Write-Output "Xbox Game Bar e FSO restaurados."
`,
    },
  ],

  // ==================== 4. EMULADOR & FREE FIRE ====================
  emulator: [
    {
      id: "rmv-delay-ff",
      title: "Remover Delay Free Fire (ExclusiveDelay = 1)",
      badge: "ComboStore Low-Latency",
      desc: "Aplica ExclusiveDelay : 1 em todos os arquivos .cfg do Free Fire no BlueStacks 5 e MSI App Player.",
      apply: `
$roots = @("C:\\ProgramData\\BlueStacks_nxt\\Engine\\UserData\\InputMapper\\UserFiles", "C:\\ProgramData\\BlueStacks_msi5\\Engine\\UserData\\InputMapper\\UserFiles")
$count = 0
foreach ($root in $roots) {
  if (Test-Path $root) {
    Get-ChildItem -Path $root -Filter "*.cfg" -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
      $c = Get-Content $_.FullName -Raw
      if ($c -match 'ExclusiveDelay') {
        $c2 = $c -replace '"ExclusiveDelay"\s*:\s*\d+', '"ExclusiveDelay" : 1'
        Set-Content -Path $_.FullName -Value $c2 -NoNewline -Encoding UTF8
        Write-Output "Atualizado: $($_.FullName)"
        $count++
      }
    }
  }
}
if ($count -eq 0) { Write-Output "Nenhum arquivo .cfg do Free Fire com ExclusiveDelay encontrado." }
else { Write-Output "Total de configs atualizadas: $count" }
`,
    },
    {
      id: "emu-cpu-priority",
      title: "Prioridade Alta Emuladores (BlueStacks / MSI / LD / GameLoop)",
      badge: "ComboStore Emulador",
      desc: "Define CpuPriorityClass=3 (High) no registro IFEO para HD-Player.exe, BstkSVC.exe, BlueStacksServices.exe, dnplayer.exe e AndroidEmulatorEn.exe.",
      apply: `
$exes = @("HD-Player.exe","BstkSVC.exe","BlueStacksServices.exe","dnplayer.exe","AndroidEmulatorEn.exe")
foreach ($e in $exes) {
  reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\$e\\PerfOptions" /v "CpuPriorityClass" /t REG_DWORD /d 3 /f | Out-Null
  Write-Output "Prioridade High aplicada: $e"
}
`,
      revert: `
$exes = @("HD-Player.exe","BstkSVC.exe","BlueStacksServices.exe","dnplayer.exe","AndroidEmulatorEn.exe")
foreach ($e in $exes) {
  reg delete "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\$e\\PerfOptions" /f 2>$null
}
Write-Output "Prioridades de emuladores removidas."
`,
    },
    {
      id: "emu-f11-fullscreen",
      title: "Corrigir Bug F11 & Fullscreen Emulador",
      badge: "ComboStore Emulador",
      desc: "Desativa Fullscreen Optimizations e aplica DPI Override nos executáveis do BlueStacks 5 e MSI App Player.",
      apply: `
$paths = @(
  "C:\\Program Files\\BlueStacks_nxt\\HD-Player.exe",
  "C:\\Program Files\\BlueStacks_msi5\\HD-Player.exe"
)
foreach ($p in $paths) {
  if (Test-Path $p) {
    reg add "HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Layers" /v "$p" /t REG_SZ /d "~ DISABLEDXMAXIMIZEDWINDOWEDMODE HIGHDPIAWARE" /f | Out-Null
    Write-Output "F11/DPI Fix aplicado em: $p"
  }
}
Write-Output "Verificacao F11 concluida."
`,
    },
  ],

  // ==================== 5. REDE & PING ====================
  network: [
    {
      id: "tcp-nodelay",
      title: "TCPNoDelay + TcpAckFrequency + Sem Throttling",
      badge: "ComboStore Pro",
      desc: "Desativa algoritmo de Nagle em todas as interfaces de rede, remove NetworkThrottlingIndex e ajusta netsh TCP para menor ping.",
      apply: `
reg add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v "NetworkThrottlingIndex" /t REG_DWORD /d 4294967295 /f | Out-Null
$ifaces = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces"
Get-ChildItem $ifaces -ErrorAction SilentlyContinue | ForEach-Object {
  Set-ItemProperty -Path $_.PSPath -Name "TcpAckFrequency" -Value 1 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $_.PSPath -Name "TCPNoDelay" -Value 1 -Type DWord -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $_.PSPath -Name "TcpDelAckTicks" -Value 0 -Type DWord -ErrorAction SilentlyContinue
}
netsh int tcp set global autotuninglevel=normal | Out-Null
netsh int tcp set global ecncapability=disabled | Out-Null
netsh int tcp set global timestamps=disabled | Out-Null
netsh int tcp set global rss=enabled | Out-Null
Write-Output "TCPNoDelay, TcpAckFrequency e netsh otimizados."
`,
    },
    {
      id: "dns-cloudflare",
      title: "Aplicar DNS Rápido (Cloudflare 1.1.1.1 / 1.0.0.1)",
      badge: "Extra Pro",
      desc: "Define DNS 1.1.1.1 e 1.0.0.1 nas interfaces de rede ativas para menor tempo de resolução.",
      apply: `
Get-NetAdapter | Where-Object { $_.Status -eq "Up" } | ForEach-Object {
  Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ServerAddresses ("1.1.1.1","1.0.0.1") -ErrorAction SilentlyContinue
  Write-Output "DNS Cloudflare aplicado em: $($_.Name)"
}
ipconfig /flushdns | Out-Null
`,
      revert: `
Get-NetAdapter | Where-Object { $_.Status -eq "Up" } | ForEach-Object {
  Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue
  Write-Output "DNS automatico restaurado em: $($_.Name)"
}
`,
    },
    {
      id: "flush-dns",
      title: "Limpar Cache DNS & Resetar Winsock",
      badge: "Rede",
      desc: "Executa ipconfig /flushdns e netsh winsock reset para limpar rotas corrompidas.",
      apply: `
ipconfig /flushdns | Out-Null
netsh winsock reset | Out-Null
Write-Output "Cache DNS limpo e Winsock resetado."
`,
    },
  ],

  // ==================== 6. PRIVACIDADE, UPDATE & DEBLOAT ====================
  privacy: [
    {
      id: "winupdate-block",
      title: "Bloquear Windows Update (Combo Guard)",
      badge: "ComboStore Guard",
      desc: "Desativa wuauserv, dosvc, WaaSMedicSvc, UsoSvc, BITS + política NoAutoUpdate=1 e tarefas do UpdateOrchestrator.",
      apply: `
$svcs = @("wuauserv","dosvc","WaaSMedicSvc","UsoSvc","BITS")
foreach ($s in $svcs) {
  sc.exe stop $s 2>$null | Out-Null
  sc.exe config $s start= disabled 2>$null | Out-Null
  reg add "HKLM\\SYSTEM\\CurrentControlSet\\Services\\$s" /v "Start" /t REG_DWORD /d 4 /f 2>$null | Out-Null
  Write-Output "Servico bloqueado: $s"
}
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU" /v "NoAutoUpdate" /t REG_DWORD /d 1 /f | Out-Null
Get-ScheduledTask -TaskPath "\\Microsoft\\Windows\\UpdateOrchestrator\\" -ErrorAction SilentlyContinue | Disable-ScheduledTask -ErrorAction SilentlyContinue | Out-Null
Write-Output "Windows Update bloqueado (ComboStore)."
`,
      revert: `
$svcs = @("wuauserv","dosvc","WaaSMedicSvc","UsoSvc","BITS")
foreach ($s in $svcs) {
  reg add "HKLM\\SYSTEM\\CurrentControlSet\\Services\\$s" /v "Start" /t REG_DWORD /d 3 /f 2>$null | Out-Null
  sc.exe config $s start= demand 2>$null | Out-Null
}
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU" /v "NoAutoUpdate" /f 2>$null
Write-Output "Windows Update reativado."
`,
    },
    {
      id: "combo-telemetry",
      title: "Bloquear Telemetria, Copilot, Recall & Localização",
      badge: "ComboStore Privacy",
      desc: "Define AllowTelemetry=0, CEIPEnable=0, desativa Copilot, Recall, Bing Search, Localização, Wi-Fi Sense, WPBT e tarefas CEIP.",
      apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v "AllowTelemetry" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\SQMClient\\Windows" /v "CEIPEnable" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "Start_TrackProgs" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot" /v "TurnOffWindowsCopilot" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsAI" /v "DisableAIDataAnalysis" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer" /v "DisableSearchBoxSuggestions" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\LocationAndSensors" /v "DisableLocation" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager" /v "DisableWpbtExecution" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" /v "DisableWindowsConsumerFeatures" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications" /v "GlobalUserDisabled" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy" /v "LetAppsRunInBackground" /t REG_DWORD /d 2 /f | Out-Null
@("\\Microsoft\\Windows\\Customer Experience Improvement Program\\","\\Microsoft\\Windows\\Application Experience\\") | ForEach-Object {
  Get-ScheduledTask -TaskPath $_ -ErrorAction SilentlyContinue | Disable-ScheduledTask -ErrorAction SilentlyContinue | Out-Null
}
Write-Output "Telemetria, Copilot, Recall, WPBT e Apps em Segundo Plano bloqueados."
`,
    },
    {
      id: "combo-services",
      title: "Desativar Serviços Inúteis (DiagTrack / SysMain / Fax / Xbox)",
      badge: "ComboStore Services",
      desc: "Desativa serviços que consomem CPU e disco em segundo plano (DiagTrack, dmwappushservice, SysMain, Fax, MapsBroker, RetailDemo, XblAuthManager, XblGameSave).",
      apply: `
$svcs = @("DiagTrack","dmwappushservice","SysMain","Fax","MapsBroker","RetailDemo","RemoteRegistry","WerSvc","XblAuthManager","XblGameSave","XboxNetApiSvc","XboxGipSvc")
foreach ($s in $svcs) {
  sc.exe stop $s 2>$null | Out-Null
  sc.exe config $s start= disabled 2>$null | Out-Null
}
Write-Output "Servicos em segundo plano desativados."
`,
      revert: `
$svcs = @("SysMain","WerSvc","XblAuthManager","XblGameSave","XboxNetApiSvc")
foreach ($s in $svcs) { sc.exe config $s start= demand 2>$null | Out-Null }
Write-Output "Servicos principais restaurados para Manual."
`,
    },
    {
      id: "win11-context-taskbar",
      title: "Win11 Pro UI (Menu Clássico + End Task + Sem Widgets + BSOD)",
      badge: "ComboStore Core",
      desc: "Restaura menu de contexto clássico, alinha barra à esquerda, ativa 'Finalizar Tarefa' na barra, oculta Widgets/TaskView e ativa BSOD detalhado.",
      apply: `
reg add "HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32" /ve /d "" /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarAl" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarDa" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "ShowTaskViewButton" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings" /v "TaskbarEndTask" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\CrashControl" /v "DisplayParameters" /t REG_DWORD /d 1 /f | Out-Null
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Write-Output "Tweaks de interface Win11 aplicados (Explorer reiniciado)."
`,
      revert: `
reg delete "HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}" /f 2>$null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarAl" /t REG_DWORD /d 1 /f | Out-Null
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Write-Output "Interface padrao Win11 restaurada."
`,
    },
    {
      id: "remove-onedrive-bloat",
      title: "Remover OneDrive + Bloatware Xbox/Bing/Clipchamp",
      badge: "ComboStore Core",
      desc: "Desinstala OneDrive e remove pacotes UWP desnecessários (BingNews, BingWeather, Clipchamp, Solitaire, FeedbackHub, GetHelp).",
      apply: `
Stop-Process -Name OneDrive -Force -ErrorAction SilentlyContinue
if (Test-Path "$env:SystemRoot\\SysWOW64\\OneDriveSetup.exe") { Start-Process "$env:SystemRoot\\SysWOW64\\OneDriveSetup.exe" "/uninstall" -Wait -ErrorAction SilentlyContinue }
$bloat = @("*BingNews*","*BingWeather*","*Clipchamp*","*MicrosoftSolitaireCollection*","*WindowsFeedbackHub*","*GetHelp*","*ZuneVideo*","*People*")
foreach ($b in $bloat) {
  Get-AppxPackage -Name $b -AllUsers -ErrorAction SilentlyContinue | Remove-AppxPackage -ErrorAction SilentlyContinue
}
Write-Output "OneDrive e bloatware removidos."
`,
    },
    {
      id: "disable-defender-rtp",
      title: "Desativar Proteção em Tempo Real (Defender)",
      badge: "ComboStore Core",
      desc: "Desativa DisableRealtimeMonitoring no Windows Defender (requer Tamper Protection desligado no Windows Security para efeito permanente).",
      apply: `
Set-MpPreference -DisableRealtimeMonitoring $true -ErrorAction SilentlyContinue
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows Defender\\Real-Time Protection" /v "DisableRealtimeMonitoring" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Comando de desativacao do Defender Real-Time enviado."
`,
      revert: `
Set-MpPreference -DisableRealtimeMonitoring $false -ErrorAction SilentlyContinue
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows Defender\\Real-Time Protection" /v "DisableRealtimeMonitoring" /f 2>$null
Write-Output "Defender Real-Time reativado."
`,
    },
  ],

  // ==================== 7. COMPACTA�!ÒO & DISCO ====================
  disk: [
    {
      id: "compact-os",
      title: "Compactação LZX: CompactOS (/compactos:always)",
      badge: "ComboStore LZX",
      desc: "Ativa compressão transparente LZX do Windows (libera 2 a 6 GB no SSD/HD sem perda de desempenho).",
      apply: `
compact.exe /compactos:always
Write-Output "CompactOS LZX concluido."
`,
      revert: `
compact.exe /compactos:never
Write-Output "CompactOS desativado."
`,
    },
    {
      id: "compact-program-files",
      title: "Compactar Program Files (LZX)",
      badge: "ComboStore LZX",
      desc: "Aplica compressão LZX em C:\\Program Files (compact /c /s /a /i /exe:lzx).",
      apply: `
compact.exe /c /s:"C:\\Program Files" /a /i /exe:lzx
Write-Output "Compactacao LZX de Program Files concluida."
`,
      revert: `
compact.exe /u /s:"C:\\Program Files" /a /i
Write-Output "Descompactacao concluida."
`,
    },
    {
      id: "ntfs-ssd-turbo",
      title: "NTFS & SSD Performance Turbo",
      badge: "Extra Pro",
      desc: "Desativa DisableLastAccess e criação de nomes curtos 8.3 (reduz escritas no SSD) e amplia o cache de memória NTFS (memoryusage 2).",
      apply: `
fsutil behavior set disablelastaccess 1 | Out-Null
fsutil behavior set disable8dot3 1 | Out-Null
fsutil behavior set memoryusage 2 | Out-Null
Write-Output "NTFS & SSD Turbo aplicados."
`,
      revert: `
fsutil behavior set disablelastaccess 0 | Out-Null
fsutil behavior set memoryusage 1 | Out-Null
Write-Output "NTFS restaurado."
`,
    },
    {
      id: "deep-clean-temp",
      title: "Limpeza Profunda (Temp, Prefetch, WU Cache, Lixeira)",
      badge: "Limpeza",
      desc: "Remove arquivos temporários do usuário, Windows\\Temp, Prefetch, SoftwareDistribution\\Download e esvazia a Lixeira.",
      apply: `
@("$env:TEMP","$env:SystemRoot\\Temp","$env:SystemRoot\\Prefetch","$env:SystemRoot\\SoftwareDistribution\\Download") | ForEach-Object {
  if (Test-Path $_) {
    Remove-Item "$_\\*" -Recurse -Force -ErrorAction SilentlyContinue
    Write-Output "Limpo: $_"
  }
}
Clear-RecycleBin -Force -ErrorAction SilentlyContinue
Write-Output "Limpeza profunda concluida."
`,
    },
  ],
};
