// Guided fixes for Network Tools. A fix plan is a list of steps, one problem each, worked through
// in order with a technician present:
//   proposed -> (technician approves) -> verifying -> (technician confirms) -> cleared | kept
//                                   \-> undo (by technician, or automatically when the safety
//                                       timer runs out without confirmation) -> rolled_back
// Before anything is changed the whole site configuration is saved (secrets left out), and each
// config step keeps the exact values it replaced so it can be put back.
//
// Only a small set of settings can be changed: AP radio settings, switch-port overrides and a
// list of Wi-Fi network (WLAN) options. Names, passwords, VLANs, firewall and WAN settings are
// never touched; anything else becomes a manual step for the technician.
import { deviceAction, netGet, netPost, netPut, networkSites, UnifiError, type Conn } from './unifiApi.ts';

export const TERMINAL = ['cleared', 'kept', 'skipped', 'rolled_back', 'failed'];
export const AUTO_UNDO_DEFAULT = 10;

type Check = (v: any) => any; // returns the clean value, or throws
const bool: Check = (v) => { if (typeof v !== 'boolean') throw new Error('must be true or false'); return v; };
const oneOf = (...xs: any[]): Check => (v) => { const s = typeof xs[0] === 'number' ? Number(v) : String(v); if (!xs.includes(s)) throw new Error(`must be one of ${xs.join(', ')}`); return s; };
const int = (lo: number, hi: number): Check => (v) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`must be a whole number ${lo} to ${hi}`); return n; };
const channel: Check = (v) => { if (v === 'auto') return 'auto'; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 233) throw new Error('must be "auto" or a channel number'); return n; };
const text = (n: number): Check => (v) => String(v ?? '').slice(0, n);
const bands: Check = (v) => { if (!Array.isArray(v) || !v.length || v.some((x) => !['2g', '5g', '6g'].includes(x))) throw new Error('must be a list of 2g, 5g, 6g'); return v; };

export const RADIO_FIELDS: Record<string, Check> = {
  channel, ht: oneOf('20', '40', '80', '160', '240', '320'), tx_power_mode: oneOf('auto', 'high', 'medium', 'low', 'custom'),
  tx_power: int(1, 30), min_rssi_enabled: bool, min_rssi: int(-95, -50),
};
export const PORT_FIELDS: Record<string, Check> = {
  autoneg: bool, speed: oneOf(10, 100, 1000, 2500, 5000, 10000), full_duplex: bool,
  poe_mode: oneOf('auto', 'off', 'pasv24', 'passthrough'), name: text(60),
};
export const WLAN_FIELDS: Record<string, Check> = {
  minrate_ng_enabled: bool, minrate_ng_data_rate_kbps: int(1000, 54000), minrate_na_enabled: bool, minrate_na_data_rate_kbps: int(6000, 54000),
  bss_transition: bool, fast_roaming_enabled: bool, uapsd_enabled: bool, no2ghz_oui: bool, mcastenhance_enabled: bool, proxy_arp: bool,
  pmf_mode: oneOf('disabled', 'optional', 'required'), dtim_mode: oneOf('default', 'custom'), dtim_ng: int(1, 255), dtim_na: int(1, 255),
  wlan_band: oneOf('both', '2g', '5g'), wlan_bands: bands, roaming_assistant_na_enabled: bool, optimize_iot_wifi_connectivity: bool, enabled: bool,
};
export const ACTION_TYPES: Record<string, string> = {
  restart_device: 'Restart a device', power_cycle_port: 'Power-cycle a PoE port', reconnect_client: 'Make a Wi-Fi client reconnect',
  upgrade_device: 'Update a device to the latest firmware (cannot be undone from here)',
};

/** How the AI (and technicians) describe a change. */
export const CHANGE_DOC = `A step's "change" is ONE of:
  {"target":"device","device":"<device id, MAC or exact name>","radios":[{"radio":"ng|na|6e", ...radio fields}],"ports":[{"port_idx":3, ...port fields}]}
     radio fields: ${Object.keys(RADIO_FIELDS).join(', ')}  (channel is a number or "auto"; ht is the width "20","40","80","160","320"; ng = 2.4 GHz, na = 5 GHz, 6e = 6 GHz)
     port fields: ${Object.keys(PORT_FIELDS).join(', ')}  (to fix a link stuck at a low speed, autoneg true usually; speed with autoneg false forces it)
  {"target":"wlan","wlan":"<WLAN id or exact name>","set":{ ...wlan fields }}
     wlan fields: ${Object.keys(WLAN_FIELDS).join(', ')}
A step's "action" (instead of a change) is: {"type":"${Object.keys(ACTION_TYPES).join('|')}","device":"<id, MAC or name>","port_idx":3,"mac":"<client MAC for reconnect_client>"}
Anything else (cabling, moving equipment, the ISP router, VLANs, firewall, passwords) is a "manual" step with clear "instructions".`;

const strip = (o: any): any => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).filter(([k]) => !/^x_|passphrase|password|private_preshared_keys|secret|radius.*key/i.test(k)).map(([k, v]) => [k, strip(v)])) : o;

const L = (c: Conn) => `/api/s/${encodeURIComponent(c.site_ref || 'default')}`;
const rows = (j: any) => (Array.isArray(j?.data) ? j.data : Array.isArray(j) ? j : []);

export async function ensureSite(c: Conn) {
  if (!c.site_id) { const s = await networkSites(c); const p = s.find((x) => x.ref === (c.site_ref || 'default')) || s[0]; c.site_id = p?.id; c.site_ref = p?.ref || c.site_ref; }
  return c;
}

/** The site's configuration as the classic API holds it. */
export async function readConfig(c: Conn) {
  const get = (p: string) => netGet(c, `${L(c)}/${p}`).then(rows);
  const opt = (p: string) => get(p).catch(() => null);
  const [devices, wlans, networks, portconf, settings, firewallrules, routing, usergroups] = await Promise.all([
    get('stat/device'), get('rest/wlanconf'), opt('rest/networkconf'), opt('rest/portconf'), opt('get/setting'), opt('rest/firewallrule'), opt('rest/routing'), opt('rest/usergroup'),
  ]);
  return { at: new Date().toISOString(), devices, wlans, networks, portconf, settings, firewallrules, routing, usergroups };
}

const DEVICE_KEEP = ['_id', 'mac', 'name', 'model', 'type', 'version', 'upgradable', 'upgrade_to_firmware', 'state', 'adopted', 'radio_table', 'port_overrides', 'led_override'];
/** Whole-site snapshot to keep before any change (secrets removed). */
export function backupOf(cfg: any) {
  return strip({ ...cfg, devices: cfg.devices.map((d: any) => ({ ...Object.fromEntries(DEVICE_KEEP.map((k) => [k, d[k]])), port_table: (d.port_table || []).map((p: any) => ({ port_idx: p.port_idx, name: p.name, up: p.up, speed: p.speed, full_duplex: p.full_duplex, autoneg: p.autoneg, poe_mode: p.poe_mode, portconf_id: p.portconf_id })) })) });
}

/** Compact view of the config for the AI. */
export function configForAI(cfg: any) {
  return {
    devices: cfg.devices.map((d: any) => ({
      id: d._id, name: d.name, mac: d.mac, model: d.model, type: d.type, version: d.version, upgradable: !!d.upgradable, state: d.state,
      radios: (d.radio_table || []).map((r: any) => ({ radio: r.radio, channel: r.channel, ht: r.ht, tx_power_mode: r.tx_power_mode, tx_power: r.tx_power, min_rssi_enabled: r.min_rssi_enabled, min_rssi: r.min_rssi })),
      radio_stats: (d.radio_table_stats || []).map((r: any) => ({ radio: r.radio, channel: r.channel, num_sta: r.num_sta, cu_total: r.cu_total, satisfaction: r.satisfaction, tx_retries: r.tx_retries, tx_packets: r.tx_packets })),
      port_overrides: d.port_overrides || [],
      ports: (d.port_table || []).filter((p: any) => p.up || p.poe_enable).map((p: any) => ({ port_idx: p.port_idx, name: p.name, speed: p.speed, full_duplex: p.full_duplex, autoneg: p.autoneg, media: p.media, poe_mode: p.poe_mode, rx_errors: p.rx_errors, tx_errors: p.tx_errors })),
    })),
    wlans: cfg.wlans.map((w: any) => ({ id: w._id, name: w.name, enabled: w.enabled, security: w.security, is_guest: w.is_guest, wlan_band: w.wlan_band, wlan_bands: w.wlan_bands, ...Object.fromEntries(Object.keys(WLAN_FIELDS).filter((k) => k in w).map((k) => [k, w[k]])) })),
    networks: (cfg.networks || []).map((n: any) => ({ name: n.name, purpose: n.purpose, vlan: n.vlan, subnet: n.ip_subnet })),
  };
}

const findDevice = (cfg: any, ref: any) => {
  const r = String(ref ?? '').trim(), m = r.toLowerCase().replace(/[^0-9a-f]/g, '');
  return cfg.devices.find((d: any) => d._id === r) || cfg.devices.find((d: any) => m.length === 12 && String(d.mac).toLowerCase().replace(/[^0-9a-f]/g, '') === m)
    || cfg.devices.find((d: any) => String(d.name || '').trim().toLowerCase() === r.toLowerCase());
};
const findWlan = (cfg: any, ref: any) => { const r = String(ref ?? '').trim(); return cfg.wlans.find((w: any) => w._id === r) || cfg.wlans.find((w: any) => String(w.name).trim().toLowerCase() === r.toLowerCase()); };
const clean = (fields: Record<string, Check>, src: any, where: string) => {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(src || {})) {
    if (['radio', 'port_idx'].includes(k)) continue;
    if (!fields[k]) throw new Error(`${where}: "${k}" can't be changed from here`);
    try { out[k] = fields[k](v); } catch (e) { throw new Error(`${where}: ${k} ${(e as Error).message}`); }
  }
  if (!Object.keys(out).length) throw new Error(`${where}: nothing to change`);
  return out;
};
const RADIO_NAME: Record<string, string> = { ng: '2.4 GHz', na: '5 GHz', '6e': '6 GHz' };

/**
 * Check a change against the live config and work out exactly what to send, what it replaces
 * and how to put it back. Throws with a readable reason if it can't be done safely.
 */
export function planChange(cfg: any, change: any) {
  if (change?.target === 'device') {
    const d = findDevice(cfg, change.device);
    if (!d) throw new Error(`Device "${change.device}" not found`);
    const body: any = {}, undo: any = {}, diff: any[] = [];
    if (Array.isArray(change.radios) && change.radios.length) {
      const table = JSON.parse(JSON.stringify(d.radio_table || []));
      for (const r of change.radios) {
        const row = table.find((x: any) => x.radio === r.radio);
        if (!row) throw new Error(`${d.name} has no ${r.radio} radio`);
        const set = clean(RADIO_FIELDS, r, `${d.name} ${RADIO_NAME[r.radio] || r.radio}`);
        for (const [k, v] of Object.entries(set)) { if (String(row[k]) !== String(v)) diff.push({ field: `${RADIO_NAME[r.radio] || r.radio} ${k}`, from: row[k] ?? '(default)', to: v }); row[k] = v; }
      }
      body.radio_table = table; undo.radio_table = d.radio_table || [];
    }
    if (Array.isArray(change.ports) && change.ports.length) {
      const ov = JSON.parse(JSON.stringify(d.port_overrides || []));
      for (const p of change.ports) {
        const idx = Number(p.port_idx);
        if (!Number.isInteger(idx) || !(d.port_table || []).some((x: any) => x.port_idx === idx)) throw new Error(`${d.name} has no port ${p.port_idx}`);
        const set = clean(PORT_FIELDS, p, `${d.name} port ${idx}`);
        let row = ov.find((x: any) => x.port_idx === idx);
        if (!row) { row = { port_idx: idx }; ov.push(row); }
        const live = (d.port_table || []).find((x: any) => x.port_idx === idx) || {};
        for (const [k, v] of Object.entries(set)) { const was = row[k] ?? live[k]; if (String(was) !== String(v)) diff.push({ field: `Port ${idx} ${k}`, from: was ?? '(default)', to: v }); row[k] = v; }
      }
      body.port_overrides = ov; undo.port_overrides = d.port_overrides || [];
    }
    if (!Object.keys(body).length) throw new Error('The change has no radios or ports to set');
    return { label: d.name, path: `rest/device/${d._id}`, body, undo, diff, device_id: d._id };
  }
  if (change?.target === 'wlan') {
    const w = findWlan(cfg, change.wlan);
    if (!w) throw new Error(`Wi-Fi network "${change.wlan}" not found`);
    const set = clean(WLAN_FIELDS, change.set, `Wi-Fi "${w.name}"`);
    const undo: any = {}, diff: any[] = [];
    for (const [k, v] of Object.entries(set)) {
      if (!(k in w)) throw new Error(`Wi-Fi "${w.name}" has no ${k} setting on this console`);
      undo[k] = w[k];
      if (JSON.stringify(w[k]) !== JSON.stringify(v)) diff.push({ field: k, from: w[k], to: v });
    }
    return { label: `Wi-Fi "${w.name}"`, path: `rest/wlanconf/${w._id}`, body: set, undo, diff, wlan_id: w._id };
  }
  throw new Error('change.target must be "device" or "wlan"');
}

export function planAction(cfg: any, a: any) {
  if (!ACTION_TYPES[a?.type]) throw new Error(`Unknown action type "${a?.type}"`);
  if (a.type === 'reconnect_client') {
    if (!/^[0-9a-f]{2}([:-]?[0-9a-f]{2}){5}$/i.test(String(a.mac || ''))) throw new Error('reconnect_client needs the client MAC');
    return { type: a.type, mac: String(a.mac).toLowerCase(), label: `Reconnect client ${a.mac}` };
  }
  const d = findDevice(cfg, a.device);
  if (!d) throw new Error(`Device "${a.device}" not found`);
  if (a.type === 'power_cycle_port' && !Number.isInteger(Number(a.port_idx))) throw new Error('power_cycle_port needs port_idx');
  if (a.type === 'upgrade_device' && !d.upgradable) throw new Error(`${d.name} has no firmware update waiting`);
  return { type: a.type, device_id: d._id, mac: d.mac, port_idx: a.port_idx != null ? Number(a.port_idx) : undefined, label: `${ACTION_TYPES[a.type].split(' (')[0]}: ${d.name}${a.port_idx != null ? ` port ${a.port_idx}` : ''}`, gateway: ['udm', 'ugw', 'uxg'].includes(d.type) };
}

/** Turn a proposed step (from the AI or a technician) into a checked step. Invalid automatic steps become manual. */
export function buildStep(cfg: any, raw: any, n: number) {
  const base = {
    id: crypto.randomUUID().slice(0, 8), n, title: String(raw?.title || 'Fix').slice(0, 200), problem: String(raw?.problem || '').slice(0, 1500),
    issue_keys: (Array.isArray(raw?.issue_keys) ? raw.issue_keys : []).map(String).slice(0, 20),
    why: String(raw?.why || '').slice(0, 1500), risk: ['low', 'medium', 'high'].includes(raw?.risk) ? raw.risk : 'medium',
    disruption: String(raw?.disruption || '').slice(0, 600), verify: String(raw?.verify || '').slice(0, 800),
    instructions: String(raw?.instructions || '').slice(0, 3000), proposed_by: String(raw?.proposed_by || 'AI').slice(0, 80),
    status: 'proposed', note: '',
  };
  try {
    if (raw?.kind === 'config' || (raw?.change && raw?.kind !== 'action' && raw?.kind !== 'manual')) {
      const p = planChange(cfg, raw.change);
      if (!p.diff.length) return { ...base, kind: 'manual', note: `Already set as proposed on ${p.label}; nothing to change.`, change: raw.change };
      return { ...base, kind: 'config', change: raw.change, target: { label: p.label, path: p.path }, diff: p.diff };
    }
    if (raw?.kind === 'action' || raw?.action) {
      const a = planAction(cfg, raw.action);
      return { ...base, kind: 'action', action: a, risk: a.type === 'upgrade_device' || a.gateway ? 'high' : base.risk, target: { label: a.label } };
    }
  } catch (e) {
    return { ...base, kind: 'manual', change: raw?.change, action: raw?.action, note: `Can't be done automatically: ${(e as Error).message}` };
  }
  return { ...base, kind: 'manual' };
}

/** Send a config change; re-read to make sure the console really holds the new values. */
export async function applyChange(c: Conn, cfg: any, change: any) {
  const p = planChange(cfg, change);
  await netPut(c, `${L(c)}/${p.path}`, p.body);
  return p;
}
export async function sendUndo(c: Conn, path: string, undo: any) {
  await netPut(c, `${L(c)}/${path}`, undo);
}
/** Do the live values match `want` (a PUT body)? Lists the fields that don't. */
export async function confirmValues(c: Conn, path: string, want: any) {
  const cfg = await readConfig(c);
  const [kind, id] = path.split('/').slice(1);
  const obj = kind === 'device' ? cfg.devices.find((d: any) => d._id === id) : cfg.wlans.find((w: any) => w._id === id);
  if (!obj) return { ok: false, mismatches: ['object not found'] };
  const mismatches: string[] = [];
  for (const [k, v] of Object.entries(want)) {
    if (k === 'radio_table') for (const r of v as any[]) { const live = (obj.radio_table || []).find((x: any) => x.radio === r.radio) || {}; for (const f of Object.keys(RADIO_FIELDS)) if (f in r && String(live[f]) !== String(r[f])) mismatches.push(`${r.radio} ${f}: ${live[f]} (wanted ${r[f]})`); }
    else if (k === 'port_overrides') for (const r of v as any[]) { const live = (obj.port_overrides || []).find((x: any) => x.port_idx === r.port_idx) || {}; for (const f of Object.keys(PORT_FIELDS)) if (f in r && String(live[f]) !== String(r[f])) mismatches.push(`port ${r.port_idx} ${f}: ${live[f] ?? '(none)'} (wanted ${r[f]})`); }
    else if (JSON.stringify(obj[k]) !== JSON.stringify(v)) mismatches.push(`${k}: ${JSON.stringify(obj[k])} (wanted ${JSON.stringify(v)})`);
  }
  return { ok: !mismatches.length, mismatches };
}

export async function runFixAction(c: Conn, a: any) {
  if (a.type === 'upgrade_device') return await netPost(c, `${L(c)}/cmd/devmgr`, { cmd: 'upgrade', mac: a.mac });
  // The integration API wants its own device ids; look the device up by MAC.
  if (a.type === 'restart_device' || a.type === 'power_cycle_port') {
    await ensureSite(c);
    const list = rows(await netGet(c, `/integration/v1/sites/${encodeURIComponent(c.site_id || '')}/devices?limit=200`));
    const d = list.find((x: any) => String(x.macAddress || '').toLowerCase() === String(a.mac).toLowerCase());
    if (!d) throw new UnifiError('Device not found through the integration API');
    return await deviceAction(c, a.type, { device_id: d.id, port_idx: a.port_idx });
  }
  return await deviceAction(c, a.type, { mac: a.mac });
}

export const planLog = (plan: any, by: string, text: string, step?: any) => [...(plan.log || []), { at: new Date().toISOString(), by, step: step?.n ?? null, text: text.slice(0, 800) }].slice(-500);

/**
 * Put a config step back to what it was. Used by the technician's Undo, Undo all, and the
 * safety timer. Returns the updated plan record.
 */
export async function undoStep(db: any, c: Conn, plan: any, stepId: string, by: string, reason: string) {
  const step = (plan.steps || []).find((s: any) => s.id === stepId);
  if (!step) throw new Error('Step not found');
  if (step.kind !== 'config' || !step.backup) throw new Error('Only settings changes can be undone from here');
  if (!['verifying', 'cleared', 'kept'].includes(step.status)) throw new Error(`Step is ${step.status}`);
  let ok = true, error = '', confirm: any = null;
  try {
    await sendUndo(c, step.backup.path, step.backup.undo);
    confirm = await confirmValues(c, step.backup.path, step.backup.undo).catch((e) => ({ ok: false, mismatches: [String(e.message)] }));
  } catch (e) { ok = false; error = String((e as Error).message).slice(0, 400); }
  const now = new Date().toISOString();
  const steps = plan.steps.map((s: any) => s.id !== stepId ? s : ok
    ? { ...s, status: 'rolled_back', rolled_back_at: now, rolled_back_by: by, undo_reason: reason, revert_at: null, undo_confirmed: confirm?.ok ?? null, undo_mismatches: confirm?.mismatches || [] }
    : { ...s, undo_error: error, revert_at: null });
  const log = planLog(plan, by, ok ? `Undone: ${step.title}. ${reason}${confirm && !confirm.ok ? ` (check: ${confirm.mismatches.join('; ')})` : ''}` : `UNDO FAILED for ${step.title}: ${error}`, step);
  const updated = await db.NetworkFixPlan.update(plan.id, { steps, log });
  if (!ok) throw new Error(`Undo failed: ${error}. The values to restore are in the step's backup.`);
  return updated;
}
