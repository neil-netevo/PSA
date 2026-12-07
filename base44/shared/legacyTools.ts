// Old tools from a previous IT provider (other RMMs, remote access, antivirus) that the installer can
// find and remove when a client moves to us. Detection uses the same registry list as Windows'
// "Installed apps"; removal uses each product's own quiet uninstall where there is one.
//
// Safe order (enforced in the script):
//   1. NetLock is installed first and must be running before any remote/RMM tool is removed,
//      so a technician connected through the old tool doesn't lose the machine mid-way.
//   2. Old antivirus is removed only when ThreatDown is being installed (or already is), and
//      ThreatDown goes on straight after, so the PC is never left unprotected.

export type ToolKind = 'rmm' | 'remote' | 'av';

export interface LegacyTool {
  id: string;
  label: string;
  kind: ToolKind;
  match: string;          // regex on the installed program's DisplayName
  services?: string[];    // stopped first so RMM watchdogs can't reinstall
  exe?: string[];         // own uninstaller, relative to Program Files (x64/x86)
  exeArgs?: string;
  silent?: string;        // switches for a non-MSI UninstallString
  pre?: string;           // PowerShell run before uninstalling (e.g. switch off uninstall prevention)
  note?: string;          // shown to staff
  defaultOn?: boolean;    // ticked by default on new plans
  ui?: boolean;           // no reliable silent uninstall: if it's still there, open the product's own
                          // uninstaller for the person at the PC (USB / email runs). Not possible from NetLock.
  skipIfService?: string; // leave alone (and don't report) when this service exists
}

export const LEGACY_TOOLS: LegacyTool[] = [
  { id: 'webroot', label: 'Webroot SecureAnywhere', kind: 'av', match: '^Webroot SecureAnywhere', services: ['WRSVC', 'WRCoreService', 'WRSkyClient'],
    exe: ['Webroot\\WRSA.exe'], exeArgs: '-uninstall', defaultOn: true,
    note: 'Blocked if the old provider set uninstall protection in their Webroot console.' },
  { id: 'syncro', label: 'Syncro (and Kabuto)', kind: 'rmm', match: '^(Syncro|Kabuto|RepairTech)', services: ['Syncro', 'SyncroLive', 'SyncroOvermind', 'Kabuto', 'KabutoService'],
    silent: '/S', defaultOn: true, note: 'Syncro installs Splashtop for remote access: remove that too.' },
  { id: 'splashtop', label: 'Splashtop Streamer', kind: 'remote', match: '^Splashtop (Streamer|Software Updater)', services: ['SplashtopRemoteService', 'SSUService'],
    defaultOn: true, note: 'Fails if Splashtop was set to need a password to uninstall.' },
  { id: 'cw_control', label: 'ConnectWise Control (ScreenConnect)', kind: 'remote', match: '^(ScreenConnect|ConnectWise Control) Client', defaultOn: true },
  { id: 'cw_automate', label: 'ConnectWise Automate (LabTech)', kind: 'rmm', match: '^(ConnectWise Automate Agent|LabTech)', services: ['LTSvcMon', 'LTService'],
    defaultOn: true, note: 'Also remove the PC in their Automate console so it stops trying to manage it.' },
  { id: 'ninja', label: 'NinjaOne', kind: 'rmm', match: '^(NinjaRMMAgent|NinjaOne Agent|Ninja ?RMM)', services: ['NinjaRMMAgent'],
    pre: "$n = Get-ChildItem -Path \"$env:ProgramFiles*\\*\\NinjaRMMAgent.exe\" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1; if ($n) { & $n.FullName -disableUninstallPrevention NOUI | Out-Null }" },
  { id: 'datto', label: 'Datto RMM', kind: 'rmm', match: '^(Datto RMM|CentraStage)', services: ['CagService'], silent: '/S' },
  { id: 'atera', label: 'Atera', kind: 'rmm', match: '^(AteraAgent|Atera Agent)', services: ['AteraAgent'] },
  { id: 'nable', label: 'N-able (N-central / N-sight)', kind: 'rmm', match: '^(Windows Agent|Advanced Monitoring Agent|Patch Management Service Controller|File Cache Service Agent|Request Handler Agent|N-able)', services: ['Windows Agent Service', 'Advanced Monitoring Agent'] , silent: '/S /SILENT /VERYSILENT' },
  { id: 'kaseya', label: 'Kaseya VSA', kind: 'rmm', match: '^Kaseya Agent', services: [] },
  { id: 'mcafee', label: 'McAfee (home antivirus)', kind: 'av', match: '^McAfee', ui: true,
    note: "No silent uninstall: McAfee's own uninstall window opens for the person at the PC to confirm (USB or email link, not NetLock). Restart afterwards. If it won't go, use McAfee's MCPR removal tool." },
  { id: 'norton', label: 'Norton', kind: 'av', match: '^Norton ', ui: true,
    note: "No silent uninstall: Norton's own uninstall window opens for the person at the PC to confirm (USB or email link, not NetLock). Restart afterwards. If it won't go, use the Norton Remove and Reinstall tool." },
  { id: 'malwarebytes', label: 'Malwarebytes (home version)', kind: 'av', match: '^Malwarebytes( version [0-9]| Anti-Malware|$)',
    silent: '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', skipIfService: 'MBEndpointAgent',
    note: "Left alone on PCs that already have ThreatDown (it's the same engine). Fails if the user set a Malwarebytes password." },
  { id: 'avast', label: 'Avast Antivirus', kind: 'av', match: '^Avast (Free Antivirus|Premium Security|Premier|One|Antivirus|Pro Antivirus|Internet Security|Business)',
    exe: ['Avast Software\\Avast\\setup\\instup.exe'], exeArgs: '/instop:uninstall /silent', ui: true,
    note: "Avast's Self-Defense can block the silent uninstall; Avast's uninstall window then opens for the person at the PC. Restart afterwards." },
  { id: 'avg', label: 'AVG Antivirus', kind: 'av', match: '^AVG (AntiVirus|Antivirus|Internet Security|Ultimate|Business|Protection)',
    exe: ['AVG\\Antivirus\\setup\\instup.exe'], exeArgs: '/instop:uninstall /silent', ui: true,
    note: "AVG's Self-Defense can block the silent uninstall; AVG's uninstall window then opens for the person at the PC. Restart afterwards." },
  { id: 'teamviewer', label: 'TeamViewer', kind: 'remote', match: '^TeamViewer', silent: '/S', note: 'Off by default: clients often use it themselves.' },
  { id: 'anydesk', label: 'AnyDesk', kind: 'remote', match: '^AnyDesk', exe: ['AnyDesk\\AnyDesk.exe'], exeArgs: '--remove --silent', note: 'Off by default: clients often use it themselves.' },
];

export const DEFAULT_TOOL_IDS = LEGACY_TOOLS.filter((t) => t.defaultOn).map((t) => t.id);
export const toolsById = (ids: string[]) => LEGACY_TOOLS.filter((t) => ids.includes(t.id));

const psq = (s: string) => `'${String(s).replace(/'/g, "''")}'`;

/**
 * PowerShell that defines $Legacy and Invoke-LegacyTools. It does not run anything by itself.
 * Invoke-LegacyTools -Kinds @('rmm','remote') -Mode remove|check returns result objects
 * { id, name, kind, found, action, detail } where action is none|found|removed|failed|kept.
 */
export function legacyFunctions(ids: string[]): string {
  const list = toolsById(ids).map((t) => `  @{ id = ${psq(t.id)}; name = ${psq(t.label)}; kind = ${psq(t.kind)}; match = ${psq(t.match)}; services = @(${(t.services || []).map(psq).join(', ')}); exe = @(${(t.exe || []).map(psq).join(', ')}); exeArgs = ${psq(t.exeArgs || '')}; silent = ${psq(t.silent || '')}; pre = ${psq(t.pre || '')}; ui = $${t.ui ? 'true' : 'false'}; skipIfService = ${psq(t.skipIfService || '')} }`).join('\n');
  return `
# ---------------- Old tools from a previous provider
$Legacy = @(
${list}
)
$UninstallKeys = @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')

function Find-LegacyApps($t) {
  @(Get-ItemProperty -Path $UninstallKeys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and $_.DisplayName -match $t.match })
}
function Run-Wait($file, $argList, $mins = 10) {
  $p = if ($argList) { Start-Process -FilePath $file -ArgumentList $argList -PassThru -WindowStyle Hidden } else { Start-Process -FilePath $file -PassThru -WindowStyle Hidden }
  if (-not $p.WaitForExit($mins * 60000)) { try { $p.Kill() } catch {}; return -1 }
  return $p.ExitCode
}
# Someone is at the PC (USB / email run), not NetLock running as SYSTEM.
$LegacyInteractive = [Environment]::UserInteractive -and -not [Security.Principal.WindowsIdentity]::GetCurrent().IsSystem
function Wait-LegacyGone($t, $secs) {
  for ($i = 0; $i -lt $secs; $i += 5) { if (-not (Find-LegacyApps $t).Count) { return }; Start-Sleep -Seconds 5 }
}
function Remove-LegacyTool($t, $apps) {
  foreach ($s in $t.services) { try { Stop-Service -Name $s -Force -ErrorAction SilentlyContinue; Set-Service -Name $s -StartupType Disabled -ErrorAction SilentlyContinue } catch {} }
  if ($t.pre) { try { Invoke-Expression $t.pre } catch {} }
  $done = $false
  foreach ($root in @($env:ProgramFiles, \${env:ProgramFiles(x86)})) {
    foreach ($rel in $t.exe) { $x = Join-Path $root $rel; if (-not $done -and (Test-Path $x)) { Run-Wait $x $t.exeArgs | Out-Null; $done = $true } }
  }
  if ($done) { Wait-LegacyGone $t 60; $apps = Find-LegacyApps $t }
  foreach ($a in $apps) {
    $code = $a.PSChildName
    if ($a.UninstallString -match 'msiexec' -and $code -match '^\\{[0-9A-Fa-f-]+\\}$') { Run-Wait 'msiexec.exe' @('/x', $code, '/qn', '/norestart') | Out-Null; continue }
    $cmd = if ($a.QuietUninstallString) { $a.QuietUninstallString } elseif ($a.UninstallString -and ($t.silent -or -not $t.ui)) { "$($a.UninstallString) $($t.silent)" } else { '' }
    if ($cmd) { Run-Wait 'cmd.exe' @('/c', $cmd) | Out-Null }
  }
  Wait-LegacyGone $t 30
  # No silent way left: open the product's own uninstaller for the person at the PC to click through.
  $left = @(Find-LegacyApps $t)
  if ($t.ui -and $left.Count -and $LegacyInteractive) {
    foreach ($a in $left) {
      if (-not $a.UninstallString) { continue }
      Say "[Old tools]  $($a.DisplayName): its uninstall window is opening. Choose Uninstall or Remove and follow it through. Don't restart until this window says it has finished." Yellow
      try {
        $p = Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', $a.UninstallString) -PassThru -WindowStyle Minimized
        if (-not $p.WaitForExit(30 * 60000)) { try { $p.Kill() } catch {} }
      } catch {}
      Wait-LegacyGone $t 120
    }
  }
}
function Invoke-LegacyTools($Kinds, $Mode, $KeepReason = '') {
  $out = @()
  foreach ($t in $Legacy | Where-Object { $Kinds -contains $_.kind }) {
    if ($t.skipIfService -and (Get-Service -Name $t.skipIfService -ErrorAction SilentlyContinue)) { continue }
    $apps = Find-LegacyApps $t
    $svc = @($t.services | ForEach-Object { Get-Service -Name $_ -ErrorAction SilentlyContinue } | Where-Object { $_ })
    if (-not $apps.Count -and -not $svc.Count) { continue }
    $names = (@($apps | ForEach-Object { $_.DisplayName }) | Select-Object -Unique) -join ', '
    if (-not $names) { $names = 'service ' + (($svc | ForEach-Object { $_.Name }) -join ', ') }
    $r = [ordered]@{ id = $t.id; name = $t.name; kind = $t.kind; found = $names; action = 'found'; detail = '' }
    if ($Mode -eq 'remove' -and $KeepReason) { $r.action = 'kept'; $r.detail = $KeepReason }
    elseif ($Mode -eq 'remove') {
      Say "[Old tools]  Removing $($t.name)..."
      try { Remove-LegacyTool $t $apps } catch { $r.detail = $_.Exception.Message }
      $left = Find-LegacyApps $t
      if ($left.Count) {
        $r.action = 'failed'
        if (-not $r.detail) {
          $why = if ($t.ui -and -not $LegacyInteractive) { 'It has no silent uninstall: run the install link or USB at the PC so its uninstall window can be clicked through.' } else { 'It may be password or tamper protected, or need a restart to finish.' }
          $r.detail = 'Still installed: ' + (($left | ForEach-Object { $_.DisplayName }) -join ', ') + '. ' + $why
        }
        Say "[Old tools]  Could not remove $($t.name)." Yellow
      }
      else { $r.action = 'removed'; if ($t.ui) { $r.detail = 'Restart the PC to finish.' }; Say "[Old tools]  Removed $($t.name)." Green }
    } else { Say "[Old tools]  Found $($t.name): $names" }
    $out += [pscustomobject]$r
  }
  return $out
}
`;
}

/** A standalone script for NetLock run-command on PCs that already have NetLock. Prints one JSON result line. */
export function legacyStandaloneScript(ids: string[], mode: 'check' | 'remove'): string {
  return `$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
function Say($m, $c = 'Gray') { Write-Output $m }
${legacyFunctions(ids)}
$td = [bool](Get-Service -Name 'MBEndpointAgent' -ErrorAction SilentlyContinue)
$res = @()
$res += Invoke-LegacyTools @('rmm', 'remote') ${psq(mode)}
$res += Invoke-LegacyTools @('av') ${psq(mode)} $(if ($td) { '' } else { 'ThreatDown is not on this PC yet, so the old antivirus stays until it is' })
$o = [ordered]@{ hostname = $env:COMPUTERNAME; mode = ${psq(mode)}; threatdown = $td; legacy = @($res) }
Write-Output ('NETEVO_LEGACY_RESULT:' + ($o | ConvertTo-Json -Compress -Depth 4))
`;
}
