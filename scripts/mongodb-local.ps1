param(
  [ValidateSet("start", "status", "stop")]
  [string]$Action = "start"
)

$ErrorActionPreference = "Stop"

$mongod = (Get-Command mongod -ErrorAction Stop).Source
$mongosh = (Get-Command mongosh -ErrorAction Stop).Source
$versionOutput = & $mongod --version 2>&1
if (($versionOutput -join "`n") -notmatch "db version v9\.0\.9") {
  throw "BugTrack requires MongoDB Server 9.0.9; found: $($versionOutput | Select-Object -First 1)"
}

$dataRoot = Join-Path $env:LOCALAPPDATA "BugTrack\MongoDB\9.0.9-rs0"
$dataPath = Join-Path $dataRoot "data"
$logPath = Join-Path $dataRoot "mongod.log"
$pidPath = Join-Path $dataRoot "mongod.pid"
$port = 27018

function Get-ReplicaSetHello {
  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  $output = & $mongosh --quiet --host 127.0.0.1 --port $port --eval 'print(JSON.stringify(db.adminCommand({ hello: 1 })))' 2>&1
  $exitCode = $LASTEXITCODE
  $ErrorActionPreference = $previousPreference
  if ($exitCode -ne 0) {
    $script:lastMongoOutput = $output -join "`n"
    return $null
  }

  return ($output -join "`n" | ConvertFrom-Json)
}

function Write-ReplicaSetStatus {
  $hello = Get-ReplicaSetHello
  if ($null -eq $hello) {
    throw "BugTrack MongoDB is not responding on 127.0.0.1:$port. $script:lastMongoOutput"
  }
  if ($hello.setName -ne "rs0") {
    throw "MongoDB on 127.0.0.1:$port is not the expected rs0 replica set."
  }

  $hello | Select-Object setName, isWritablePrimary, me, hosts, maxWireVersion | Format-List
}

switch ($Action) {
  "status" {
    Write-ReplicaSetStatus
  }
  "stop" {
    if (-not (Test-Path -LiteralPath $pidPath)) {
      throw "No BugTrack MongoDB PID file exists at $pidPath; refusing to stop an unmanaged process."
    }

    $mongoPid = [int](Get-Content -LiteralPath $pidPath -Raw)
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $mongoPid" -ErrorAction SilentlyContinue
    if ($null -eq $processInfo) {
      Remove-Item -LiteralPath $pidPath
      Write-Output "BugTrack MongoDB process $mongoPid was already stopped."
      break
    }
    if ($processInfo.ExecutablePath -ne $mongod -or $processInfo.CommandLine -notmatch [regex]::Escape($dataPath)) {
      throw "PID $mongoPid does not match the BugTrack MongoDB executable/data path; refusing to stop it."
    }

    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $shutdownOutput = & $mongosh --quiet --host 127.0.0.1 --port $port --eval 'db.getSiblingDB(''admin'').shutdownServer()' 2>&1
    $ErrorActionPreference = $previousPreference
    Wait-Process -Id $mongoPid -Timeout 20 -ErrorAction SilentlyContinue
    if (Get-Process -Id $mongoPid -ErrorAction SilentlyContinue) {
      throw "BugTrack MongoDB process $mongoPid did not shut down cleanly within 20 seconds. Output: $($shutdownOutput -join "`n")"
    }

    Remove-Item -LiteralPath $pidPath
    Write-Output "Stopped BugTrack MongoDB replica set on 127.0.0.1:$port."
  }
  "start" {
    $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($listener) {
      $hello = Get-ReplicaSetHello
      if ($null -eq $hello) {
        throw "Port $port is occupied but MongoDB did not respond. Refusing to start another process."
      }
      if ($hello.setName -eq "rs0" -and $hello.isWritablePrimary) {
        Write-ReplicaSetStatus
        Write-Output "BugTrack MongoDB is already running."
        break
      }
      if ($hello.setName -ne "rs0" -and (-not $hello.isreplicaset -or $hello.info -ne "Does not have a valid replica set config")) {
        throw "Port $port is occupied by a MongoDB instance that is not BugTrack's uninitialized rs0; refusing to alter it."
      }
    } else {
      New-Item -ItemType Directory -Path $dataPath -Force | Out-Null
      $arguments = '--dbpath "{0}" --port {1} --bind_ip 127.0.0.1 --replSet rs0 --logpath "{2}" --logappend' -f $dataPath, $port, $logPath
      $process = Start-Process -FilePath $mongod -ArgumentList $arguments -PassThru -WindowStyle Hidden
      Set-Content -LiteralPath $pidPath -Value $process.Id -Encoding Ascii

      $hello = $null
      for ($attempt = 0; $attempt -lt 30; $attempt++) {
        $hello = Get-ReplicaSetHello
        if ($null -ne $hello) {
          break
        }
        Start-Sleep -Seconds 1
      }
      if ($null -eq $hello) {
        throw "MongoDB did not start on 127.0.0.1:$port within 30 seconds. Last output: $script:lastMongoOutput Log: $logPath"
      }
    }

    if ($hello.setName -ne "rs0") {
      $initCode = 'print(JSON.stringify(rs.initiate({ _id: ''rs0'', members: [{ _id: 0, host: ''127.0.0.1:27018'' }] })))'
      $initOutput = & $mongosh --quiet --host 127.0.0.1 --port $port --eval $initCode 2>&1
      if ($LASTEXITCODE -ne 0) {
        throw "MongoDB replica set initialization failed: $($initOutput -join "`n")"
      }
    }

    $isPrimary = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
      $hello = Get-ReplicaSetHello
      if ($null -ne $hello -and $hello.setName -eq "rs0" -and $hello.isWritablePrimary) {
        $isPrimary = $true
        break
      }
      Start-Sleep -Seconds 1
    }
    if (-not $isPrimary) {
      throw "MongoDB rs0 did not become primary within 30 seconds. Log: $logPath"
    }

    Write-ReplicaSetStatus
    Write-Output "Started isolated BugTrack MongoDB 9.0.9; existing standalone service/data on port 27017 was not changed."
  }
}
