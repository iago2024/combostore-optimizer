param(
    [string]$RuntimeRoot = '',
    [string]$OutputDirectory = ''
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$package = Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json
$version = [string]$package.version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid stable version.' }
if (!$RuntimeRoot) { throw 'Pass -RuntimeRoot with an Electron 44.9.1 runtime.' }
if (!$OutputDirectory) { $OutputDirectory = Join-Path $projectRoot 'dist' }
$RuntimeRoot = (Resolve-Path -LiteralPath $RuntimeRoot).Path
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$OutputDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path
$runtimeExe = Join-Path $RuntimeRoot 'electron.exe'
if (!(Test-Path -LiteralPath $runtimeExe)) { $runtimeExe = Join-Path $RuntimeRoot 'Combo2XStudio.exe' }
if (!(Test-Path -LiteralPath $runtimeExe)) { throw 'Electron runtime not found.' }
$saved = $env:ELECTRON_RUN_AS_NODE
try { $env:ELECTRON_RUN_AS_NODE = '1'; $actualVersion = (& $runtimeExe -p 'process.versions.electron' | Out-String).Trim() }
finally { if ($null -eq $saved) { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue } else { $env:ELECTRON_RUN_AS_NODE = $saved } }
if ($actualVersion -ne '44.9.1') { throw "Expected Electron 44.9.1, got $actualVersion." }
$buildRoot = Join-Path $projectRoot ('work\build-' + $version + '-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $buildRoot 'runtime'
New-Item -ItemType Directory -Path $stage -Force | Out-Null
foreach ($entry in Get-ChildItem -LiteralPath $RuntimeRoot -Force) {
    if ($entry.Name -notin @('resources','electron.exe','Combo2XStudio.exe')) { Copy-Item -LiteralPath $entry.FullName -Destination $stage -Recurse }
}
Copy-Item -LiteralPath $runtimeExe -Destination (Join-Path $stage 'ComboStoreOptimizer.exe')
$appRoot = Join-Path $stage 'resources\app'
New-Item -ItemType Directory -Path $appRoot -Force | Out-Null
foreach ($file in @('c2x.ico','ComboUltra.pow','index.html','main.js','package.json','preload.js','renderer.js','styles.css','themes.js','tweaks.js','wintweaks.js','optimizer-ai.js','owner-auth.js')) {
    Copy-Item -LiteralPath (Join-Path $projectRoot $file) -Destination $appRoot
}
if ($env:COMBO_FREE_API_KEY) {
    @{ xingchi = $env:COMBO_FREE_API_KEY } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $appRoot 'credentials.bundle.json') -Encoding UTF8
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$payload = Join-Path $buildRoot 'payload.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $payload, [IO.Compression.CompressionLevel]::Fastest, $false)
$launcher = Join-Path $buildRoot 'Launcher.cs'
[IO.File]::WriteAllText($launcher, [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Launcher.cs')).Replace('__VERSION__', $version))
$exe = Join-Path $OutputDirectory "ComboStoreOptimizer-v$version-win-x64.exe"
& 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe' /nologo /target:winexe /optimize+ /platform:x64 "/win32icon:$projectRoot\c2x.ico" "/resource:$payload,payload.zip" /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /reference:System.Windows.Forms.dll "/out:$exe" $launcher
if ($LASTEXITCODE -ne 0) { throw 'Launcher compilation failed.' }
$sha = [System.Security.Cryptography.SHA256]::Create()
$stream = [System.IO.File]::OpenRead($exe)
try { $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
finally { $stream.Dispose(); $sha.Dispose() }
[IO.File]::WriteAllText((Join-Path $OutputDirectory 'Optimizer-SHA256SUMS.txt'), "$hash  $([IO.Path]::GetFileName($exe))`n", [Text.Encoding]::ASCII)
Write-Output "Build: $exe"
Write-Output "SHA256: $hash"
Write-Output "Runtime stage: $stage"
