param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [string]$Report = '.ui-verify/final-installation.json'
)

$ErrorActionPreference = 'Stop'
$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$acceptanceRoot = Join-Path $env:LOCALAPPDATA ('Temp\opencode\bisheng-installed-ui-' + [guid]::NewGuid().ToString('N'))
# Keep the script ASCII so Windows PowerShell 5 does not decode UTF-8 as ANSI.
$unicodeDirectoryName = -join @([char]0x81EA, [char]0x5B9A, [char]0x4E49, [char]0x5B89, [char]0x88C5, ' Application')
$installDirectory = Join-Path $acceptanceRoot $unicodeDirectoryName
$secondDirectory = Join-Path $acceptanceRoot 'Second installation'
$profile = Join-Path $acceptanceRoot 'profile'
New-Item -ItemType Directory -Path $acceptanceRoot, $profile | Out-Null
$checks = @()
$verdict = 'FAIL'

function Invoke-AcceptanceInstaller([string]$directory) {
  # NSIS /D must be last and unquoted even when it contains spaces.
  $process = Start-Process -FilePath $installerPath -ArgumentList "/S /currentuser /D=$directory" -PassThru
  try {
    $deadline = (Get-Date).AddMinutes(8)
    while (-not $process.HasExited) {
      if ((Get-Date) -ge $deadline) { throw "Installer timed out; PID $($process.Id)" }
      Start-Sleep -Milliseconds 500
      $process.Refresh()
    }
    return $process.ExitCode
  } catch {
    if (-not $process.HasExited) { taskkill.exe /PID $process.Id /T /F | Out-Null }
    throw
  }
}

try {
  if ((Invoke-AcceptanceInstaller $installDirectory) -ne 0) { throw 'Fresh custom-directory install failed' }
  $executable = Join-Path $installDirectory 'LUOKUI-AI.exe'
  if (-not (Test-Path -LiteralPath $executable)) { throw 'Installed executable is missing' }
  $asar = Join-Path $installDirectory 'resources\app.asar'
  $digest = (Get-FileHash -LiteralPath $asar -Algorithm SHA256).Hash
  $checks += 'fresh install: custom Unicode directory with spaces'
  $marker = Join-Path $profile 'preserve-during-upgrade.txt'
  Set-Content -LiteralPath $marker -Value 'keep-isolated-profile'

  # Refuse promotion while the old executable cannot be renamed; the old app survives.
  $lockedExecutable = [System.IO.File]::Open($executable, 'Open', 'Read', 'Read')
  try { $blockedExit = Invoke-AcceptanceInstaller $installDirectory } finally { $lockedExecutable.Dispose() }
  if ($blockedExit -eq 0) { throw 'Occupied-destination upgrade incorrectly succeeded' }
  if (-not (Test-Path -LiteralPath $executable)) { throw 'Occupied upgrade removed the old executable' }
  if ((Get-FileHash -LiteralPath $asar -Algorithm SHA256).Hash -ne $digest) { throw 'Occupied upgrade changed the old application' }
  if (@(Get-ChildItem -LiteralPath $acceptanceRoot -Directory | Where-Object { $_.Name -like '*.new-*' }).Count) { throw 'Occupied upgrade left a staging directory' }
  $checks += 'occupied-destination rollback preserves prior executable and ASAR'

  if ((Invoke-AcceptanceInstaller $installDirectory) -ne 0) { throw 'Same-directory reinstall failed' }
  if ((Get-FileHash -LiteralPath $asar -Algorithm SHA256).Hash -ne $digest) { throw 'Reinstall changed the packaged ASAR' }
  if ((Get-Content -LiteralPath $marker -Raw).Trim() -ne 'keep-isolated-profile') { throw 'Reinstall changed isolated Profile marker' }
  $checks += 'same-directory reinstall preserves application bytes and isolated Profile'

  if ((Invoke-AcceptanceInstaller $secondDirectory) -ne 0) { throw 'Second-directory installation failed' }
  if (-not (Test-Path -LiteralPath $executable)) { throw 'Second-directory install removed first installation' }
  if ((Get-FileHash -LiteralPath (Join-Path $secondDirectory 'resources\app.asar') -Algorithm SHA256).Hash -ne $digest) { throw 'Second installation payload differs' }
  $checks += 'second custom directory leaves first installation intact'
  $verdict = 'PASS'
} finally {
  $result = [ordered]@{ verdict = $verdict; installer = $installerPath; root = $acceptanceRoot; executable = $executable;
    installDirectory = $installDirectory; secondDirectory = $secondDirectory; profile = $profile; checks = $checks;
    installerSha256 = (Get-FileHash -LiteralPath $installerPath -Algorithm SHA256).Hash; asarSha256 = $digest }
  $result | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $Report -Encoding UTF8
}
Write-Output ($result | ConvertTo-Json -Compress -Depth 6)
