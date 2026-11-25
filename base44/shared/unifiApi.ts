// UniFi (Ubiquiti) client for Network Tools.
//
// Two ways to reach a site's UniFi Network application:
//   • site_manager: a Site Manager API key from unifi.ui.com (Settings → API). The PSA talks to
//     https://api.ui.com, and reaches the console's own Network API through the cloud connector
//     (/v1/connector/consoles/{consoleId}/proxy/network/...). Nothing is opened on the client's firewall.
//   • local: the console's own address (https://192.168.1.1 or a hostname reachable from the PSA)
//     with a Network API key made on the console (UniFi Network → Settings → Control Plane → Integrations).
//
// Data comes from the Network "integration" API (devices, statistics, clients). The classic API
// (/api/s/{site}/stat/...) gives richer health (WAN latency, port errors, Wi-Fi signal, alarms);
// it's used when the console accepts the key there, and skipped quietly when it doesn't.
//
// The API key is stored encrypted with VAULT_ENCRYPTION_KEY (AES-GCM), never sent to the browser.

const CLOUD = 'https://api.ui.com';
const TIMEOUT = 25_000;

export type Conn = {
  mode: 'site_manager' | 'local';
  api_key: string;
  base_url?: string;    // local only
  console_id?: string;  // site_manager: the host id of the console
  site_id?: string;     // Network integration site id (uuid)
  site_ref?: string;    // classic site name, usually "default"
  ca_pem?: string;      // local only: the console's certificate, when it is self-signed
};

export class UnifiError extends Error {
  constructor(message: string, public status = 0, public detail = '') { super(message); }
}

// ------------------------------------------------------------------ encryption of the API key

const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
async function vaultKey() {
  const hex = (Deno.env.get('VAULT_ENCRYPTION_KEY') || '').trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new UnifiError('VAULT_ENCRYPTION_KEY is not set (64 hex characters)');
  return crypto.subtle.importKey('raw', hexToBytes(hex), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
const b64 = (u: Uint8Array) => { let s = ''; for (const c of u) s += String.fromCharCode(c); return btoa(s); };
export async function encryptSecret(plain: string) {
  if (!plain) return '';
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vaultKey(), new TextEncoder().encode(plain)));
  const all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12);
  return b64(all);
}
export async function decryptSecret(enc: string) {
  if (!enc) return '';
  const all = Uint8Array.from(atob(enc), (ch) => ch.charCodeAt(0));
  const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await vaultKey(), all.slice(12));
  return new TextDecoder().decode(p);
}

/** Connection record (entity) → usable connection. */
export async function connFromRecord(r: any): Promise<Conn> {
  const api_key = await decryptSecret(r.encrypted_api_key || '').catch(() => '');
  if (!api_key) throw new UnifiError(`No API key saved for "${r.name}"`);
  return { mode: r.mode === 'local' ? 'local' : 'site_manager', api_key, base_url: r.base_url, console_id: r.console_id, site_id: r.site_id, site_ref: r.site_ref || 'default', ca_pem: r.ca_pem };
}

// ------------------------------------------------------------------ HTTP

const clients = new Map<string, any>();
function httpClientFor(pem?: string) {
  if (!pem || typeof (Deno as any).createHttpClient !== 'function') return undefined;
  if (!clients.has(pem)) clients.set(pem, (Deno as any).createHttpClient({ caCerts: [pem] }));
  return clients.get(pem);
}

function localBase(c: Conn) {
  let b = String(c.base_url || '').trim().replace(/\/+$/, '');
  if (!b) throw new UnifiError('No console address saved for this connection');
  if (!/^https?:\/\//i.test(b)) b = `https://${b}`;
  return b.replace(/\/proxy\/network$/, '');
}

/** URL of a Network application path (e.g. "/integration/v1/sites") for this connection. */
export function networkUrl(c: Conn, path: string) {
  if (c.mode === 'local') return `${localBase(c)}/proxy/network${path}`;
  if (!c.console_id) throw new UnifiError('No console chosen for this connection');
  return `${CLOUD}/v1/connector/consoles/${encodeURIComponent(c.console_id)}/proxy/network${path}`;
}

async function request(c: Pick<Conn, 'api_key' | 'ca_pem'>, method: string, url: string, body?: unknown) {
  let r: Response;
  try {
    r = await fetch(url, {
      method,
      headers: { 'X-API-KEY': c.api_key, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT),
      ...(httpClientFor(c.ca_pem) ? { client: httpClientFor(c.ca_pem) } : {}),
    } as RequestInit);
  } catch (e) {
    const m = String((e as Error)?.message || e);
    if (/certificate|tls|ssl/i.test(m)) throw new UnifiError(`The console's certificate isn't trusted (${m.slice(0, 120)}). Paste its certificate into the connection, or use Site Manager.`);
    throw new UnifiError(`Couldn't reach UniFi: ${m.slice(0, 200)}`);
  }
  const text = await r.text();
  let j: any = null;
  try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) {
    const msg = j?.message || j?.error?.message || j?.meta?.msg || j?.error || text.slice(0, 200) || r.statusText;
    const hint = r.status === 401 ? ' (API key not accepted)' : r.status === 403 ? ' (key lacks permission, or remote access is off for this console)' : r.status === 429 ? ' (rate limited, try again shortly)' : '';
    throw new UnifiError(`UniFi ${r.status}${hint}: ${String(msg).slice(0, 200)}`, r.status, text.slice(0, 500));
  }
  return j;
}

const list = (j: any): any[] => Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : [];

export const cloudGet = (c: Pick<Conn, 'api_key'>, path: string) => request(c, 'GET', `${CLOUD}${path}`);
export const netGet = (c: Conn, path: string) => request(c, 'GET', networkUrl(c, path));
export const netPost = (c: Conn, path: string, body: unknown) => request(c, 'POST', networkUrl(c, path), body);
export const netPut = (c: Conn, path: string, body: unknown) => request(c, 'PUT', networkUrl(c, path), body);

async function cloudAll(c: Pick<Conn, 'api_key'>, path: string, max = 2000) {
  const out: any[] = [];
  let token = '';
  for (let i = 0; i < 40 && out.length < max; i++) {
    const sep = path.includes('?') ? '&' : '?';
    const j = await cloudGet(c, `${path}${sep}pageSize=200${token ? `&nextToken=${encodeURIComponent(token)}` : ''}`);
    out.push(...list(j));
    token = j?.nextToken || '';
    if (!token) break;
  }
  return out;
}

async function netAll(c: Conn, path: string, max = 3000) {
  const out: any[] = [];
  for (let offset = 0; out.length < max; offset += 200) {
    const sep = path.includes('?') ? '&' : '?';
    const j = await netGet(c, `${path}${sep}offset=${offset}&limit=200`);
    const rows = list(j);
    out.push(...rows);
    const total = Number(j?.totalCount ?? NaN);
    if (!rows.length || rows.length < 200 || (Number.isFinite(total) && out.length >= total)) break;
  }
  return out;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

// ------------------------------------------------------------------ discovery

/** Consoles and their sites for a Site Manager key, or the sites on a local console. */
export async function discover(c: Conn) {
  if (c.mode === 'local') {
    const info = await netGet(c, '/integration/v1/info').catch(() => null);
    const sites = await netAll(c, '/integration/v1/sites');
    return {
      consoles: [{ id: '', name: localBase(c), version: info?.applicationVersion || '', sites: sites.map((s) => ({ id: s.id, ref: s.internalReference || 'default', name: s.name || s.internalReference })) }],
    };
  }
  const hosts = await cloudAll(c, '/v1/hosts');
  const sites = await cloudAll(c, '/v1/sites').catch(() => []);
  const consoles = hosts.map((h) => {
    const rs = h.reportedState || {};
    const mine = sites.filter((s) => s.hostId === h.id);
    return {
      id: h.id,
      name: rs.name || rs.hostname || h.ipAddress || h.id,
      model: rs.hardware?.shortname || rs.hardware?.name || h.type || '',
      ip: h.ipAddress || rs.ip || '',
      version: rs.version || '',
      online: rs.state ? rs.state === 'connected' : undefined,
      cloud_sites: mine.map((s) => ({
        cloud_site_id: s.siteId, name: s.meta?.desc || s.meta?.name, ref: s.meta?.name,
        counts: s.statistics?.counts || {}, wan_uptime: s.statistics?.percentages?.wanUptime, isp: s.statistics?.ispInfo?.name,
      })),
    };
  });
  return { consoles };
}

/** Network integration sites on one console (needed to pick site_id). */
export async function networkSites(c: Conn) {
  const sites = await netAll(c, '/integration/v1/sites');
  return sites.map((s) => ({ id: s.id, ref: s.internalReference || 'default', name: s.name || s.internalReference }));
}

// ------------------------------------------------------------------ snapshot

const MIN_RETRY_CLIENTS = 2;
const MEDIA_SPEED: Record<string, number> = { FE: 100, GE: 1000, '2P5GE': 2500, '5GE': 5000, '10GE': 10000, SFP: 1000, 'SFP+': 10000, SFP28: 25000 };
export const isPrivateIp = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip || '');
const num = (v: any) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v: any, d = 1) => { const n = num(v); return n === null ? null : Math.round(n * 10 ** d) / 10 ** d; };
const macKey = (m: any) => String(m || '').toLowerCase().replace(/[^0-9a-f]/g, '');

function deviceType(d: any, legacy: any) {
  const t = String(legacy?.type || '').toLowerCase();
  if (t === 'ugw' || t === 'udm' || t === 'uxg') return 'gateway';
  if (t === 'usw') return 'switch';
  if (t === 'uap') return 'access_point';
  const f = (d.features || []).map((x: any) => String(x).toLowerCase());
  if (f.includes('accesspoint')) return 'access_point';
  if (f.includes('switching')) return 'switch';
  if (/^(ud|ucg|uxg|usg|ugw|udr|uck|ux)/i.test(d.model || '')) return 'gateway';
  return t || 'other';
}

/** Everything worth watching on one site, right now. Never throws for optional parts. */
export async function collect(c: Conn) {
  const errors: string[] = [];
  const at = new Date().toISOString();
  if (!c.site_id) {
    const sites = await networkSites(c);
    const pick = sites.find((s) => s.ref === (c.site_ref || 'default')) || sites[0];
    if (!pick) throw new UnifiError('No UniFi Network sites found on this console');
    c.site_id = pick.id; c.site_ref = pick.ref;
  }
  const S = `/integration/v1/sites/${encodeURIComponent(c.site_id)}`;
  const L = `/api/s/${encodeURIComponent(c.site_ref || 'default')}`;
  const caps = { integration: true, classic: false, isp_metrics: false };

  const [devs, clientsRaw, legacyDevs, health, stas, alarms] = await Promise.all([
    netAll(c, `${S}/devices`),
    netAll(c, `${S}/clients`, 5000).catch((e) => { errors.push(`clients: ${e.message}`); return []; }),
    netGet(c, `${L}/stat/device`).then((j) => { caps.classic = true; return list(j); }).catch(() => null),
    netGet(c, `${L}/stat/health`).then(list).catch(() => null),
    netGet(c, `${L}/stat/sta`).then(list).catch(() => null),
    netGet(c, `${L}/list/alarm`).then(list).catch(() => null),
  ]);

  const legacyByMac = new Map<string, any>((legacyDevs || []).map((d: any) => [macKey(d.mac), d]));
  // Without the classic API, per-device statistics come from the integration API (one call each).
  const stats = legacyDevs ? [] : await pool(devs, 6, (d: any) =>
    netGet(c, `${S}/devices/${d.id}/statistics/latest`).catch(() => null));
  const details = legacyDevs ? [] : await pool(devs, 6, (d: any) =>
    netGet(c, `${S}/devices/${d.id}`).catch(() => null));

  const devices = devs.map((d: any, i: number) => {
    const lg = legacyByMac.get(macKey(d.macAddress || d.mac));
    const st = stats[i] || {};
    const dt = details[i] || {};
    const radios = (st.interfaces?.radios || []) as any[];
    const ports = (lg?.port_table || dt.interfaces?.ports || []).map((p: any) => ({
      idx: p.port_idx ?? p.idx,
      name: p.name || '',
      up: p.up ?? (p.state ? p.state === 'UP' : null),
      speed: p.speed ?? p.speedMbps ?? null,
      max_speed: p.max_speed ?? p.maxSpeedMbps ?? MEDIA_SPEED[String(p.media || '').toUpperCase()] ?? null,
      full_duplex: p.full_duplex ?? null,
      rx_errors: num(p.rx_errors), tx_errors: num(p.tx_errors), rx_dropped: num(p.rx_dropped), tx_dropped: num(p.tx_dropped),
      poe_power: round(p.poe_power, 2), poe_enable: p.poe_enable ?? p.poe?.enabled ?? null,
      uplink: !!p.is_uplink, stp_state: p.stp_state || null,
    }));
    const legacyState = lg ? (lg.state === 1 ? 'ONLINE' : lg.state === 0 ? 'OFFLINE' : lg.state === 4 ? 'UPGRADING' : lg.state === 5 ? 'PROVISIONING' : lg.state === 6 ? 'HEARTBEAT_MISSED' : lg.state === 11 ? 'ISOLATED' : null) : null;
    // A radio with 0-1 clients gives noisy retry figures (one phone at the edge of range), so only
    // count radios carrying at least MIN_RETRY_CLIENTS clients. Without client counts, count them all.
    const retries = lg ? (lg.radio_table_stats || []).filter((r: any) => num(r.num_sta) === null || num(r.num_sta)! >= MIN_RETRY_CLIENTS).map((r: any) => num(r.tx_retries_pct ?? (r.tx_packets ? (100 * r.tx_retries) / r.tx_packets : null)))
      : radios.map((r) => num(r.txRetriesPct));
    const temps = (lg?.temperatures || []).map((t: any) => num(t.value)).filter((v: any) => v !== null);
    return {
      id: d.id,
      mac: d.macAddress || d.mac || lg?.mac || '',
      name: d.name || lg?.name || d.model || d.macAddress,
      model: d.model || lg?.model || '',
      type: deviceType(d, lg),
      ip: d.ipAddress || lg?.ip || '',
      state: String(d.state || legacyState || 'UNKNOWN').toUpperCase(),
      firmware: dt.firmwareVersion || d.firmwareVersion || lg?.version || '',
      firmware_update: !!(dt.firmwareUpdatable ?? d.firmwareUpdatable ?? lg?.upgradable),
      uptime_sec: num(st.uptimeSec ?? lg?.uptime),
      cpu_pct: round(st.cpuUtilizationPct ?? lg?.['system-stats']?.cpu),
      mem_pct: round(st.memoryUtilizationPct ?? lg?.['system-stats']?.mem),
      load1: round(st.loadAverage1Min ?? lg?.sys_stats?.loadavg_1, 2),
      temp_c: temps.length ? Math.max(...temps) : (lg?.general_temperature ?? null),
      overheating: !!lg?.overheating,
      satisfaction: (num(lg?.satisfaction) ?? -1) >= 0 ? num(lg?.satisfaction) : null, // -1 = no clients, no score
      uplink_device_id: dt.uplink?.deviceId || st.uplink?.deviceId || null,
      uplink_mac: lg?.uplink?.uplink_mac || null,
      uplink_type: lg?.uplink?.type || null,
      uplink_speed: num(lg?.uplink?.speed),
      tx_retries_pct: retries.filter((v: any) => v !== null).length ? Math.max(...retries.filter((v: any) => v !== null)) : null,
      clients: num(lg?.num_sta ?? lg?.user_num_sta),
      radios: (lg?.radio_table_stats || radios).map((r: any) => ({
        band: r.radio || (r.frequencyGHz ? `${r.frequencyGHz}GHz` : ''), channel: r.channel ?? null,
        util_pct: num(r.cu_total), retries_pct: round(r.tx_retries_pct ?? r.txRetriesPct), clients: num(r.num_sta),
      })),
      ports,
    };
  });

  const clientRows = clientsRaw.map((x: any) => ({ type: String(x.type || '').toUpperCase(), mac: x.macAddress, uplink: x.uplinkDeviceId }));
  const clients = {
    total: clientRows.length || (stas ? stas.length : 0),
    wired: clientRows.filter((x) => x.type === 'WIRED').length,
    wireless: clientRows.filter((x) => x.type === 'WIRELESS').length,
    vpn: clientRows.filter((x) => x.type === 'VPN' || x.type === 'TELEPORT').length,
    poor: [] as any[],
  };
  if (stas) {
    clients.poor = stas.filter((s: any) => !s.is_wired && ((num(s.signal) ?? 0) < -75 || (num(s.satisfaction) ?? 100) < 50 || (num(s.tx_retries) && s.tx_packets && (100 * s.tx_retries) / s.tx_packets > 25)))
      .slice(0, 40)
      .map((s: any) => ({ mac: s.mac, name: s.name || s.hostname || s.oui || s.mac, ip: s.ip, ap_mac: s.ap_mac, signal: num(s.signal), satisfaction: num(s.satisfaction), channel: s.channel, radio: s.radio, essid: s.essid }));
  }

  const wanSub = (health || []).find((h: any) => h.subsystem === 'wan');
  const wwwSub = (health || []).find((h: any) => h.subsystem === 'www');
  const wan = health ? {
    status: wanSub?.status || null,
    internet: wwwSub?.status || null,
    latency_ms: num(wwwSub?.latency),
    drops: num(wwwSub?.drops),
    uptime_sec: num(wwwSub?.uptime),
    down_mbps: round(wwwSub?.xput_down), up_mbps: round(wwwSub?.xput_up),
    speedtest_ping: num(wwwSub?.speedtest_ping),
    isp: wanSub?.isp_name || wanSub?.gw_name || '',
    wan_ip: wanSub?.wan_ip || '',
    failover: (wanSub?.uptime_stats && Object.keys(wanSub.uptime_stats).length > 1) ? wanSub.uptime_stats : null,
  } : null;
  const subsystems = (health || []).map((h: any) => ({ name: h.subsystem, status: h.status, adopted: num(h.num_adopted), disconnected: num(h.num_disconnected), pending: num(h.num_pending) }));

  // ISP metrics (cloud): latency / packet loss over the last few minutes for this console's site.
  let isp: any = null;
  if (c.mode === 'site_manager') {
    try {
      const j = await cloudGet(c, '/ea/isp-metrics/5m?duration=24h');
      const rows = list(j).filter((r: any) => !c.console_id || r.hostId === c.console_id);
      const periods = rows.flatMap((r: any) => r.periods || []).sort((a: any, b: any) => String(a.metricTime).localeCompare(String(b.metricTime)));
      const last = periods.slice(-6).map((p: any) => p.data?.wan || {});
      if (last.length) {
        caps.isp_metrics = true;
        const avg = (k: string) => { const v = last.map((w: any) => num(w[k])).filter((x: any) => x !== null) as number[]; return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
        isp = { avg_latency_ms: avg('avgLatency'), max_latency_ms: avg('maxLatency'), packet_loss_pct: avg('packetLoss'), uptime_pct: avg('uptime'), down_kbps: avg('download_kbps'), up_kbps: avg('upload_kbps'), isp: last.at(-1)?.ispName || '' };
      }
    } catch { /* early-access endpoint; optional */ }
  }

  return {
    at,
    site_id: c.site_id, site_ref: c.site_ref,
    capabilities: caps,
    devices,
    clients,
    wan,
    isp,
    subsystems,
    alarms: (alarms || []).filter((a: any) => !a.archived).slice(0, 30).map((a: any) => ({ id: a._id, key: a.key, msg: a.msg, time: a.datetime || (a.time ? new Date(a.time).toISOString() : null), device: a.ap_name || a.sw_name || a.gw_name || '' })),
    errors,
  };
}

// ------------------------------------------------------------------ problems

export type Finding = { key: string; severity: 'critical' | 'warning' | 'info'; category: string; title: string; detail: string; device_id?: string; device_name?: string; value?: number | null };

export const DEFAULT_THRESHOLDS = { cpu_warn: 80, cpu_crit: 95, mem_warn: 90, retries_warn: 20, retries_crit: 35, latency_warn: 80, latency_crit: 200, loss_warn: 2, loss_crit: 10, temp_warn: 80, poor_clients_warn: 5 };

/** What's wrong in this snapshot, comparing with the previous one for changes (restarts, flapping, errors). */
export function detect(cur: any, prev: any | null, th = DEFAULT_THRESHOLDS): Finding[] {
  const f: Finding[] = [];
  const prevDev = new Map<string, any>((prev?.devices || []).map((d: any) => [d.id, d]));
  const byMac = new Map<string, any>((cur.devices || []).map((d: any) => [macKey(d.mac), d]));
  const offlineIds = new Set<string>();

  for (const d of cur.devices || []) {
    const p = prevDev.get(d.id);
    const who = { device_id: d.id, device_name: d.name };
    if (!['ONLINE', 'UPGRADING', 'UPDATING', 'PROVISIONING', 'GETTING_READY', 'ADOPTING'].includes(d.state)) {
      offlineIds.add(d.id);
      const crit = d.type === 'gateway' || d.type === 'switch';
      f.push({ key: `offline:${d.id}`, severity: crit || d.state !== 'PENDING_ADOPTION' ? 'critical' : 'warning', category: 'availability', title: `${d.name} is ${d.state.toLowerCase().replace(/_/g, ' ')}`, detail: `${d.model} ${d.ip || ''} (${d.type.replace('_', ' ')})`.trim(), ...who });
      continue;
    }
    if (p && d.uptime_sec !== null && p.uptime_sec !== null && d.uptime_sec + 120 < p.uptime_sec) {
      f.push({ key: `restart:${d.id}:${cur.at}`, severity: 'warning', category: 'stability', title: `${d.name} restarted`, detail: `Uptime went from ${Math.round(p.uptime_sec / 60)} min to ${Math.round(d.uptime_sec / 60)} min.`, ...who });
    }
    if (d.cpu_pct !== null && d.cpu_pct >= th.cpu_warn) f.push({ key: `cpu:${d.id}`, severity: d.cpu_pct >= th.cpu_crit ? 'critical' : 'warning', category: 'performance', title: `High CPU on ${d.name}`, detail: `CPU ${d.cpu_pct}%`, value: d.cpu_pct, ...who });
    if (d.mem_pct !== null && d.mem_pct >= th.mem_warn) f.push({ key: `mem:${d.id}`, severity: 'warning', category: 'performance', title: `High memory on ${d.name}`, detail: `Memory ${d.mem_pct}%`, value: d.mem_pct, ...who });
    if (d.tx_retries_pct !== null && d.tx_retries_pct >= th.retries_warn) f.push({ key: `retries:${d.id}`, severity: d.tx_retries_pct >= th.retries_crit ? 'critical' : 'warning', category: 'wifi', title: `High Wi-Fi retries on ${d.name}`, detail: `TX retries ${d.tx_retries_pct}% — interference, channel overlap or clients at poor range. ${(d.radios || []).map((r: any) => `${r.band} ch${r.channel ?? '?'}${r.util_pct !== null ? ` util ${r.util_pct}%` : ''}${r.retries_pct !== null ? ` retries ${r.retries_pct}%` : ''}${r.clients !== null ? ` ${r.clients} clients` : ''}`).join(', ')}`, value: d.tx_retries_pct, ...who });
    for (const r of d.radios || []) if (r.util_pct !== null && r.util_pct >= 80) f.push({ key: `chutil:${d.id}:${r.band}`, severity: 'warning', category: 'wifi', title: `Busy channel on ${d.name} (${r.band})`, detail: `Channel ${r.channel ?? '?'} is ${r.util_pct}% utilised.`, value: r.util_pct, ...who });
    if ((d.temp_c !== null && d.temp_c >= th.temp_warn) || d.overheating) f.push({ key: `temp:${d.id}`, severity: 'warning', category: 'hardware', title: `${d.name} is running hot`, detail: d.temp_c !== null ? `${d.temp_c}°C` : 'Overheating reported', value: d.temp_c, ...who });
    if (d.satisfaction !== null && d.satisfaction < 60 && d.type === 'access_point') f.push({ key: `sat:${d.id}`, severity: 'warning', category: 'wifi', title: `Poor client experience on ${d.name}`, detail: `Experience score ${d.satisfaction}%`, value: d.satisfaction, ...who });
    if (d.firmware_update) f.push({ key: `fw:${d.id}`, severity: 'info', category: 'maintenance', title: `Firmware update available for ${d.name}`, detail: `Running ${d.firmware || 'unknown'}`, ...who });
    if (p && p.uplink_mac && d.uplink_mac && p.uplink_mac !== d.uplink_mac) {
      const a = byMac.get(macKey(p.uplink_mac))?.name || p.uplink_mac, b = byMac.get(macKey(d.uplink_mac))?.name || d.uplink_mac;
      f.push({ key: `uplinkchg:${d.id}:${cur.at}`, severity: 'warning', category: 'topology', title: `${d.name} changed uplink`, detail: `From ${a} to ${b}${d.uplink_type ? ` (${d.uplink_type})` : ''}. Possible mesh fall-back, loop or cable fault.`, ...who });
    }
    if (d.uplink_type === 'wireless' && d.type === 'access_point') f.push({ key: `mesh:${d.id}`, severity: 'info', category: 'topology', title: `${d.name} is meshed (wireless uplink)`, detail: 'Wireless uplinks halve throughput; check if it should be wired.', ...who });

    const pPorts = new Map<any, any>((p?.ports || []).map((x: any) => [x.idx, x]));
    for (const port of d.ports || []) {
      const pp = pPorts.get(port.idx);
      const label = `${d.name} port ${port.idx}${port.name && !/^port \d+$/i.test(port.name) ? ` (${port.name})` : ''}`;
      if (pp && pp.up !== null && port.up !== null && pp.up !== port.up) f.push({ key: `flap:${d.id}:${port.idx}:${cur.at}`, severity: 'warning', category: 'ports', title: `${label} went ${port.up ? 'up' : 'down'}`, detail: 'Link state changed since the last check.', ...who });
      if (pp) {
        const errs = ((port.rx_errors ?? 0) + (port.tx_errors ?? 0)) - ((pp.rx_errors ?? 0) + (pp.tx_errors ?? 0));
        if (errs > 50) f.push({ key: `porterr:${d.id}:${port.idx}`, severity: errs > 1000 ? 'critical' : 'warning', category: 'ports', title: `Errors on ${label}`, detail: `${errs} new packet errors since the last check — suspect cable, patch lead or duplex mismatch.`, value: errs, ...who });
      }
      if (port.up && port.speed && port.max_speed && port.speed < port.max_speed && port.speed <= 100 && (port.uplink || port.speed === 10)) f.push({ key: `speed:${d.id}:${port.idx}`, severity: 'warning', category: 'ports', title: `${label} linked at ${port.speed} Mbps`, detail: `Capable of ${port.max_speed} Mbps${port.full_duplex === false ? ', half duplex' : ''}. Usually a damaged cable or bad termination.`, ...who });
      if (port.stp_state && ['blocking', 'discarding'].includes(String(port.stp_state).toLowerCase()) && !(pp && String(pp.stp_state).toLowerCase() === String(port.stp_state).toLowerCase())) f.push({ key: `stp:${d.id}:${port.idx}`, severity: 'warning', category: 'ports', title: `STP blocking ${label}`, detail: 'Spanning tree is blocking this port — possible loop.', ...who });
    }
  }

  // Devices that disappeared from the list altogether.
  for (const [id, p] of prevDev) if (!(cur.devices || []).some((d: any) => d.id === id)) f.push({ key: `missing:${id}`, severity: 'warning', category: 'availability', title: `${p.name} is no longer listed`, detail: 'Removed or forgotten from the controller.', device_id: id, device_name: p.name });

  const w = cur.wan;
  if (w) {
    if (w.status && w.status !== 'ok') f.push({ key: 'wan:status', severity: 'critical', category: 'internet', title: `WAN status: ${w.status}`, detail: `ISP ${w.isp || 'unknown'} ${w.wan_ip || ''}`.trim() });
    if (w.wan_ip && isPrivateIp(w.wan_ip)) f.push({ key: 'wan:doublenat', severity: 'info', category: 'internet', title: 'Gateway is behind another router (double NAT)', detail: `WAN address ${w.wan_ip} is private${w.isp ? ` (${w.isp})` : ''}. VPNs, VoIP, port forwards and gaming can break; consider putting the ISP router in bridge/modem mode${/^100\./.test(w.wan_ip) ? ' — this one looks like ISP carrier-grade NAT' : ''}.` });
    if (w.internet && w.internet !== 'ok') f.push({ key: 'wan:internet', severity: 'critical', category: 'internet', title: `Internet check: ${w.internet}`, detail: 'The gateway cannot reach the internet test hosts.' });
    if (w.latency_ms !== null && w.latency_ms >= th.latency_warn) f.push({ key: 'wan:latency', severity: w.latency_ms >= th.latency_crit ? 'critical' : 'warning', category: 'internet', title: `High internet latency`, detail: `${w.latency_ms} ms`, value: w.latency_ms });
    if (prev?.wan && w.drops !== null && prev.wan.drops !== null && w.drops > prev.wan.drops) f.push({ key: `wan:drop:${cur.at}`, severity: 'critical', category: 'internet', title: 'Internet connection dropped', detail: `${w.drops - prev.wan.drops} drop(s) since the last check.` });
  }
  const i = cur.isp;
  if (i) {
    if (i.packet_loss_pct !== null && i.packet_loss_pct >= th.loss_warn) f.push({ key: 'isp:loss', severity: i.packet_loss_pct >= th.loss_crit ? 'critical' : 'warning', category: 'internet', title: 'Packet loss on the internet link', detail: `${i.packet_loss_pct}% average over the last 30 min (${i.isp || 'ISP'})`, value: i.packet_loss_pct });
    if (!w && i.avg_latency_ms !== null && i.avg_latency_ms >= th.latency_warn) f.push({ key: 'isp:latency', severity: i.avg_latency_ms >= th.latency_crit ? 'critical' : 'warning', category: 'internet', title: 'High internet latency', detail: `${i.avg_latency_ms} ms average, max ${i.max_latency_ms ?? '?'} ms`, value: i.avg_latency_ms });
    if (i.uptime_pct !== null && i.uptime_pct < 99.5) f.push({ key: 'isp:uptime', severity: 'warning', category: 'internet', title: 'Internet outages in the last 30 min', detail: `WAN uptime ${i.uptime_pct}%`, value: i.uptime_pct });
  }
  if ((cur.clients?.poor || []).length >= th.poor_clients_warn) f.push({ key: 'clients:poor', severity: 'warning', category: 'wifi', title: `${cur.clients.poor.length} Wi-Fi clients with a poor connection`, detail: 'Weak signal, low experience score or heavy retries. Check AP placement, transmit power and band steering.', value: cur.clients.poor.length });
  if (prev?.clients?.total >= 10 && cur.clients?.total < prev.clients.total * 0.5) f.push({ key: `clients:drop:${cur.at}`, severity: 'warning', category: 'wifi', title: 'Client count fell sharply', detail: `${prev.clients.total} → ${cur.clients.total} connected clients.` });
  for (const a of cur.alarms || []) f.push({ key: `alarm:${a.id}`, severity: 'warning', category: 'alarm', title: a.msg || a.key, detail: `${a.device ? `${a.device} · ` : ''}${a.time || ''}` });
  return f;
}

// ------------------------------------------------------------------ actions

export const ACTIONS: Record<string, string> = {
  restart_device: 'Restart a device',
  power_cycle_port: 'Power-cycle a PoE port (restarts whatever is plugged in)',
  locate_device: 'Flash a device LED so it can be found on site',
  reconnect_client: 'Disconnect a Wi-Fi client so it reconnects',
};

export async function deviceAction(c: Conn, action: string, a: { device_id?: string; port_idx?: number; mac?: string; on?: boolean }) {
  const S = `/integration/v1/sites/${encodeURIComponent(c.site_id || '')}`;
  const L = `/api/s/${encodeURIComponent(c.site_ref || 'default')}`;
  if (action === 'restart_device') {
    if (!a.device_id) throw new UnifiError('device_id is needed');
    return await netPost(c, `${S}/devices/${encodeURIComponent(a.device_id)}/actions`, { action: 'RESTART' });
  }
  if (action === 'power_cycle_port') {
    if (!a.device_id || !Number.isFinite(Number(a.port_idx))) throw new UnifiError('device_id and port_idx are needed');
    return await netPost(c, `${S}/devices/${encodeURIComponent(a.device_id)}/interfaces/ports/${Number(a.port_idx)}/actions`, { action: 'POWER_CYCLE' });
  }
  if (action === 'locate_device') {
    if (!a.mac) throw new UnifiError('mac is needed');
    return await netPost(c, `${L}/cmd/devmgr`, { cmd: a.on === false ? 'unset-locate' : 'set-locate', mac: a.mac.toLowerCase() });
  }
  if (action === 'reconnect_client') {
    if (!a.mac) throw new UnifiError('mac is needed');
    return await netPost(c, `${L}/cmd/stamgr`, { cmd: 'kick-sta', mac: a.mac.toLowerCase() });
  }
  throw new UnifiError(`Unknown action ${action}`);
}

/** Read-only passthrough to the Network API, for AI tools that want to dig deeper. GET only. */
export async function rawGet(c: Conn, path: string) {
  const p = String(path || '').trim();
  if (!/^\/(integration\/v1|api\/s\/[^/]+|v2\/api\/site\/[^/]+)\//.test(p) || p.includes('..')) {
    throw new UnifiError('path must start with /integration/v1/, /api/s/{site}/ or /v2/api/site/{site}/');
  }
  if (/\/(cmd|upd|set|login|logout)\b/.test(p)) throw new UnifiError('Only read endpoints are allowed');
  const site = c.site_ref || 'default';
  return await netGet(c, p.replace('{site}', site).replace('{siteId}', c.site_id || ''));
}
