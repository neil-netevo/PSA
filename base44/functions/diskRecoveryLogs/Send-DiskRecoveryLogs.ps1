<#
  Send-DiskRecoveryLogs.ps1  -  Netevo PSA: getting Disk Recovery logs into the PSA ticket.

  When the Disk Recovery USB stick is plugged into this PC, this script finds the stick's log
  folders and sends each finished session to the PSA:
    <TicketRef>_<yyyy-MM-dd>_<HHmm>_<Serial>.json   summary  (Ticket Ref = text before the first '_')
    <TicketRef>_<yyyy-MM-dd>_<HHmm>_<Serial>.md     full log (attached to the ticket note)
  The PSA adds a private note (status "DiskRecovery") to that ticket's Communications & Notes.
  NOTICKET sessions, name/summary mismatches and logs with no summary go to the PSA's
  Disk Recovery page to be matched by hand.

  Sent files (posted, or handed to the PSA for matching) move to a "Sent" folder beside them.
  Anything that fails stays where it is and is tried again next time.

  Usage (from an elevated PowerShell prompt, once):
    powershell -ExecutionPolicy Bypass -File .\Send-DiskRecoveryLogs.ps1 -Install
  That copies the script to C:\ProgramData\Netevo\DiskRecoveryUpload and adds a scheduled task
  that runs it whenever a USB drive is connected, at logon, and every 30 minutes.
  Run it by hand at any time with no switches; -Uninstall removes the task.
#>
[CmdletBinding()]
param(
  [switch]$Install,
  [switch]$Uninstall,
  [switch]$Quiet,          # no pop-up summary
  [int]$WaitSeconds = 0     # wait up to this long for the stick to appear (used by the plug-in trigger)
)

$PsaUrl   = '__PSA_UPLOAD_URL__'
$PsaToken = '__PSA_UPLOAD_TOKEN__'

# Folders on the stick that hold session files (relative to the stick's root).
$LogFolders = @('DiskRecovery\Logs', 'DiskRecovery\Logs\Outbox', 'Recovery\Logs\Outbox')
# A session whose summary still says "in-progress" is sent anyway once it's been untouched this long.
$StaleHours = 6

$TaskName   = 'Netevo Disk Recovery log upload'
$InstallDir = Join-Path $env:ProgramData 'Netevo\DiskRecoveryUpload'
$LogFile    = Join-Path $InstallDir 'upload.log'
$StateFile  = Join-Path $InstallDir 'last-failures.txt'

function Write-Log([string]$msg) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Write-Host $line
  try {
    if (-not (Test-Path $InstallDir)) { New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null }
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
  } catch { }
}

# ---------------------------------------------------------------- install / uninstall
if ($Install -or $Uninstall) {
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $admin) { Write-Host 'Run this from an elevated (Run as administrator) PowerShell prompt.' -ForegroundColor Red; exit 1 }
  if ($Uninstall) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Removed scheduled task '$TaskName'. Files in $InstallDir were left in place."
    exit 0
  }
  if ($PsaToken -like '__*') { Write-Host 'This copy has no upload token. Download the script from the PSA (Disk Recovery page).' -ForegroundColor Red; exit 1 }
  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
  $target = Join-Path $InstallDir 'Send-DiskRecoveryLogs.ps1'
  if ($PSCommandPath -ne $target) { Copy-Item -Path $PSCommandPath -Destination $target -Force }
  # Only administrators and SYSTEM can change the script (it holds the upload token).
  & icacls.exe $InstallDir /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null
  & icacls.exe $InstallDir /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null   # users may write the log file
  & icacls.exe $target /inheritance:r /grant:r '*S-1-5-32-544:F' '*S-1-5-18:F' '*S-1-5-32-545:RX' | Out-Null

  $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $argsPlug = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File &quot;$target&quot; -WaitSeconds 60"
  $xml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Sends Disk Recovery USB session logs to the Netevo PSA ticket when the stick is plugged in.</Description></RegistrationInfo>
  <Triggers>
    <EventTrigger>
      <Enabled>true</Enabled>
      <Delay>PT10S</Delay>
      <Subscription>&lt;QueryList&gt;&lt;Query Id="0" Path="Microsoft-Windows-Partition/Diagnostic"&gt;&lt;Select Path="Microsoft-Windows-Partition/Diagnostic"&gt;*[System[(EventID=1006)]]&lt;/Select&gt;&lt;/Query&gt;&lt;/QueryList&gt;</Subscription>
    </EventTrigger>
    <LogonTrigger><Enabled>true</Enabled><UserId>$user</UserId><Delay>PT1M</Delay></LogonTrigger>
    <TimeTrigger>
      <Enabled>true</Enabled>
      <StartBoundary>2026-01-01T00:00:00</StartBoundary>
      <Repetition><Interval>PT30M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition>
    </TimeTrigger>
  </Triggers>
  <Principals><Principal id="Author"><UserId>$user</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <ExecutionTimeLimit>PT30M</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author"><Exec><Command>$ps</Command><Arguments>$argsPlug</Arguments></Exec></Actions>
</Task>
"@
  Register-ScheduledTask -TaskName $TaskName -Xml $xml -Force | Out-Null
  Write-Host "Installed. Scheduled task '$TaskName' runs $target for $user when a USB drive is connected, at logon and every 30 minutes." -ForegroundColor Green
  Write-Host "Activity is logged to $LogFile"
  exit 0
}

# ---------------------------------------------------------------- send
if ($PsaToken -like '__*' -or $PsaUrl -like '__*') { Write-Log 'No PSA address/token in this copy of the script. Download it from the PSA.'; exit 1 }

function Find-LogFolders {
  $found = @()
  foreach ($d in [System.IO.DriveInfo]::GetDrives()) {
    if (-not $d.IsReady) { continue }
    $root = $d.RootDirectory.FullName
    # Only the recovery stick: it has a DiskRecovery folder at its root.
    if (-not (Test-Path -LiteralPath (Join-Path $root 'DiskRecovery'))) { continue }
    foreach ($rel in $LogFolders) {
      $p = Join-Path $root $rel
      if (Test-Path -LiteralPath $p -PathType Container) { $found += $p }
    }
  }
  return $found
}

$folders = @(Find-LogFolders)
$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ($folders.Count -eq 0 -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 5; $folders = @(Find-LogFolders) }
if ($folders.Count -eq 0) { exit 0 }   # stick not plugged in: nothing to do

Add-Type -AssemblyName System.Net.Http
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$http = New-Object System.Net.Http.HttpClient
$http.Timeout = [TimeSpan]::FromMinutes(5)
$http.DefaultRequestHeaders.Add('x-diskrecovery-token', $PsaToken)

function Send-Session([string]$base, [IO.FileInfo]$log, [IO.FileInfo]$summary, [bool]$stale) {
  $form = New-Object System.Net.Http.MultipartFormDataContent
  $form.Add((New-Object System.Net.Http.StringContent -ArgumentList ([string]$base)), 'base_name')
  $form.Add((New-Object System.Net.Http.StringContent -ArgumentList ([string]"$env:COMPUTERNAME")), 'computer')
  if ($stale) { $form.Add((New-Object System.Net.Http.StringContent -ArgumentList '1'), 'stale') }
  $streams = @()
  try {
    $s = [IO.File]::OpenRead($log.FullName); $streams += $s
    $c = New-Object System.Net.Http.StreamContent($s)
    $c.Headers.ContentType = [Net.Http.Headers.MediaTypeHeaderValue]::Parse('text/markdown')
    $form.Add($c, 'log', $log.Name)
    if ($summary) {
      $s2 = [IO.File]::OpenRead($summary.FullName); $streams += $s2
      $c2 = New-Object System.Net.Http.StreamContent($s2)
      $c2.Headers.ContentType = [Net.Http.Headers.MediaTypeHeaderValue]::Parse('application/json')
      $form.Add($c2, 'summary', $summary.Name)
    }
    $resp = $http.PostAsync($PsaUrl, $form).GetAwaiter().GetResult()
    $text = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    $json = $null; try { $json = $text | ConvertFrom-Json } catch { }
    return [pscustomobject]@{ Status = [int]$resp.StatusCode; Ok = ($resp.IsSuccessStatusCode -and $json -and $json.ok); Body = $json; Raw = $text }
  } finally {
    foreach ($x in $streams) { $x.Dispose() }
    $form.Dispose()
  }
}

function Move-ToSent([IO.FileInfo]$file) {
  $sent = Join-Path $file.DirectoryName 'Sent'
  if (-not (Test-Path -LiteralPath $sent)) { New-Item -ItemType Directory -Path $sent -Force | Out-Null }
  $dest = Join-Path $sent $file.Name
  $n = 1
  while (Test-Path -LiteralPath $dest) { $dest = Join-Path $sent ('{0} ({1}){2}' -f $file.BaseName, $n, $file.Extension); $n++ }
  Move-Item -LiteralPath $file.FullName -Destination $dest
}

$posted = @(); $toMatch = @(); $failed = @(); $waiting = @()
foreach ($folder in $folders) {
  $files = Get-ChildItem -LiteralPath $folder -File | Where-Object { $_.Extension -in '.json', '.md' }
  $groups = $files | Group-Object { $_.BaseName }
  foreach ($g in $groups) {
    $base = $g.Name
    $summary = $g.Group | Where-Object { $_.Extension -eq '.json' } | Select-Object -First 1
    $log = $g.Group | Where-Object { $_.Extension -eq '.md' } | Select-Object -First 1
    if (-not $log) { $waiting += "$base (summary but no .md log yet)"; continue }

    $stale = $false
    if ($summary) {
      $status = ''
      try { $status = [string](Get-Content -LiteralPath $summary.FullName -Raw -Encoding UTF8 | ConvertFrom-Json).status } catch { }
      if ($status -eq 'in-progress') {
        $newest = @($summary.LastWriteTime, $log.LastWriteTime) | Sort-Object -Descending | Select-Object -First 1
        if ($newest -gt (Get-Date).AddHours(-$StaleHours)) { $waiting += "$base (session still in progress)"; continue }
        $stale = $true
      }
    }

    try {
      $r = Send-Session $base $log $summary $stale
    } catch {
      $failed += "$base : $($_.Exception.GetBaseException().Message)"; Write-Log "FAILED  $base : $($_.Exception.GetBaseException().Message)"; continue
    }
    if (-not $r.Ok) {
      if ($r.Status -eq 409 -and $r.Body.retry) { $waiting += "$base (PSA says still in progress)"; continue }
      $why = if ($r.Body.error) { $r.Body.error } else { "HTTP $($r.Status) $($r.Raw)" }
      $failed += "$base : $why"; Write-Log "FAILED  $base : $why"; continue
    }
    try {
      Move-ToSent $log
      if ($summary) { Move-ToSent $summary }
    } catch {
      # The PSA has it (a re-send is recognised as a duplicate), so this only means it's sent again next time.
      Write-Log "SENT but could not move to Sent: $base : $($_.Exception.Message)"
    }
    if ($r.Body.state -eq 'posted') {
      $posted += "$base -> ticket $($r.Body.ticket_number)"; Write-Log "POSTED  $base -> ticket $($r.Body.ticket_number)$(if ($r.Body.duplicate) { ' (already received earlier)' })"
    } else {
      $why = if ($r.Body.reason) { $r.Body.reason } else { 'needs matching' }
      $toMatch += "$base : $why"; Write-Log "MATCH   $base : $why"
    }
  }
}
$http.Dispose()

foreach ($w in $waiting) { Write-Log "SKIPPED $w" }

# Pop-up summary: whenever something was sent, or when the set of failures has changed.
$failKey = ($failed | Sort-Object) -join "`n"
$prevKey = ''; try { if (Test-Path $StateFile) { $prevKey = (Get-Content -LiteralPath $StateFile -Raw).Trim() } } catch { }
try { Set-Content -LiteralPath $StateFile -Value $failKey -Encoding UTF8 } catch { }
$show = ($posted.Count + $toMatch.Count) -gt 0 -or ($failed.Count -gt 0 -and $failKey.Trim() -ne $prevKey)
if ($show -and -not $Quiet) {
  $nl = [Environment]::NewLine
  $msg = ''
  if ($posted.Count)  { $msg += "Added to tickets ($($posted.Count)):$nl  " + ($posted -join "$nl  ") + "$nl$nl" }
  if ($toMatch.Count) { $msg += "Need matching by hand in the PSA, Disk Recovery page ($($toMatch.Count)):$nl  " + ($toMatch -join "$nl  ") + "$nl$nl" }
  if ($failed.Count)  { $msg += "Not sent, will retry next time ($($failed.Count)):$nl  " + ($failed -join "$nl  ") + "$nl$nl" }
  if ($waiting.Count) { $msg += "Left on the stick ($($waiting.Count)):$nl  " + ($waiting -join "$nl  ") }
  try { (New-Object -ComObject WScript.Shell).Popup($msg.Trim(), 120, 'Disk Recovery logs to PSA', $(if ($failed.Count) { 48 } else { 64 })) | Out-Null } catch { }
}
if ($failed.Count) { exit 2 } else { exit 0 }
