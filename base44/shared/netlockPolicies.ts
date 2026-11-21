// NetLock policies, sensors and assignment rules for service plans.
//
// - The "Netevo Essentials" policy: Netevo-branded tray icon, remote control only after the user
//   clicks Accept (access mode "attended"), and no silent remote tools (shell, files, registry...).
// - The monitoring pack: NetLock sensors and scheduled jobs a plan adds on top of its policy,
//   through one assignment rule per client tenant ("PSA monitoring – <tenant> – <plan>").
// - The tenant's policy rule, so moving a client from Essentials to a paid plan switches policy
//   without reinstalling anything.
import { apiDelete, apiGet, apiGetAll, apiPatch, apiPost, apiPut } from './netlockApi.ts';

export const ESSENTIALS_POLICY = 'Netevo Essentials';
export const STARTER_LABEL = 'Netevo';

const findPolicy = async (name: string) =>
  (await apiGetAll('/v1/policies?fields=id,name')).find((p: any) => String(p.name).toLowerCase() === name.toLowerCase()) || null;

/** The tray icon image used on another policy (Home Protect Plus has the Netevo logo), if any. */
async function brandIcon(skipId?: number): Promise<string> {
  const pols = await apiGetAll('/v1/policies?fields=id,name');
  const order = [...pols].sort((a: any, b: any) => (b.name === 'Home Protect Plus' ? 1 : 0) - (a.name === 'Home Protect Plus' ? 1 : 0));
  for (const p of order) {
    if (p.id === skipId) continue;
    const full = await apiGet(`/v1/policies/${p.id}`).catch(() => null);
    const icon = full?.settings?.trayIcon?.TrayIcon?.IconBase64;
    if (icon) return icon;
  }
  return '';
}

export interface Branding { name: string; phone: string; email: string; website: string; portal: string }

/** The Essentials settings document, built on the policy's current document so unknown sections are kept. */
export function essentialsSettings(current: any, br: Branding, icon: string): any {
  const s = structuredClone(current || {});
  const t = s.trayIcon || {};
  const contact = [br.phone && `Call ${br.phone}`, br.email, br.website].filter(Boolean).join(' · ');
  s.trayIcon = {
    ...t,
    TrayIcon: {
      ...(t.TrayIcon || {}),
      Enabled: true, Title: `${br.name} Support`, AboutButtonEnabled: true, AboutButtonTitle: `About ${br.name} support`,
      ExitButtonEnabled: false, IconBase64: icon || t.TrayIcon?.IconBase64 || '',
      AppHub: { ...(t.TrayIcon?.AppHub || {}), Enabled: false },
      AiChat: { ...(t.TrayIcon?.AiChat || {}), Enabled: false },
      Tickets: { ...(t.TrayIcon?.Tickets || {}), Enabled: false },
      SupportChat: { ...(t.TrayIcon?.SupportChat || {}), Enabled: true, AllowMessage: true },
    },
    AboutInterface: {
      ...(t.AboutInterface || {}), Enabled: true, WindowTitle: `${br.name} support`, Title: `${br.name} IT support`,
      Description: contact, VersionEnabled: true, CopyrightTextEnabled: false, CloseButtonTitle: 'Close',
    },
    ChatInterface: {
      ...(t.ChatInterface || {}), LoadingMessage: `Welcome to ${br.name} support...`, WindowTitle: `${br.name} support chat`,
      Subtitle: `${br.name} support team`, InputFieldText: 'Type your message here...',
    },
    RemoteScreenControl: {
      ...(t.RemoteScreenControl || {}),
      RequestTitle: `${br.name} would like to see your screen`,
      RequestMessage: `A ${br.name} technician is asking to see and control your screen to help you. Only accept if you are expecting this. You can stop it at any time.`,
      AcceptButtonTitle: 'Accept', DeclineButtonTitle: 'Decline', StopButtonTitle: 'Stop screen sharing',
      SessionActiveText: `A ${br.name} technician can see and control your screen`,
    },
    RemoteAudioCall: { ...(t.RemoteAudioCall || {}), Title: `Call from ${br.name}` },
    Buttons: [
      br.portal && { Name: 'get_help', Text: 'Get help', Action: 'Open URL', ActionDetails: br.portal },
      br.email && { Name: 'email_support', Text: `Email ${br.email}`, Action: 'Open URL', ActionDetails: `mailto:${br.email}` },
      br.website && { Name: 'website', Text: `${br.name} website`, Action: 'Open URL', ActionDetails: br.website },
    ].filter(Boolean),
  };
  // Remote control only with the user's OK; no silent remote tools on a free plan.
  s.agent = {
    ...(s.agent || {}),
    RemoteServiceEnabled: true, RemoteScreenControlEnabled: true,
    RemoteScreenControlUnattendedAccess: false, RemoteScreenControlAccessMode: 'attended',
    RemoteShellEnabled: false, RemoteFileBrowserEnabled: false, RemoteTaskManagerEnabled: false,
    RemoteServiceManagerEnabled: false, RemoteRegistryEditorEnabled: false, RemoteEventLogEnabled: false,
    SnmpToolsEnabled: false, NetworkDiscoveryEnabled: false,
  };
  s.sensors = [];
  s.jobs = [];
  delete s.snmpDiscovery?.communities_configured;
  return s;
}

/** What the Essentials policy looks like now, for the plan screen. */
export async function essentialsStatus() {
  const p = await findPolicy(ESSENTIALS_POLICY);
  if (!p) return { exists: false };
  const full = await apiGet(`/v1/policies/${p.id}`);
  const s = full?.settings || {};
  const rules = (await apiGetAll('/v1/automations')).filter((a: any) => a.policyName === p.name);
  return {
    exists: true, id: p.id, name: p.name,
    branded: !!s.trayIcon?.TrayIcon?.Enabled && /support/i.test(s.trayIcon?.TrayIcon?.Title || '') && !/netlock/i.test(s.trayIcon?.TrayIcon?.Title || ''),
    icon: !!s.trayIcon?.TrayIcon?.IconBase64,
    consent: s.agent?.RemoteScreenControlEnabled === true && s.agent?.RemoteScreenControlUnattendedAccess === false && s.agent?.RemoteScreenControlAccessMode !== 'unattended',
    buttons: (s.trayIcon?.Buttons || []).map((x: any) => x.Text),
    tenants: rules.length,
  };
}

/** Create the Essentials policy if needed and (re)write its branding. Never touches any other policy. */
export async function applyEssentialsPolicy(br: Branding) {
  let p = await findPolicy(ESSENTIALS_POLICY);
  let created = false;
  if (!p) {
    const r = await apiPost('/v1/policies', undefined, { name: ESSENTIALS_POLICY, description: "Free bare-bones plan: Netevo tray icon, remote control only with the user's OK. Managed by the PSA." }, { idempotencyKey: `essentials-policy-${Date.now()}` });
    p = { id: r.id, name: ESSENTIALS_POLICY };
    created = true;
  }
  const full = await apiGet(`/v1/policies/${p.id}`);
  const icon = full?.settings?.trayIcon?.TrayIcon?.IconBase64 || await brandIcon(p.id);
  await apiPut(`/v1/policies/${p.id}/settings`, undefined, essentialsSettings(full?.settings, br, icon));
  return { created, ...(await essentialsStatus()) };
}

// ── Sensors and jobs ──────────────────────────────────────────────────────────

/** Sensors and jobs a plan can use: device sensors only (not SNMP printers/switches or server sensors). */
export async function monitoringCatalogue() {
  const [sensors, jobs] = await Promise.all([
    apiGetAll('/v1/sensors?fields=id,name,description,label,category,severity,platform').catch(() => []),
    apiGetAll('/v1/jobs?fields=id,name,description,label,platform').catch(() => []),
  ]);
  return {
    sensors: sensors.filter((s: any) => ![7, 12].includes(Number(s.category)))
      .map((s: any) => ({ id: s.id, name: s.name, description: s.description || '', label: s.label || '', platform: s.platform, severity: s.severity })),
    jobs: jobs.map((j: any) => ({ id: j.id, name: j.name, description: j.description || '', label: j.label || '', platform: j.platform })),
  };
}

const SENSOR_BASE = {
  last_run: null, author: 'PSA', utilization_category: 0,
  notification_treshold_count: 0, notification_treshold_max: 0, notification_history: null,
  action_treshold_count: 0, action_treshold_max: 0, action_history: null, auto_reset: true,
  script_id: 0, script: '', script_action_id: 0, script_action: '',
  cpu_usage: 90, process_name: '', ram_usage: 90, disk_usage: 90, disk_minimum_capacity: 0, disk_category: 2, disk_letters: 'C',
  disk_include_network_disks: false, disk_include_removable_disks: false,
  eventlog: 'System', eventlog_custom: false, eventlog_event_id: '', expected_result: '',
  service_name: '', service_condition: 2, service_action: 0, ping_address: '', ping_timeout: 5, ping_condition: 0,
  time_scheduler_type: 3, time_scheduler_seconds: 10, time_scheduler_minutes: 15, time_scheduler_hours: 1,
  time_scheduler_time: '12:00:00', time_scheduler_date: '2026-01-01',
  time_scheduler_monday: false, time_scheduler_tuesday: false, time_scheduler_wednesday: false, time_scheduler_thursday: false,
  time_scheduler_friday: false, time_scheduler_saturday: false, time_scheduler_sunday: false,
  suppress_notification: true, resolved_notification: true,
  notifications_mail: true, notifications_microsoft_teams: true, notifications_telegram: true, notifications_ntfy_sh: true, notifications_webhook: true,
};

/** The starter monitoring pack for Windows PCs. Severity: 0 low, 1 medium, 2 high. */
export const STARTER_SENSORS = [
  { name: 'Netevo - Drive C below 10% free', description: 'Drive C has less than 10% free space. Checked every 15 minutes.',
    cfg: { severity: 2, category: 0, sub_category: 2, disk_category: 3, disk_usage: 10, disk_letters: 'C', time_scheduler_minutes: 15 } },
  { name: 'Netevo - Memory above 95% for 15 minutes', description: 'Memory use over 95% on three checks in a row (5 minutes apart).',
    cfg: { severity: 1, category: 0, sub_category: 1, ram_usage: 95, time_scheduler_minutes: 5, notification_treshold_max: 3 } },
  { name: 'Netevo - Processor above 95% for 15 minutes', description: 'Processor use over 95% on three checks in a row (5 minutes apart).',
    cfg: { severity: 1, category: 0, sub_category: 0, cpu_usage: 95, time_scheduler_minutes: 5, notification_treshold_max: 3 } },
  { name: 'Netevo - ThreatDown protection stopped', description: 'The ThreatDown service (MBEndpointAgent) is stopped; it is started again. Does nothing on PCs without ThreatDown.',
    cfg: { severity: 2, category: 3, service_name: 'MBEndpointAgent', service_condition: 2, service_action: 0, time_scheduler_minutes: 15 } },
  { name: 'Netevo - Unexpected shutdown', description: 'Windows lost power or crashed without shutting down (System event 41).',
    cfg: { severity: 1, category: 1, eventlog: 'System', eventlog_event_id: '41', time_scheduler_minutes: 15 } },
  { name: 'Netevo - Blue screen crash', description: 'Windows recovered from a blue screen (System event 1001).',
    cfg: { severity: 2, category: 1, eventlog: 'System', eventlog_event_id: '1001', time_scheduler_minutes: 15 } },
  { name: 'Netevo - Disk errors', description: 'The disk reported bad blocks (System event 7). The drive may be failing.',
    cfg: { severity: 2, category: 1, eventlog: 'System', eventlog_event_id: '7', time_scheduler_minutes: 60 } },
];

const sensorId = () => Array.from(crypto.getRandomValues(new Uint8Array(6))).map((n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('');

/** Create any starter sensors that aren't in NetLock yet. Returns all of their ids. */
export async function ensureStarterSensors() {
  const have = await apiGetAll('/v1/sensors?fields=id,name');
  const ids: number[] = [];
  let created = 0;
  for (const s of STARTER_SENSORS) {
    const found = have.find((x: any) => x.name === s.name);
    if (found) { ids.push(found.id); continue; }
    const configuration = {
      ...SENSOR_BASE, ...s.cfg, id: sensorId(), name: s.name, description: s.description, platform: 'Windows',
      date: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    const r = await apiPost('/v1/sensors', undefined, { name: s.name, platform: 'windows', label: STARTER_LABEL, description: s.description, configuration }, { idempotencyKey: `starter-${s.name}` });
    ids.push(r.id);
    created++;
  }
  return { ids, created };
}

// ── Assignment rules on a client's tenant ────────────────────────────────────

const onTenant = (a: any, tenantId: number) =>
  (a.conditions || []).length === 1 && a.conditions[0].type === 'tenant' && Number(a.conditions[0].tenantId) === tenantId;

/** The rule that gives this tenant its policy (tenant-only condition with a policy), if any. */
export async function tenantPolicyRule(tenantId: number) {
  const all = await apiGetAll('/v1/automations');
  return all.filter((a: any) => a.policyName && onTenant(a, tenantId)).sort((a: any, b: any) => a.priority - b.priority)[0] || null;
}

/** Give the tenant this policy: change its policy rule, or add one. */
export async function setTenantPolicy(tenant: any, policyName: string) {
  const rule = await tenantPolicyRule(Number(tenant.id));
  if (rule) {
    if (rule.policyName !== policyName) await apiPatch(`/v1/automations/${rule.id}`, undefined, { policyName });
    return { from: rule.policyName, to: policyName, rule_id: rule.id };
  }
  const pol = await findPolicy(policyName);
  if (!pol) throw new Error(`NetLock has no policy called "${policyName}".`);
  const r = await apiPost(`/v1/policies/${pol.id}/assign`, undefined, {
    name: `${tenant.name} – ${pol.name}`, conditions: [{ type: 'tenant', tenantId: Number(tenant.id) }], enabled: true,
  });
  return { from: null, to: pol.name, rule_id: r?.id };
}

/** Add (or update) the plan's sensors and jobs on the tenant. Returns the rule id, or null when there's nothing to add. */
export async function setMonitoringRule(tenant: any, label: string, sensorIds: number[], jobIds: number[], ruleId?: string | number | null) {
  const existing = ruleId ? await apiGet(`/v1/automations/${ruleId}`).catch(() => null) : null;
  if (!sensorIds.length && !jobIds.length) {
    if (existing) await apiDelete(`/v1/automations/${existing.id}`).catch(() => {});
    return null;
  }
  const body = { name: `PSA monitoring – ${tenant.name} – ${label}`.slice(0, 120), sensorIds, jobIds, enabled: true };
  if (existing) { await apiPatch(`/v1/automations/${existing.id}`, undefined, { ...body, conditions: [{ type: 'tenant', tenantId: Number(tenant.id) }] }); return existing.id; }
  const r = await apiPost('/v1/automations', undefined, { ...body, conditions: [{ type: 'tenant', tenantId: Number(tenant.id) }] });
  return r?.id ?? null;
}

export async function removeMonitoringRule(ruleId?: string | number | null) {
  if (!ruleId) return false;
  await apiDelete(`/v1/automations/${ruleId}`);
  return true;
}
