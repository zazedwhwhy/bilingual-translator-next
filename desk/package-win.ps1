param([string]$ElectronDist)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not $ElectronDist) {
  $ElectronDist = Join-Path $PSScriptRoot 'node_modules/electron/dist'
  if (-not (Test-Path -LiteralPath (Join-Path $ElectronDist 'electron.exe'))) {
    node (Join-Path $PSScriptRoot 'node_modules/electron/install.js')
    if ($LASTEXITCODE -ne 0) { throw "Failed to install the Windows Electron runtime" }
  }
}
$runtimeVersion = (Get-Content -Raw -LiteralPath (Join-Path $ElectronDist 'version')).Trim()
if ($runtimeVersion -ne '42.11.18') { throw "Expected Electron 42.11.18, got $runtimeVersion" }
$dist = Join-Path $repo 'dist'
$version = (Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'package.json') | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+([.-][a-zA-Z0-9.-]+)?$') { throw 'Invalid Folio version' }
$name = "Folio-Learn-$version-win-x64"
$out = Join-Path $dist $name
# Stage in a fresh folder so stale files can never enter the portable build.
$stage = Join-Path $dist ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item -Path (Join-Path $ElectronDist '*') -Destination $stage -Recurse
Rename-Item -LiteralPath (Join-Path $stage 'electron.exe') -NewName 'Folio.exe'
node (Join-Path $PSScriptRoot 'package-win-icon.mjs') (Join-Path $stage 'Folio.exe')
if ($LASTEXITCODE -ne 0) { throw 'Failed to apply the Folio executable icon' }
$defaultApp = Join-Path $stage 'resources/default_app.asar'
if (Test-Path -LiteralPath $defaultApp) { Remove-Item -LiteralPath $defaultApp }
node (Join-Path $PSScriptRoot 'build.mjs') (Join-Path $stage 'resources/app')
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
Copy-Item -LiteralPath (Join-Path $repo 'LICENSE') -Destination (Join-Path $stage 'LICENSE-Folio.txt')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.zh-CN.md') -Destination $stage
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination $stage
if (Test-Path -LiteralPath $out) {
  $previous = $name + '-previous-' + [guid]::NewGuid().ToString()
  Rename-Item -LiteralPath $out -NewName $previous
}
# Windows may briefly hold handles to a newly copied executable and its parent.
for ($attempt = 1; $attempt -le 6; $attempt++) {
  try {
    Rename-Item -LiteralPath $stage -NewName $name
    break
  } catch {
    $win32 = $_.Exception.HResult -band 0xffff
    if ($attempt -eq 6 -or $win32 -notin @(5, 32, 33) -or (Test-Path -LiteralPath $out)) { throw }
    Start-Sleep -Milliseconds 800
  }
}
$zip = Join-Path $dist ($name + '.zip')
tar.exe -a -cf $zip -C $dist $name
if ($LASTEXITCODE -ne 0) { throw 'Archive failed' }
$stream = [IO.File]::OpenRead($zip)
$sha256 = [Security.Cryptography.SHA256]::Create()
try {
  $digest = [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
  Write-Output "$digest  $zip"
} finally {
  $stream.Dispose()
  $sha256.Dispose()
}
