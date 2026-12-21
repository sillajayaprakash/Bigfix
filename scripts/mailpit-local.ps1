param(
  [ValidateSet("start", "status", "stop")]
  [string]$Action = "start"
)

$ErrorActionPreference = "Stop"

$version = "1.35.1"
$executablePath = Join-Path $env:LOCALAPPDATA "BugTrack\Tools\Mailpit\$version\mailpit.exe"
$dataPath = Join-Path $env:LOCALAPPDATA "BugTrack\Mailpit"
$databasePath = Join-Path $dataPath "messages.db"
$logPath = Join-Path $dataPath "mailpit.log"
$pidPath = Join-Path $dataPath "mailpit.pid"
$httpPort = 8025
$smtpPort = 1025

function Get-PortListeners([int]$Port) {
  return @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Get-ManagedProcess {
  if (-not (Test-Path -LiteralPath $pidPath)) {
    return $null
  }

  $pidText = (Get-Content -LiteralPath $pidPath -Raw).Trim()
  $mailpitPid = 0
  if (-not [int]::TryParse($pidText, [ref]$mailpitPid) -or $mailpitPid -le 0) {
    throw "The BugTrack Mailpit PID file is invalid: $pidPath"
  }

  $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $mailpitPid" -ErrorAction SilentlyContinue
  if ($null -eq $processInfo) {
    Remove-Item -LiteralPath $pidPath -Force
    return $null
  }

  if (
    -not [string]::Equals($processInfo.ExecutablePath, $executablePath, [StringComparison]::OrdinalIgnoreCase) -or
    $processInfo.CommandLine -notmatch [regex]::Escape("--listen 127.0.0.1:$httpPort") -or
    $processInfo.CommandLine -notmatch [regex]::Escape("--smtp 127.0.0.1:$smtpPort")
  ) {
    throw "PID $mailpitPid does not match the BugTrack Mailpit executable and loopback arguments; refusing to manage it."
  }

  return $processInfo
}

function Assert-LoopbackListener([int]$Port, [int]$ProcessId) {
  $listeners = @(Get-PortListeners $Port)
  if (
    $listeners.Count -ne 1 -or
    $listeners[0].LocalAddress -ne "127.0.0.1" -or
    $listeners[0].OwningProcess -ne $ProcessId
  ) {
    throw "Expected exactly one listener owned by Mailpit PID $ProcessId at 127.0.0.1:$Port."
  }
}

function Write-MailpitStatus([int]$ProcessId) {
  Assert-LoopbackListener $httpPort $ProcessId
  Assert-LoopbackListener $smtpPort $ProcessId

  $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$httpPort/" -TimeoutSec 5
  if ($response.StatusCode -ne 200) {
    throw "Mailpit UI health check returned HTTP $($response.StatusCode)."
  }

  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $client.Connect("127.0.0.1", $smtpPort)
  } finally {
    $client.Dispose()
  }

  Write-Output "Mailpit $version is running as PID $ProcessId."
  Write-Output "UI/API: http://127.0.0.1:$httpPort"
  Write-Output "SMTP:   127.0.0.1:$smtpPort"
  Write-Output "Both listeners are bound to 127.0.0.1 only."
}

function Remove-CaptureDatabase {
  foreach ($file in @($databasePath, "$databasePath-shm", "$databasePath-wal")) {
    if (Test-Path -LiteralPath $file) {
      Remove-Item -LiteralPath $file -Force
    }
  }
}

switch ($Action) {
  "status" {
    $processInfo = Get-ManagedProcess
    if ($null -eq $processInfo) {
      $listeners = @(Get-PortListeners $httpPort) + @(Get-PortListeners $smtpPort)
      if ($listeners.Count -gt 0) {
        throw "Mailpit is not managed by BugTrack, but one or more Mailpit ports are occupied; refusing to identify or stop another process."
      }
      Write-Output "BugTrack Mailpit is stopped."
      break
    }

    Write-MailpitStatus ([int]$processInfo.ProcessId)
  }
  "start" {
    if (-not (Test-Path -LiteralPath $executablePath)) {
      throw "Mailpit $version is not installed at $executablePath. Run 'corepack pnpm mailpit:install' first."
    }

    $versionOutput = (& $executablePath version 2>&1) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $versionOutput -notmatch "\bv$([regex]::Escape($version))\b") {
      throw "Expected Mailpit $version at $executablePath."
    }

    $managedProcess = Get-ManagedProcess
    if ($null -ne $managedProcess) {
      Write-MailpitStatus ([int]$managedProcess.ProcessId)
      Write-Output "BugTrack Mailpit was already running."
      break
    }

    foreach ($port in @($httpPort, $smtpPort)) {
      $listeners = @(Get-PortListeners $port)
      if ($listeners.Count -gt 0) {
        throw "Port $port is occupied by PID $($listeners[0].OwningProcess); refusing to stop or replace it."
      }
    }

    New-Item -ItemType Directory -Path $dataPath -Force | Out-Null
    $arguments = '--listen 127.0.0.1:{0} --smtp 127.0.0.1:{1} --database "{2}" --disable-version-check --log-file "{3}"' -f $httpPort, $smtpPort, $databasePath, $logPath
    $process = Start-Process -FilePath $executablePath -ArgumentList $arguments -PassThru -WindowStyle Hidden
    Set-Content -LiteralPath $pidPath -Value $process.Id -Encoding Ascii

    $ready = $false
    for ($attempt = 0; $attempt -lt 120; $attempt++) {
      if (-not (Get-Process -Id $process.Id -ErrorAction SilentlyContinue)) {
        throw "Mailpit exited during startup. Check its local log at $logPath."
      }

      $httpListeners = @(Get-PortListeners $httpPort)
      $smtpListeners = @(Get-PortListeners $smtpPort)
      if ($httpListeners.Count -gt 0 -and $smtpListeners.Count -gt 0) {
        $ready = $true
        break
      }
      Start-Sleep -Milliseconds 500
    }

    if (-not $ready) {
      Stop-Process -Id $process.Id
      Wait-Process -Id $process.Id -Timeout 15 -ErrorAction SilentlyContinue
      Remove-Item -LiteralPath $pidPath -Force
      throw "Mailpit did not open both loopback ports within 60 seconds. Check its local log at $logPath."
    }

    try {
      Write-MailpitStatus $process.Id
    } catch {
      if (Get-Process -Id $process.Id -ErrorAction SilentlyContinue) {
        Stop-Process -Id $process.Id
        Wait-Process -Id $process.Id -Timeout 15 -ErrorAction SilentlyContinue
      }
      if (Test-Path -LiteralPath $pidPath) {
        Remove-Item -LiteralPath $pidPath -Force
      }
      throw
    }
  }
  "stop" {
    $processInfo = Get-ManagedProcess
    if ($null -eq $processInfo) {
      $listeners = @(Get-PortListeners $httpPort) + @(Get-PortListeners $smtpPort)
      if ($listeners.Count -gt 0) {
        throw "Mailpit is not managed by BugTrack, but one or more Mailpit ports are occupied; refusing to stop another process."
      }
      Remove-CaptureDatabase
      Write-Output "BugTrack Mailpit is already stopped; its local captured-message database is cleared."
      break
    }

    $mailpitPid = [int]$processInfo.ProcessId
    Stop-Process -Id $mailpitPid
    Wait-Process -Id $mailpitPid -Timeout 30 -ErrorAction SilentlyContinue
    $remainingProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $mailpitPid" -ErrorAction SilentlyContinue
    if ($remainingProcess) {
      throw "Mailpit PID $mailpitPid did not stop within 30 seconds."
    }

    Remove-Item -LiteralPath $pidPath -Force
    foreach ($port in @($httpPort, $smtpPort)) {
      if (@(Get-PortListeners $port).Count -gt 0) {
        throw "A listener remains on port $port after stopping BugTrack Mailpit."
      }
    }

    Remove-CaptureDatabase
    Write-Output "Stopped BugTrack Mailpit and cleared its local captured-message database."
  }
}
