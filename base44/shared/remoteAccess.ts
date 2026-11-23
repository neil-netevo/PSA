// Remote access on one device (Asset → Remote access), set from the customer's authorisation:
//
//   off         no remote control (the tray icon and chat stay, so they can still ask for help)
//   attended    remote control only after the user clicks Accept   → policy "Netevo Essentials"
//   unattended  we may connect without asking                       → policy "Netevo Remote Unattended"
//
// The policy reaches the one device through a NetLock automation rule with a device condition
// ("PSA remote access – <device>"). A device rule outranks the tenant's rule (priority 100 vs 600),
// so it is only used for devices that aren't covered by a managed plan's own policy.
import { apiGet, apiGetAll, apiPatch, apiPost, apiPut } from './netlockApi.ts';
import { ESSENTIALS_POLICY } from './netlockPolicies.ts';

export type RemoteMode = 'off' | 'attended' | 'unattended';
export const UNATTENDED_POLICY = 'Netevo Remote Unattended';
export const OFF_POLICY = 'Netevo Remote Off';
export const POLICY_FOR: Record<RemoteMode, string> = { attended: ESSENTIALS_POLICY, unattended: UNATTENDED_POLICY, off: OFF_POLICY };

export const modeOf = (a: any): RemoteMode => (a?.remote_unattended ? 'unattended' : a?.remote_attended ? 'attended' : 'off');
export const MODE_LABEL: Record<RemoteMode, string> = {
  off: 'Not authorised', attended: 'With permission each time (attended)', unattended: 'Without asking (unattended)',
};

/** NetLock device id from an asset's rmm_node_id ("nl_123"), or 0. */
export const deviceIdOf = (a: any) => Number(String(a?.rmm_node_id || '').replace(/^nl_/, '')) || 0;

const findPolicy = async (name: string) =>
  (await apiGetAll('/v1/policies?fields=id,name')).find((p: any) => String(p.name).toLowerCase() === name.toLowerCase()) || null;

/** The Essentials document (already branded) with only the remote-control switches changed. */
function variant(base: any, mode: 'off' | 'unattended') {
  const s = structuredClone(base || {});
  s.agent = {
    ...(s.agent || {}),
    RemoteServiceEnabled: true,
    RemoteScreenControlEnabled: mode === 'unattended',
    RemoteScreenControlUnattendedAccess: mode === 'unattended',
    RemoteScreenControlAccessMode: mode === 'unattended' ? 'unattended' : 'attended',
    // "Just remote access": no silent shell, files, registry or task tools either way.
    RemoteShellEnabled: false, RemoteFileBrowserEnabled: false, RemoteTaskManagerEnabled: false,
    RemoteServiceManagerEnabled: false, RemoteRegistryEditorEnabled: false, RemoteEventLogEnabled: false,
  };
  return s;
}

/** Make sure the policy for this mode exists (built from the branded Essentials policy). */
export async function ensureRemotePolicy(mode: RemoteMode): Promise<{ id: number; name: string }> {
  const name = POLICY_FOR[mode];
  const ess = await findPolicy(ESSENTIALS_POLICY);
  if (!ess) throw new Error(`NetLock has no "${ESSENTIALS_POLICY}" policy yet. Set it up from the Essentials plan (Products) first.`);
  if (mode === 'attended') return ess;
  const base = (await apiGet(`/v1/policies/${ess.id}`))?.settings;
  let p = await findPolicy(name);
  if (!p) {
    const r = await apiPost('/v1/policies', undefined, {
      name, description: mode === 'unattended'
        ? 'Remote control without asking, for devices whose owner has authorised it. Managed by the PSA (Asset → Remote access).'
        : 'Remote control switched off; tray icon and chat only. Managed by the PSA (Asset → Remote access).',
    }, { idempotencyKey: `remote-policy-${mode}-${Date.now()}` });
    p = { id: r.id, name };
  }
  // Rewritten every time so branding changes on Essentials carry over.
  await apiPut(`/v1/policies/${p.id}/settings`, undefined, variant(base, mode));
  return p;
}

const onDevice = (a: any, deviceId: number) =>
  (a.conditions || []).length === 1 && a.conditions[0].type === 'device' && Number(a.conditions[0].deviceId) === deviceId;

/** The device's own policy rule, if any. */
export async function deviceRule(deviceId: number) {
  return (await apiGetAll('/v1/automations')).find((a: any) => a.policyName && onDevice(a, deviceId)) || null;
}

/** Put the device on the policy for this mode (adds or changes its device rule). */
export async function setDeviceRemoteMode(deviceId: number, deviceName: string, mode: RemoteMode) {
  const pol = await ensureRemotePolicy(mode);
  const rule = await deviceRule(deviceId);
  if (rule) {
    if (rule.policyName !== pol.name) await apiPatch(`/v1/automations/${rule.id}`, undefined, { policyName: pol.name });
    return { policy: pol.name, rule_id: String(rule.id), changed: rule.policyName !== pol.name };
  }
  const r = await apiPost(`/v1/policies/${pol.id}/assign`, undefined, {
    name: `PSA remote access – ${deviceName || deviceId}`.slice(0, 120),
    description: 'Set from the PSA: Asset → Remote access',
    conditions: [{ type: 'device', deviceId }], enabled: true,
  });
  return { policy: pol.name, rule_id: String(r?.id ?? ''), changed: true };
}
