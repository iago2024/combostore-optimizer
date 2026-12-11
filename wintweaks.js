window.WIN_ESSENTIAL_TWEAKS = [
  {
    id: "wt-activity",
    name: "Desativar Histórico de Atividades (Activity History)",
    group: ["standard", "advanced"],
    apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "EnableActivityFeed" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "PublishUserActivities" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "UploadUserActivities" /t REG_DWORD /d 0 /f | Out-Null
Write-Output "Historico de Atividades desativado."
`,
    revert: `
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "EnableActivityFeed" /f 2>$null
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "PublishUserActivities" /f 2>$null
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "UploadUserActivities" /f 2>$null
Write-Output "Historico de Atividades restaurado."
`,
  },
  {
    id: "wt-bitlocker",
    name: "Desativar Criptografia Automática BitLocker",
    group: ["advanced"],
    apply: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\BitLocker" /v "PreventDeviceEncryption" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "PreventDeviceEncryption=1 aplicado."
`,
    revert: `
reg delete "HKLM\\SYSTEM\\CurrentControlSet\\Control\\BitLocker" /v "PreventDeviceEncryption" /f 2>$null
Write-Output "BitLocker restaurado."
`,
  },
  {
    id: "wt-consumer",
    name: "Desativar Consumer Features (Apps Promocionais MS)",
    group: ["standard", "minimal", "advanced"],
    apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" /v "DisableWindowsConsumerFeatures" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Consumer Features desativado."
`,
    revert: `
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent" /v "DisableWindowsConsumerFeatures" /f 2>$null
Write-Output "Consumer Features restaurado."
`,
  },
  {
    id: "wt-delivery",
    name: "Desativar Delivery Optimization (Download P2P)",
    group: ["standard", "minimal", "advanced"],
    apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" /v "DODownloadMode" /t REG_DWORD /d 0 /f | Out-Null
sc.exe stop dosvc 2>$null | Out-Null
sc.exe config dosvc start= disabled 2>$null | Out-Null
Write-Output "Delivery Optimization desativado."
`,
    revert: `
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization" /v "DODownloadMode" /f 2>$null
sc.exe config dosvc start= demand 2>$null | Out-Null
Write-Output "Delivery Optimization restaurado."
`,
  },
  {
    id: "wt-diskclean",
    name: "Executar Limpeza de Disco (Temp / Cache Windows)",
    group: ["standard", "advanced"],
    apply: `
@("$env:TEMP","$env:SystemRoot\\Temp","$env:SystemRoot\\Prefetch","$env:SystemRoot\\SoftwareDistribution\\Download") | ForEach-Object {
  if (Test-Path $_) { Remove-Item "$_\\*" -Recurse -Force -ErrorAction SilentlyContinue }
}
Clear-RecycleBin -Force -ErrorAction SilentlyContinue
Write-Output "Limpeza de arquivos temporarios concluida."
`,
    revert: `Write-Output "Limpeza de disco nao precisa de reversao."`,
  },
  {
    id: "wt-endtask",
    name: "Ativar 'Finalizar Tarefa' no Botão Direito da Barra",
    group: ["standard", "minimal", "advanced"],
    apply: `
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings" /v "TaskbarEndTask" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Finalizar Tarefa na barra ativado."
`,
    revert: `
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings" /v "TaskbarEndTask" /t REG_DWORD /d 0 /f | Out-Null
Write-Output "Finalizar Tarefa na barra desativado."
`,
  },
  {
    id: "wt-folderdisc",
    name: "Desativar Descoberta Automática de Pastas no Explorer",
    group: ["standard", "advanced"],
    apply: `
reg add "HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\Bags\\AllFolders\\Shell" /v "FolderType" /t REG_SZ /d "NotSpecified" /f | Out-Null
Write-Output "Descoberta automatica de pastas desativada."
`,
    revert: `
reg delete "HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\Bags\\AllFolders\\Shell" /v "FolderType" /f 2>$null
Write-Output "Descoberta de pastas restaurada."
`,
  },
  {
    id: "wt-hibernation",
    name: "Desativar Hibernação & Fast Startup",
    group: ["standard", "advanced"],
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
    id: "wt-location",
    name: "Desativar Rastreamento de Localização",
    group: ["standard", "advanced"],
    apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\LocationAndSensors" /v "DisableLocation" /t REG_DWORD /d 1 /f | Out-Null
sc.exe stop lfsvc 2>$null | Out-Null
sc.exe config lfsvc start= disabled 2>$null | Out-Null
Write-Output "Localizacao desativada."
`,
    revert: `
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\LocationAndSensors" /v "DisableLocation" /f 2>$null
sc.exe config lfsvc start= demand 2>$null | Out-Null
Write-Output "Localizacao restaurada."
`,
  },
  {
    id: "wt-store-search",
    name: "Desativar Resultados Recomendados MS Store / Bing Search",
    group: ["standard", "minimal", "advanced"],
    apply: `
reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer" /v "DisableSearchBoxSuggestions" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search" /v "BingSearchEnabled" /t REG_DWORD /d 0 /f | Out-Null
Write-Output "Sugestoes Bing e MS Store desativadas."
`,
    revert: `
reg delete "HKCU\\Software\\Policies\\Microsoft\\Windows\\Explorer" /v "DisableSearchBoxSuggestions" /f 2>$null
Write-Output "Sugestoes restauradas."
`,
  },
  {
    id: "wt-companion",
    name: "Impedir Apps Complementares de Dispositivos",
    group: ["standard", "advanced"],
    apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Device Metadata" /v "PreventDeviceMetadataFromNetwork" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Device Companion Apps bloqueados."
`,
    revert: `
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Device Metadata" /v "PreventDeviceMetadataFromNetwork" /f 2>$null
Write-Output "Device Companion Apps restaurado."
`,
  },
  {
    id: "wt-services-manual",
    name: "Definir Serviços Não-Essenciais para Manual",
    group: ["standard", "advanced"],
    apply: `
$svcs = @("AJRouter","ALG","AppMgmt","AssignedAccessManagerSvc","AxInstSV","BDESVC","BTAGService","CertPropSvc","ClipSVC","DiagTrack","dmwappushservice","Fax","fhsvc","icssvc","MapsBroker","NcbService","PcaSvc","PhoneSvc","PrintNotify","RemoteRegistry","RetailDemo","SCardSvr","SCPolicySvc","SEMgrSvc","SensorDataService","SensorService","SensrSvc","SharedAccess","SmsRouter","SysMain","TabletInputService","TrkWks","WbioSrvc","WerSvc","WMPNetworkSvc","WpcMonSvc","XblAuthManager","XblGameSave","XboxGipSvc","XboxNetApiSvc")
foreach ($s in $svcs) {
  sc.exe config $s start= demand 2>$null | Out-Null
}
Write-Output "Servicos nao-essenciais definidos para Manual."
`,
    revert: `
@("SysMain","PcaSvc","TrkWks") | ForEach-Object { sc.exe config $_ start= auto 2>$null | Out-Null }
Write-Output "Servicos principais restaurados."
`,
  },
  {
    id: "wt-telemetry",
    name: "Desativar Telemetria Completa (CEIP + DiagTrack)",
    group: ["standard", "minimal", "advanced"],
    apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v "AllowTelemetry" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\SQMClient\\Windows" /v "CEIPEnable" /t REG_DWORD /d 0 /f | Out-Null
sc.exe stop DiagTrack 2>$null | Out-Null
sc.exe config DiagTrack start= disabled 2>$null | Out-Null
Write-Output "Telemetria bloqueada."
`,
    revert: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v "AllowTelemetry" /t REG_DWORD /d 1 /f | Out-Null
sc.exe config DiagTrack start= auto 2>$null | Out-Null
Write-Output "Telemetria restaurada."
`,
  },
  {
    id: "wt-widgets",
    name: "Remover Widgets & Botão Visão de Tarefas",
    group: ["standard", "minimal", "advanced"],
    apply: `
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarDa" /t REG_DWORD /d 0 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "ShowTaskViewButton" /t REG_DWORD /d 0 /f | Out-Null
Write-Output "Widgets e Task View ocultados."
`,
    revert: `
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarDa" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "ShowTaskViewButton" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Widgets restaurados."
`,
  },
  {
    id: "wt-wpbt",
    name: "Desativar WPBT (Windows Platform Binary Table)",
    group: ["standard", "advanced"],
    apply: `
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager" /v "DisableWpbtExecution" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "WPBT desativado."
`,
    revert: `
reg delete "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager" /v "DisableWpbtExecution" /f 2>$null
Write-Output "WPBT restaurado."
`,
  },
  {
    id: "wt-copilot-recall",
    name: "Desativar Copilot AI & Windows Recall",
    group: ["standard", "minimal", "advanced"],
    apply: `
reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot" /v "TurnOffWindowsCopilot" /t REG_DWORD /d 1 /f | Out-Null
reg add "HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsAI" /v "DisableAIDataAnalysis" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Copilot e Recall desativados."
`,
    revert: `
reg delete "HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot" /v "TurnOffWindowsCopilot" /f 2>$null
reg delete "HKCU\\Software\\Policies\\Microsoft\\Windows\\WindowsAI" /v "DisableAIDataAnalysis" /f 2>$null
Write-Output "Copilot e Recall restaurados."
`,
  },
  {
    id: "wt-bg-apps",
    name: "Desativar Apps em Segundo Plano (MS Store)",
    group: ["standard", "advanced"],
    apply: `
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy" /v "LetAppsRunInBackground" /t REG_DWORD /d 2 /f | Out-Null
reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications" /v "GlobalUserDisabled" /t REG_DWORD /d 1 /f | Out-Null
Write-Output "Apps em segundo plano desativados."
`,
    revert: `
reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy" /v "LetAppsRunInBackground" /f 2>$null
Write-Output "Apps em segundo plano restaurados."
`,
  },
  {
    id: "wt-teredo",
    name: "Desativar Teredo Tunneling (Menor Overhead de Rede)",
    group: ["advanced"],
    apply: `
netsh interface teredo set state disabled | Out-Null
Write-Output "Teredo desativado."
`,
    revert: `
netsh interface teredo set state default | Out-Null
Write-Output "Teredo restaurado."
`,
  },
];

window.WIN_PREF_TWEAKS = [
  {
    id: "pref-bsod",
    name: "BSOD Verbose Mode (Tela Azul Detalhada)",
    defaultOn: true,
    apply: `reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\CrashControl" /v "DisplayParameters" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "BSOD Verbose ativado."`,
    revert: `reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\CrashControl" /v "DisplayParameters" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "BSOD Verbose desativado."`,
  },
  {
    id: "pref-dark",
    name: "Tema Escuro do Windows (Dark Theme)",
    defaultOn: true,
    apply: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v "AppsUseLightTheme" /t REG_DWORD /d 0 /f | Out-Null; reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v "SystemUsesLightTheme" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "Tema Escuro ativado."`,
    revert: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v "AppsUseLightTheme" /t REG_DWORD /d 1 /f | Out-Null; reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v "SystemUsesLightTheme" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Tema Claro restaurado."`,
  },
  {
    id: "pref-longpaths",
    name: "Ativar Caminhos Longos (> 260 caracteres)",
    defaultOn: true,
    apply: `reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" /v "LongPathsEnabled" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Long Paths ativado."`,
    revert: `reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem" /v "LongPathsEnabled" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "Long Paths desativado."`,
  },
  {
    id: "pref-fileext",
    name: "Mostrar Extensões de Arquivos no Explorer",
    defaultOn: true,
    apply: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "HideFileExt" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "Extensoes de arquivos visiveis."`,
    revert: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "HideFileExt" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Extensoes ocultadas."`,
  },
  {
    id: "pref-hidden",
    name: "Mostrar Arquivos Ocultos no Explorer",
    defaultOn: true,
    apply: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "Hidden" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Arquivos ocultos visiveis."`,
    revert: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "Hidden" /t REG_DWORD /d 2 /f | Out-Null; Write-Output "Arquivos ocultos escondidos."`,
  },
  {
    id: "pref-gamemode",
    name: "Modo de Jogo do Windows (Game Mode)",
    defaultOn: true,
    apply: `reg add "HKCU\\Software\\Microsoft\\GameBar" /v "AllowAutoGameMode" /t REG_DWORD /d 1 /f | Out-Null; reg add "HKCU\\Software\\Microsoft\\GameBar" /v "AutoGameModeEnabled" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Game Mode ativado."`,
    revert: `reg add "HKCU\\Software\\Microsoft\\GameBar" /v "AutoGameModeEnabled" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "Game Mode desativado."`,
  },
  {
    id: "pref-lockscreen",
    name: "Desativar Tela de Bloqueio (Lock Screen)",
    defaultOn: false,
    apply: `reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Personalization" /v "NoLockScreen" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Lock Screen desativada."`,
    revert: `reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\Personalization" /v "NoLockScreen" /f 2>$null; Write-Output "Lock Screen restaurada."`,
  },
  {
    id: "pref-acrylic",
    name: "Desativar Blur Acrílico na Tela de Login",
    defaultOn: false,
    apply: `reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "DisableAcrylicBackgroundOnLogon" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Blur Acrilico no login desativado."`,
    revert: `reg delete "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\System" /v "DisableAcrylicBackgroundOnLogon" /f 2>$null; Write-Output "Blur Acrilico restaurado."`,
  },
  {
    id: "pref-verbose",
    name: "Logon Verbose Mode (Detalhes no Boot/Login)",
    defaultOn: false,
    apply: `reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System" /v "VerboseStatus" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Logon Verbose ativado."`,
    revert: `reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System" /v "VerboseStatus" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "Logon Verbose desativado."`,
  },
  {
    id: "pref-mouse-raw",
    name: "Desativar Aceleração do Mouse (1:1 Raw)",
    defaultOn: true,
    apply: `reg add "HKCU\\Control Panel\\Mouse" /v "MouseSpeed" /t REG_SZ /d "0" /f | Out-Null; reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold1" /t REG_SZ /d "0" /f | Out-Null; reg add "HKCU\\Control Panel\\Mouse" /v "MouseThreshold2" /t REG_SZ /d "0" /f | Out-Null; Write-Output "Mouse 1:1 Raw ativado."`,
    revert: `reg add "HKCU\\Control Panel\\Mouse" /v "MouseSpeed" /t REG_SZ /d "1" /f | Out-Null; Write-Output "Aceleracao do mouse restaurada."`,
  },
  {
    id: "pref-numlock",
    name: "Num Lock Ligado ao Iniciar",
    defaultOn: false,
    apply: `reg add "HKU\\.DEFAULT\\Control Panel\\Keyboard" /v "InitialKeyboardIndicators" /t REG_SZ /d "2" /f | Out-Null; Write-Output "Num Lock ao iniciar ativado."`,
    revert: `reg add "HKU\\.DEFAULT\\Control Panel\\Keyboard" /v "InitialKeyboardIndicators" /t REG_SZ /d "0" /f | Out-Null; Write-Output "Num Lock ao iniciar desativado."`,
  },
  {
    id: "pref-clocksec",
    name: "Mostrar Segundos no Relógio da Barra",
    defaultOn: false,
    apply: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "ShowSecondsInSystemClock" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Segundos no relogio ativados."`,
    revert: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "ShowSecondsInSystemClock" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "Segundos no relogio desativados."`,
  },
  {
    id: "pref-classic-ctx",
    name: "Menu de Contexto Clássico (Windows 11)",
    defaultOn: false,
    apply: `reg add "HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32" /ve /d "" /f | Out-Null; Write-Output "Menu classico Win11 ativado."`,
    revert: `reg delete "HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}" /f 2>$null; Write-Output "Menu Win11 padrao restaurado."`,
  },
  {
    id: "pref-taskbar-left",
    name: "Alinhar Barra de Tarefas à Esquerda",
    defaultOn: false,
    apply: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarAl" /t REG_DWORD /d 0 /f | Out-Null; Write-Output "Barra alinhada a esquerda."`,
    revert: `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced" /v "TaskbarAl" /t REG_DWORD /d 1 /f | Out-Null; Write-Output "Barra centralizada."`,
  },
];
