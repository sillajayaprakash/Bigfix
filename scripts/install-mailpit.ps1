$ErrorActionPreference = "Stop"

$version = "1.35.1"
$archiveUrl = "https://github.com/axllent/mailpit/releases/download/v$version/mailpit-windows-amd64.zip"
$expectedSha256 = "9d2c3cff5066130b4ec441a6d4e8bc53bc291ad9eaaab640ae120f912d708d27"
$installPath = Join-Path $env:LOCALAPPDATA "BugTrack\Tools\Mailpit\$version"
$executablePath = Join-Path $installPath "mailpit.exe"
$processes = @(
  Get-CimInstance Win32_Process -Filter "Name = 'mailpit.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -eq $executablePath }
)

if ($processes.Count -gt 0) {
  throw "Stop the BugTrack Mailpit instance before installing or replacing $executablePath."
}

$temporaryRoot = Join-Path $env:TEMP ("bugtrack-mailpit-" + [guid]::NewGuid().ToString("N"))
$archivePath = Join-Path $temporaryRoot "mailpit.zip"
$extractPath = Join-Path $temporaryRoot "extract"

try {
  New-Item -ItemType Directory -Path $extractPath -Force | Out-Null
  & curl.exe -L --fail --silent --show-error --output $archivePath $archiveUrl
  if ($LASTEXITCODE -ne 0) {
    throw "Downloading the official Mailpit release failed."
  }

  $actualSha256 = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualSha256 -ne $expectedSha256) {
    throw "Mailpit archive SHA-256 mismatch; refusing to install."
  }

  Expand-Archive -LiteralPath $archivePath -DestinationPath $extractPath
  $binaries = @(Get-ChildItem -LiteralPath $extractPath -Filter "mailpit.exe" -File -Recurse)
  if ($binaries.Count -ne 1) {
    throw "Expected one mailpit.exe in the verified archive; found $($binaries.Count)."
  }

  New-Item -ItemType Directory -Path $installPath -Force | Out-Null
  Copy-Item -LiteralPath $binaries[0].FullName -Destination $executablePath -Force
  $versionOutput = (& $executablePath version 2>&1) -join "`n"
  if ($LASTEXITCODE -ne 0 -or $versionOutput -notmatch "\bv$([regex]::Escape($version))\b") {
    throw "Installed Mailpit did not report the expected version $version."
  }

  Write-Output "Installed Mailpit $version at $executablePath"
  Write-Output "Verified archive SHA-256: $actualSha256"
} finally {
  if (Test-Path -LiteralPath $temporaryRoot) {
    Remove-Item -LiteralPath $temporaryRoot -Recurse -Force
  }
}
