// One-click agent deployment: NetLock RMM + ThreatDown, without opening either console.
//
// The PSA makes a link per client (AgentDeployment). The public getAgentInstaller function
// turns that link into:
//   page   a landing page with one "Download installer" button
//   cmd    NetevoSetup.cmd: asks for admin rights, then runs the PowerShell below
//   ps1    the installer itself: NetLock (streamed through the PSA so NetLock's own installer
//          link, which never expires, stays secret) and ThreatDown (Microsoft-signed generic
//          MSI from ThreatDown's CDN + the site's account token). Reports back to the PSA.
//   netlock  the NetLock installer zip for the link's tenant + location
//   report   POST from the script: what got installed on which machine
//
// The staff function agentDeploy makes links, emails them, and pushes ThreatDown through
// NetLock to machines that already have the NetLock agent.

import { apiGet, apiGetAll } from './netlockApi.ts';
import { ensureTenantForClient } from './netlockPsa.ts';
import { planOf } from './servicePlans.ts';
import { legacyFunctions } from './legacyTools.ts';

/** ThreatDown's generic Windows MSIs (each redirects to the current signed build on cdn.mwbsys.com). */
export const THREATDOWN_MSI: Record<string, string> = {
  x64: 'https://ark.mwbsys.com/epa2.win.installer.x64/release',
  x86: 'https://ark.mwbsys.com/epa2.win.installer.x86/release',
  arm64: 'https://ark.mwbsys.com/epa2.win.installer.a64/release',
};

/** Arguments for NetLock_RMM_Agent_Installer.exe (its configuration is built into the exe). */
export const netlockInstallerArgs = () => (Deno.env.get('NETLOCK_INSTALLER_ARGS') ?? '--hidden --no-log').trim();

export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Public base address of getAgentInstaller (the portal host when there is one). */
export function installerBase(req?: Request): string {
  const env = (k: string) => (Deno.env.get(k) || '').trim().replace(/\/$/, '');
  let origin = env('AGENT_DEPLOY_URL') || env('PUBLIC_APP_URL');
  if (!origin) {
    const host = (Deno.env.get('PUBLIC_HOSTS') || '').split(',').map((s) => s.trim()).filter(Boolean)[0];
    origin = host ? `https://${host}` : (env('APP_URL') || req?.headers.get('origin') || '');
  }
  return `${origin}/functions/getAgentInstaller`;
}

export const linkUrls = (base: string, token: string) => {
  const u = (f?: string) => `${base}?t=${encodeURIComponent(token)}${f ? `&f=${f}` : ''}`;
  return {
    page: u(),
    // Printable "how to install" sheet for every device the link covers (doesn't count as a use).
    guide: u('guide'),
    cmd: u('cmd'),
    ps1: u('ps1'),
    // For technicians: paste into an admin PowerShell window, or use as an Intune / GPO / RMM command.
    oneLiner: `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; iex (irm '${u('ps1')}')"`,
    // The same as plain PowerShell, for an RMM's "run script" box (e.g. the old NetLock console's Run Command).
    script: `[Net.ServicePointManager]::SecurityProtocol = 'Tls12'\niex (irm '${u('ps1')}')`,
  };
};

/** Why a link can't be used any more, or '' when it can. */
export function linkProblem(d: any, ignoreUses = false): string {
  if (!d) return 'This installer link is not valid.';
  if (d.revoked) return 'This installer link has been switched off.';
  if (d.expires_at && Date.parse(d.expires_at) < Date.now()) return 'This installer link has expired.';
  if (!ignoreUses && Number(d.max_uses) > 0 && Number(d.use_count || 0) >= Number(d.max_uses)) return 'This installer link has already been used the maximum number of times.';
  return '';
}

// ------------------------------------------------------------------ NetLock

/** The managed (console-built) package for a tenant + location; the API can't build installers itself. */
export async function findNetlockPackage(tenantId: number, locationId?: number) {
  const pkgs = await apiGetAll(`/v1/agent-packages?tenantId=${tenantId}`);
  const managed = pkgs.filter((p: any) => p.managed && p.tenantId === tenantId);
  return managed.find((p: any) => locationId && p.locationId === locationId) || managed[0] || null;
}

/**
 * The client's NetLock tenant and location. If the tenant was deleted in NetLock since the PSA
 * linked it, a new one is made (with the service plan's policy) and the client is relinked.
 */
export async function ensureClientTenant(b: any, client: any, serviceId?: string) {
  const db = b.asServiceRole.entities;
  let policyName: string | undefined;
  if (serviceId) {
    const [svc] = await db.ClientService.filter({ id: serviceId }).catch(() => []);
    const [product] = svc ? await db.Product.filter({ id: svc.product_id }).catch(() => []) : [];
    if (product) policyName = planOf(product).netlock_policy || undefined;
  }
  const name = (client.company_name || `${client.first_name || ''} ${client.last_name || ''}`).trim() || undefined;
  return ensureTenantForClient(b, client, { name, policyName });
}

/** { url, sha512 } of the built installer zip, or an Error that says what's missing. */
export async function netlockInstaller(tenantId: number, locationId: number | undefined, arch: 'win-x64' | 'win-arm64') {
  const pkg = await findNetlockPackage(tenantId, locationId);
  if (!pkg) throw new Error('NetLock has not built an installer for this client yet (it does so a minute or two after a location is added). Try again shortly.');
  const r = await apiGet(`/v1/agent-packages/${pkg.id}/installer-url?architecture=${arch}`);
  if (!r?.url) throw new Error(`NetLock installer is not ready (${r?.status || 'unknown status'}).`);
  return { url: String(r.url), sha512: String(r.sha512 || ''), packageId: pkg.id };
}

/**
 * Authorizes NetLock devices waiting for approval whose name is one of `hostnames`
 * and that enrolled into `tenantId`. Returns the names it approved.
 */
export async function approvePending(tenantId: number, hostnames: string[]): Promise<string[]> {
  const want = new Set(hostnames.map((h) => h.toLowerCase().split('.')[0]).filter(Boolean));
  if (!want.size) return [];
  const { apiPost } = await import('./netlockApi.ts');
  const pending = await apiGetAll('/v1/enrollment/pending').catch(() => []);
  const done: string[] = [];
  for (const p of pending) {
    const name = String(p.deviceName ?? p.hostname ?? p.name ?? '').toLowerCase().split('.')[0];
    const tid = p.tenantId ?? p.tenant_id ?? p.tenant?.id;
    if (!want.has(name)) continue;
    if (tid != null && Number(tid) !== tenantId) continue; // never approve into another client
    try { await apiPost(`/v1/enrollment/${p.id}/approve`); done.push(name); }
    catch (e: any) { if (e?.status === 409) done.push(name); }
  }
  return done;
}

// ------------------------------------------------------------------ scripts

const psq = (s: string) => `'${String(s).replace(/'/g, "''")}'`; // PowerShell single-quoted literal

// ------------------------------------------------------------------ NetLock transfer
//
// Moving a PC from another NetLock server (ClickIT's old one) to ours. Both are NetLock, so the
// agents share service names and folders: our installer, run with its built-in server config,
// does a "clean" install, which stops and removes whatever NetLock agent is there and installs
// ours (NetLock Agent Installer, Program.cs: no arguments + embedded config → mode clean).
//
// The clean step kills NetLock_RMM_Agent_Comm.exe. When the script is pushed from the old
// server's console it runs under that agent, so the swap itself runs as a one-off SYSTEM
// scheduled task (this worker), which carries on whatever happens to the script that started it.
// The installer exits 0 even when it gives up, so success means: it printed "Installation
// finished." and the Comm Agent service is running as a new process.

const TRANSFER_WORKER = String.raw`$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$job = Get-Content -Path (Join-Path $dir 'job.json') -Raw | ConvertFrom-Json
$log = Join-Path $dir 'transfer.log'
function Log($m) { Add-Content -Path $log -Value ('{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $m) }
$err = ''; $code = ''; $out = Join-Path $dir 'installer-output.txt'
try {
  Log 'Running the NetLock installer (removes the old agent, then installs ours)'
  $argList = @("$($job.args)" -split ' ' | Where-Object { $_ })
  $p = if ($argList.Count) { Start-Process -FilePath $job.exe -ArgumentList $argList -Wait -PassThru -NoNewWindow -RedirectStandardOutput $out }
       else { Start-Process -FilePath $job.exe -Wait -PassThru -NoNewWindow -RedirectStandardOutput $out }
  $code = $p.ExitCode; Log "Installer exit code $code"
} catch { $err = "Could not run the NetLock installer: $($_.Exception.Message)"; Log $err }
$finished = (Test-Path $out) -and ((Get-Content -Path $out -Raw -ErrorAction SilentlyContinue) -match 'Installation finished\.')
$ok = $false
for ($i = 0; $i -lt 36 -and -not $ok; $i++) {
  $s = Get-CimInstance Win32_Service -Filter "Name='NetLock_RMM_Agent_Comm'" -ErrorAction SilentlyContinue
  if ($s -and $s.State -eq 'Running' -and [int]$s.ProcessId -ne [int]$job.oldPid) { $ok = $true } else { Start-Sleep -Seconds 5 }
}
$ok = $ok -and $finished
if (-not $ok -and -not $err) {
  $last = ''; if (Test-Path $out) { $last = ((Get-Content -Path $out -ErrorAction SilentlyContinue | Where-Object { $_ -match 'Error|Abort|KO' } | Select-Object -Last 2) -join ' / ') }
  $err = "NetLock transfer did not complete (installer finished: $finished, exit code $code). $last".Trim()
}
$state = if ($ok) { 'transferred' } else { 'failed' }
Log "Result: $state $err"
Set-Content -Path (Join-Path $dir 'status.txt') -Value $state
$body = [ordered]@{ stage = 'transferred'; hostname = $env:COMPUTERNAME; netlock = $state; errors = @(@($err) | Where-Object { $_ }) } | ConvertTo-Json -Compress
for ($i = 1; $i -le 5; $i++) { try { Invoke-RestMethod -Method Post -Uri $job.report -ContentType 'application/json' -Body $body -TimeoutSec 20 | Out-Null; break } catch { Start-Sleep -Seconds (10 * $i) } }
if ($ok) { Remove-Item -Path $job.exe -Force -ErrorAction SilentlyContinue }
Unregister-ScheduledTask -TaskName $job.task -Confirm:$false -ErrorAction SilentlyContinue
`;

// Runs inside windowsInstallScript (needs $NlArgs, $ReportUrl, $CheckUrl, $result).
const TRANSFER_FUNCTIONS = String.raw`
$TransferWorker = @'
${TRANSFER_WORKER}
'@

# Asks the PSA whether this PC is already connected to our NetLock (so a rerun changes nothing).
function Test-OnOurNetLock {
  $b = @{ hostname = $env:COMPUTERNAME; serial = $result.serial } | ConvertTo-Json -Compress
  $r = Invoke-RestMethod -Method Post -Uri $CheckUrl -ContentType 'application/json' -Body $b -TimeoutSec 30
  return [bool]$r.on_ours
}

# Hands the installer to a SYSTEM scheduled task and waits for its answer: transferred | failed | pending.
function Invoke-NetLockTransfer($exePath) {
  $dir = Join-Path $env:ProgramData 'Netevo NetLock Transfer'
  if (Test-Path $dir) { Remove-Item -Path $dir -Recurse -Force }
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  # Only SYSTEM and Administrators may write here: the task runs what is in this folder as SYSTEM.
  & icacls.exe $dir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
  $inst = Join-Path $dir 'NetLock_RMM_Agent_Installer.exe'
  Copy-Item -Path $exePath -Destination $inst -Force
  $task = 'Netevo NetLock transfer'
  $old = 0; try { $old = [int](Get-CimInstance Win32_Service -Filter "Name='NetLock_RMM_Agent_Comm'").ProcessId } catch {}
  [ordered]@{ exe = $inst; args = $NlArgs; report = $ReportUrl; task = $task; oldPid = $old } | ConvertTo-Json | Set-Content -Path (Join-Path $dir 'job.json') -Encoding UTF8
  Set-Content -Path (Join-Path $dir 'worker.ps1') -Value $TransferWorker -Encoding UTF8
  $act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $dir 'worker.ps1') + '"')
  $pri = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
  Register-ScheduledTask -TaskName $task -Action $act -Principal $pri -Settings $set -Force | Out-Null
  Start-ScheduledTask -TaskName $task
  $status = Join-Path $dir 'status.txt'
  for ($i = 0; $i -lt 150 -and -not (Test-Path $status); $i++) { Start-Sleep -Seconds 5 }
  if (Test-Path $status) { return (Get-Content -Path $status -Raw).Trim() }
  return 'pending'
}
`;

/** The installer the end user (or a technician) runs. Needs admin rights. */
export function windowsInstallScript(o: {
  clientName: string; companyName: string; links: { ps1: string; netlockX64?: string; netlockArm64?: string; report: string; check?: string };
  netlock: boolean; threatdownToken: string | null; netlockArgs: string;
  legacyIds?: string[]; legacyMode?: 'off' | 'check' | 'remove';
  transfer?: boolean;
}): string {
  const legacyMode = o.legacyIds?.length ? (o.legacyMode || 'off') : 'off';
  const transfer = !!(o.transfer && o.netlock && o.links.check);
  return `# ${o.companyName} - security agent installer for ${o.clientName.replace(/[\r\n]/g, ' ')}
# Installs: ${[o.netlock && (transfer ? 'NetLock RMM (moves the PC from another NetLock server)' : 'NetLock RMM'), o.threatdownToken && 'ThreatDown'].filter(Boolean).join(' + ')}. Safe to run again.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Company   = ${psq(o.companyName)}
$ReportUrl = ${psq(o.links.report)}
$DoNetLock = $${o.netlock ? 'true' : 'false'}
$TdToken   = ${psq(o.threatdownToken || '')}
$NlArgs    = ${psq(o.netlockArgs)}
$Transfer  = $${transfer ? 'true' : 'false'}
$CheckUrl  = ${psq(o.links.check || '')}
$NlUrl     = @{ 'x64' = ${psq(o.links.netlockX64 || '')}; 'arm64' = ${psq(o.links.netlockArm64 || '')} }
$TdMsi     = @{ 'x64' = ${psq(THREATDOWN_MSI.x64)}; 'x86' = ${psq(THREATDOWN_MSI.x86)}; 'arm64' = ${psq(THREATDOWN_MSI.arm64)} }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Say 'Please run this as an administrator (right-click, Run as administrator).' Red; exit 1
}

$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } elseif ([Environment]::Is64BitOperatingSystem) { 'x64' } else { 'x86' }
$serial = ''; try { $serial = (Get-CimInstance Win32_BIOS).SerialNumber } catch {}
$os = ''; try { $os = (Get-CimInstance Win32_OperatingSystem).Caption } catch {}
$result = [ordered]@{ hostname = $env:COMPUTERNAME; serial = "$serial".Trim(); os = $os; arch = $arch; user = $env:USERNAME; netlock = 'skipped'; threatdown = 'skipped'; errors = @(); legacy = @() }

function Report($stage) {
  $body = [ordered]@{ stage = $stage }; foreach ($k in $result.Keys) { $body[$k] = $result[$k] }
  try { Invoke-RestMethod -Method Post -Uri $ReportUrl -ContentType 'application/json' -Body ($body | ConvertTo-Json -Compress -Depth 5) -TimeoutSec 20 | Out-Null } catch {}
}
function Get-File($url, $path) {
  for ($i = 1; $i -le 3; $i++) {
    try { Invoke-WebRequest -Uri $url -OutFile $path -UseBasicParsing -TimeoutSec 600; return } catch { if ($i -eq 3) { if ($_.ErrorDetails.Message) { throw $_.ErrorDetails.Message } ; throw } ; Start-Sleep -Seconds (5 * $i) }
  }
}

# Installers saved next to this script (a USB package) are used instead of downloading.
$Here = $PSScriptRoot
function Get-Agent($name, $url, $path) {
  $local = if ($Here) { Join-Path $Here $name } else { '' }
  if ($local -and (Test-Path $local)) { Copy-Item -Path $local -Destination $path -Force } else { Get-File $url $path }
}

$work = Join-Path $env:TEMP ('agent-setup-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $work -Force | Out-Null
Say ''
Say "  $Company - ${transfer ? 'moving $($env:COMPUTERNAME) to our support' : 'installing security agents on $($env:COMPUTERNAME)'}" Cyan
Say '  This takes a few minutes. Please leave this window open.' Cyan
Say ''
Report 'started'

# ---------------- NetLock RMM
${transfer ? TRANSFER_FUNCTIONS : ''}
if ($DoNetLock) {
  try {
    $hasNl = [bool](Get-Service -Name 'NetLock*' -ErrorAction SilentlyContinue)
    if ($hasNl -and -not $Transfer) {
      $result.netlock = 'already_installed'; Say '[NetLock]    Already installed.' Green
    } elseif ($hasNl -and (Test-OnOurNetLock)) {
      $result.netlock = 'already_ours'; Say "[NetLock]    Already connected to $Company." Green
    } elseif ($arch -eq 'x86') {
      $result.netlock = 'unsupported_32bit'; Say '[NetLock]    32-bit Windows is not supported.' Yellow
    } else {
      Say '[NetLock]    Preparing...'
      $zip = Join-Path $work 'netlock.zip'
      Get-Agent "netlock-$arch.zip" $NlUrl[$arch] $zip
      Expand-Archive -Path $zip -DestinationPath (Join-Path $work 'netlock') -Force
      $exe = Get-ChildItem -Path (Join-Path $work 'netlock') -Filter '*.exe' -Recurse | Select-Object -First 1
      if (-not $exe) { throw 'The NetLock download did not contain an installer.' }
      if ($hasNl) {
        # Another NetLock server's agent is here: swap it for ours (see Invoke-NetLockTransfer).
        Say "[NetLock]    Moving this PC from the previous provider's NetLock to $Company (a few minutes)..."
        Say "[NetLock]    If you ran this from the old NetLock console, this window stops here: the old agent is"
        Say "             removed, so its shell closes. The move carries on by itself; check the PSA for the result."
        Report 'transferring'
        $t = Invoke-NetLockTransfer $exe.FullName
        if ($t -eq 'transferred') { $result.netlock = 'transferred'; Say '[NetLock]    Moved.' Green }
        elseif ($t -eq 'pending') { $result.netlock = 'transfer_pending'; Say '[NetLock]    Still working in the background; it reports back when done.' Yellow }
        else { $result.netlock = 'failed'; $result.errors += 'NetLock transfer failed (see C:\\ProgramData\\Netevo NetLock Transfer\\transfer.log)'; Say '[NetLock]    The move did not complete.' Red }
      } else {
      Say '[NetLock]    Installing...'
      $p = if ($NlArgs) { Start-Process -FilePath $exe.FullName -ArgumentList $NlArgs -Wait -PassThru -WindowStyle Hidden } else { Start-Process -FilePath $exe.FullName -Wait -PassThru -WindowStyle Hidden }
      $ok = $false
      for ($i = 0; $i -lt 24 -and -not $ok; $i++) { if (Get-Service -Name 'NetLock*' -ErrorAction SilentlyContinue) { $ok = $true } else { Start-Sleep -Seconds 5 } }
      if ($ok) { $result.netlock = 'installed'; Say '[NetLock]    Installed.' Green }
      else { $result.netlock = 'failed'; $result.errors += "NetLock installer exit code $($p.ExitCode), service not found"; Say "[NetLock]    Did not install (exit code $($p.ExitCode))." Red }
      }
    }
  } catch { $result.netlock = 'failed'; $result.errors += "NetLock: $($_.Exception.Message)"; Say "[NetLock]    Failed: $($_.Exception.Message)" Red }
}

${legacyMode === 'off' ? '' : `${legacyFunctions(o.legacyIds || [])}
# Remote and RMM tools go only once NetLock is running (so nobody loses access); old antivirus
# goes only when ThreatDown is going on straight after.
$LegacyMode = '${legacyMode}'
$nlRunning = [bool](Get-Service -Name 'NetLock*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' })
$keepRemote = if ($nlRunning) { '' } else { 'NetLock is not running on this PC, so remote tools were kept to avoid losing access' }
$tdComing = [bool]$TdToken -or [bool](Get-Service -Name 'MBEndpointAgent' -ErrorAction SilentlyContinue)
$keepAv = if ($tdComing) { '' } else { 'ThreatDown is not part of this install, so the old antivirus was kept' }
try { $result.legacy += @(Invoke-LegacyTools @('rmm', 'remote') $LegacyMode $keepRemote) } catch { $result.errors += "Old tools: $($_.Exception.Message)" }
try { $result.legacy += @(Invoke-LegacyTools @('av') $LegacyMode $keepAv) } catch { $result.errors += "Old antivirus: $($_.Exception.Message)" }
Report 'old_tools'
`}
# ---------------- ThreatDown
if ($TdToken) {
  try {
    if (Get-Service -Name 'MBEndpointAgent' -ErrorAction SilentlyContinue) {
      $result.threatdown = 'already_installed'; Say '[ThreatDown] Already installed.' Green
    } else {
      Say '[ThreatDown] Preparing...'
      $msi = Join-Path $work 'threatdown.msi'
      Get-Agent "threatdown-$arch.msi" $TdMsi[$arch] $msi
      $sig = Get-AuthenticodeSignature $msi
      if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Malwarebytes|ThreatDown') { throw "The ThreatDown download is not signed by Malwarebytes ($($sig.Status))." }
      Say '[ThreatDown] Installing...'
      $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', "\`"$msi\`"", '/qn', '/norestart', "NEBULA_ACCOUNTTOKEN=$TdToken", '/l*v', "\`"$work\\threatdown.log\`"") -Wait -PassThru
      if ($p.ExitCode -in 0, 3010, 1641) { $result.threatdown = 'installed'; Say '[ThreatDown] Installed.' Green }
      else { $result.threatdown = 'failed'; $result.errors += "ThreatDown msiexec exit code $($p.ExitCode)"; Say "[ThreatDown] Did not install (exit code $($p.ExitCode))." Red }
    }
  } catch { $result.threatdown = 'failed'; $result.errors += "ThreatDown: $($_.Exception.Message)"; Say "[ThreatDown] Failed: $($_.Exception.Message)" Red }
}

Report 'finished'
if (-not ($result.errors.Count)) { Remove-Item -Path $work -Recurse -Force -ErrorAction SilentlyContinue }
Say ''
if ($result.errors.Count) { Say "  Something went wrong. $Company has been told and will be in touch." Yellow }
else { Say "  All done. This computer is now protected and looked after by $Company." Green }
Say ''
`;
}

/** NetevoSetup.cmd: double-click, say Yes to the admin prompt, done. */
export function cmdLauncher(ps1Url: string, companyName: string): string {
  const ps = `[Net.ServicePointManager]::SecurityProtocol='Tls12'; iex (irm '${ps1Url}')`;
  return [
    '@echo off',
    `title ${companyName.replace(/[&|<>^%"]/g, '')} - security setup`,
    'net session >nul 2>&1',
    'if %errorlevel% neq 0 (',
    '  powershell -NoProfile -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs"',
    '  exit /b',
    ')',
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "${ps}"`,
    'echo.',
    'pause',
    '',
  ].join('\r\n');
}

/** "Install <Company>.cmd" for a USB package: asks for admin rights, then runs install.ps1 beside it. */
export function usbLauncher(companyName: string): string {
  return [
    '@echo off',
    `title ${companyName.replace(/[&|<>^%"]/g, '')} - security setup`,
    'net session >nul 2>&1',
    'if %errorlevel% neq 0 (',
    '  powershell -NoProfile -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs"',
    '  exit /b',
    ')',
    'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"',
    'echo.',
    'pause',
    '',
  ].join('\r\n');
}

/** Runs as SYSTEM through a NetLock software deployment, on machines that already have NetLock. */
export function threatdownPushScript(accountToken: string): string {
  return `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
if (Get-Service -Name 'MBEndpointAgent' -ErrorAction SilentlyContinue) { Write-Output 'ThreatDown already installed'; exit 0 }
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } elseif ([Environment]::Is64BitOperatingSystem) { 'x64' } else { 'x86' }
$urls = @{ 'x64' = ${psq(THREATDOWN_MSI.x64)}; 'x86' = ${psq(THREATDOWN_MSI.x86)}; 'arm64' = ${psq(THREATDOWN_MSI.arm64)} }
$msi = Join-Path $env:WINDIR ('Temp\\threatdown-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.msi')
Invoke-WebRequest -Uri $urls[$arch] -OutFile $msi -UseBasicParsing -TimeoutSec 900
$sig = Get-AuthenticodeSignature $msi
if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Malwarebytes|ThreatDown') { Remove-Item $msi -Force; Write-Error "Download not signed by Malwarebytes ($($sig.Status))"; exit 2 }
$p = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', "\`"$msi\`"", '/qn', '/norestart', ${psq('NEBULA_ACCOUNTTOKEN=' + accountToken)}) -Wait -PassThru
Remove-Item $msi -Force -ErrorAction SilentlyContinue
Write-Output "msiexec exit code $($p.ExitCode)"
if ($p.ExitCode -in 0, 3010, 1641) { exit 0 } else { exit $p.ExitCode }
`;
}

/** Exit 0 when ThreatDown is installed. */
export const THREATDOWN_DETECT = `if (Get-Service -Name 'MBEndpointAgent' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }`;
