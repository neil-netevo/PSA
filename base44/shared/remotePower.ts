// Power settings for devices we may reach remotely (Asset → Remote access authorised).
//
// A PC that sleeps, hibernates or parks its disk can't be reached for remote support, so once the
// customer authorises remote access (attended or unattended) the PSA adds the NetLock job POWER_JOB
// (POWER_SCRIPT, every 6 hours, so it also puts settings back if someone changes them) to the device:
//   · on mains (AC): never sleep, never hibernate, hybrid sleep off
//   · hard disk: never turn off (mains and battery)
//   · USB selective suspend and PCIe link-state power saving off on mains
//   · network adapters: "Allow the computer to turn off this device" off (Wake-on-LAN is left alone)
// Battery (DC) sleep is left as it is so laptops don't run flat in a bag. The screen may still turn off.
//
// The job reaches the device through its own jobs-only automation rule "PSA power settings – <device>"
// (NetLock adds the jobs of every matching rule, while the policy comes from the device's policy rule),
// so it works on managed-plan devices too and reaches an offline PC at its next sync. run-command is no
// use here: the remote-access policies switch the silent remote shell off.
//
// State is on Asset.remote_power; the "Remote Access - Power Settings" workflow (assetRemoteAccess
// power_sweep) adds the job to devices linked since, and reads the result from the device's job events.
// Bump POWER_SCRIPT_VERSION when the script changes: the catalogue script is rewritten (NetLock copies
// it into the job) and every device's result is collected again.
import { apiDelete, apiGet, apiGetAll, apiPatch, apiPost } from './netlockApi.ts';

export const POWER_SCRIPT_VERSION = 1;
const MARK = 'NETEVO_POWER_RESULT:';

export const POWER_SCRIPT = String.raw`$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$errs = @()
function Pc([string[]]$a) { $o = & powercfg.exe @a 2>&1; if ($LASTEXITCODE -ne 0) { $script:errs += ('powercfg ' + ($a -join ' ') + ': ' + ($o | Out-String).Trim()) } }
# Every power scheme on the PC, so switching scheme doesn't bring sleep back.
$schemes = @(powercfg.exe /list | Select-String -Pattern '([0-9a-fA-F-]{36})' | ForEach-Object { $_.Matches[0].Groups[1].Value })
$active = (powercfg.exe /getactivescheme | Select-String -Pattern '([0-9a-fA-F-]{36})').Matches[0].Groups[1].Value
foreach ($g in $schemes) {
  Pc @('/setacvalueindex', $g, 'SUB_SLEEP', 'STANDBYIDLE', '0')        # sleep after: never (mains)
  Pc @('/setacvalueindex', $g, 'SUB_SLEEP', 'HIBERNATEIDLE', '0')      # hibernate after: never (mains)
  & powercfg.exe /setacvalueindex $g SUB_SLEEP HYBRIDSLEEP 0 2>&1 | Out-Null                                                 # hybrid sleep off (not on every PC)
  Pc @('/setacvalueindex', $g, 'SUB_DISK', 'DISKIDLE', '0')            # turn off hard disk: never
  Pc @('/setdcvalueindex', $g, 'SUB_DISK', 'DISKIDLE', '0')
  & powercfg.exe /setacvalueindex $g 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0 2>&1 | Out-Null  # USB selective suspend off
  & powercfg.exe /setacvalueindex $g SUB_PCIEXPRESS ASPM 0 2>&1 | Out-Null                                                    # PCIe link state off
}
if ($active) { Pc @('/setactive', $active) }
# Network adapters: stop Windows switching them off to save power (keeps Wake-on-LAN as it is).
$nics = 0
try {
  $ids = @(Get-CimInstance Win32_NetworkAdapter -Filter 'PhysicalAdapter=True' -ErrorAction Stop | ForEach-Object { $_.PNPDeviceID })
  foreach ($p in @(Get-CimInstance -Namespace root\wmi -ClassName MSPower_DeviceEnable -ErrorAction Stop)) {
    foreach ($id in $ids) {
      if ($id -and $p.InstanceName -like ($id + '*') -and $p.Enable) { Set-CimInstance -InputObject $p -Property @{ Enable = $false } -ErrorAction Stop; $nics++ }
    }
  }
} catch { $errs += ('network adapters: ' + $_.Exception.Message) }
function Val($sub, $set) {
  $q = powercfg.exe /query $active $sub $set 2>$null | Out-String
  $ac = [regex]::Match($q, 'AC Power Setting Index:\s*0x([0-9a-fA-F]+)'); $dc = [regex]::Match($q, 'DC Power Setting Index:\s*0x([0-9a-fA-F]+)')
  [ordered]@{ ac = $(if ($ac.Success) { [Convert]::ToInt32($ac.Groups[1].Value, 16) } else { $null }); dc = $(if ($dc.Success) { [Convert]::ToInt32($dc.Groups[1].Value, 16) } else { $null }) }
}
$o = [ordered]@{
  hostname = $env:COMPUTERNAME; version = ${POWER_SCRIPT_VERSION}; schemes = $schemes.Count; nics_changed = $nics
  sleep = (Val 'SUB_SLEEP' 'STANDBYIDLE'); hibernate = (Val 'SUB_SLEEP' 'HIBERNATEIDLE'); disk = (Val 'SUB_DISK' 'DISKIDLE')
  errors = @($errs | Select-Object -First 10)
}
Write-Output ('${MARK}' + ($o | ConvertTo-Json -Compress -Depth 4))
`;

export type PowerState = {
  status: 'pending' | 'sent' | 'done' | 'failed' | 'unsupported';
  version: number; job_id?: number | null; rule_id?: string | null; queued_at?: string; sent_at?: string | null; done_at?: string | null;
  detail?: string; result?: any; by?: string;
};

export const POWER_JOB = 'Netevo - Remote access power settings';
const DESC = (v: number) => `Turns off sleep, hibernate and hard-disk turn-off on mains power for PCs with remote access authorised. Managed by the PSA (Asset → Remote access). v${v}`;
const isWindows = (platform: any) => /windows/i.test(String(platform || ''));
const now = () => new Date().toISOString();
const ruleName = (name: string, id: number) => `PSA power settings – ${name || id}`.slice(0, 120);
const onDevice = (a: any, deviceId: number) =>
  (a.conditions || []).length === 1 && a.conditions[0].type === 'device' && Number(a.conditions[0].deviceId) === deviceId;

/** Does this asset still need the power settings (authorised, and not yet done at this version)? */
export function powerNeeded(asset: any) {
  if (!asset?.remote_attended && !asset?.remote_unattended) return false;
  const p: PowerState | undefined = asset.remote_power;
  if (!p || p.version !== POWER_SCRIPT_VERSION) return true;
  return p.status === 'pending' || p.status === 'sent';
}

/** Queue a (re)run: the next dispatch adds the job. */
export const queuedPower = (by = ''): PowerState => ({ status: 'pending', version: POWER_SCRIPT_VERSION, queued_at: now(), by });

/** The catalogue script and its 6-hourly job, created or brought up to POWER_SCRIPT_VERSION. */
export async function ensurePowerJob(): Promise<number> {
  const byName = async (path: string) => (await apiGetAll(`${path}?search=${encodeURIComponent(POWER_JOB)}`)).find((x: any) => x.name === POWER_JOB) || null;
  let script: any = await byName('/v1/scripts');
  if (!script) {
    const r: any = await apiPost('/v1/scripts', undefined, { name: POWER_JOB, body: POWER_SCRIPT, platform: 'windows', shell: 'powershell', description: DESC(POWER_SCRIPT_VERSION), label: 'Netevo', timeoutMinutes: 10 },
      { idempotencyKey: `remote-power-script-v${POWER_SCRIPT_VERSION}` });
    script = { id: r.id };
  } else if (!String(script.description || '').endsWith(`v${POWER_SCRIPT_VERSION}`)) {
    await apiPatch(`/v1/scripts/${script.id}`, undefined, { body: POWER_SCRIPT, description: DESC(POWER_SCRIPT_VERSION) });
  }
  const job: any = await byName('/v1/jobs');
  if (job) return Number(job.id);
  const r: any = await apiPost('/v1/jobs', undefined, {
    name: POWER_JOB, scriptId: script.id, platform: 'windows', shell: 'powershell', description: DESC(POWER_SCRIPT_VERSION), label: 'Netevo', timeoutMinutes: 10,
    schedule: { type: 4, hours: 6 },
  }, { idempotencyKey: `remote-power-job-v${POWER_SCRIPT_VERSION}` });
  return Number(r.id);
}

const powerRule = async (deviceId: number, jobId: number) =>
  (await apiGetAll(`/v1/automations?deviceId=${deviceId}`)).find((a: any) => !a.policyName && onDevice(a, deviceId) && (a.jobIds || []).map(Number).includes(jobId)) || null;

/** Add the job to the device (its own jobs-only rule). The device doesn't need to be online. */
export async function dispatchPower(deviceId: number, state: PowerState, device?: any): Promise<PowerState> {
  const d = device ?? await apiGet(`/v1/devices/${deviceId}`);
  if (!isWindows(d?.platform)) return { ...state, status: 'unsupported', detail: `Only Windows PCs are set up automatically (this is ${d?.platform || 'unknown'}).` };
  const jobId = await ensurePowerJob();
  let rule: any = await powerRule(deviceId, jobId);
  if (!rule) {
    rule = await apiPost('/v1/automations', undefined, {
      name: ruleName(d.deviceName || d.name, deviceId), description: 'Set from the PSA: Asset → Remote access (power settings)',
      conditions: [{ type: 'device', deviceId }], jobIds: [jobId], enabled: true, priority: 100,
    }, { idempotencyKey: `remote-power-rule-${deviceId}-${jobId}` });
  } else if (rule.enabled === false) {
    await apiPatch(`/v1/automations/${rule.id}`, undefined, { enabled: true });
  }
  return { ...state, status: 'sent', job_id: jobId, rule_id: String(rule?.id ?? ''), sent_at: now(),
    detail: d.online ? 'Job added; waiting for the PC to report back.' : 'Job added; it runs when the PC is next online.' };
}

/** Remove the device's power rule (access withdrawn). The settings already made stay on the PC. */
export async function removePower(deviceId: number) {
  for (const a of await apiGetAll(`/v1/automations?deviceId=${deviceId}`)) {
    if (!a.policyName && onDevice(a, deviceId) && String(a.name || '').startsWith('PSA power settings')) {
      await apiDelete(`/v1/automations/${a.id}`);
    }
  }
}

/** Look for the job's result in the device's events since the job was added. */
export async function collectPower(deviceId: number, state: PowerState): Promise<PowerState> {
  if (state.status !== 'sent') return state;
  const since = state.sent_at || state.queued_at || new Date(Date.now() - 86_400_000).toISOString();
  const evs = await apiGetAll(`/v1/devices/${deviceId}/events?type=1&since=${encodeURIComponent(since)}`, undefined, 200).catch(() => [] as any[]);
  for (const e of evs) {
    const text = `${e.title || ''}\n${e.description || ''}`;
    const m = text.match(/NETEVO_POWER_RESULT:(\{.*\})/);
    if (!m) continue;
    let result: any = null;
    try { result = JSON.parse(m[1]); } catch { /* keep null */ }
    if (result && result.version !== POWER_SCRIPT_VERSION) continue;
    const errs = result?.errors || [];
    return { ...state, status: errs.length ? 'failed' : 'done', done_at: e.occurredAt || e.date || now(), result,
      detail: errs.length ? `Partly applied: ${errs.join('; ').slice(0, 300)}` : 'Sleep, hibernate and hard-disk turn-off set to never on mains power. Checked again every 6 hours.' };
  }
  return state;
}

/** One step for an asset: send a pending one, then look for its result. */
export async function advancePower(deviceId: number, state: PowerState, device?: any): Promise<PowerState> {
  let s = state;
  if (s.status === 'pending') s = await dispatchPower(deviceId, s, device);
  return collectPower(deviceId, s);
}
