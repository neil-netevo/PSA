// ThreatDown OneView (MSP, multi-tenant) client. Reads (GETs and list-style POST searches), plus
// two writes that staff confirm on the client's service first: creating a client's site
// (createSite) and adding a plan's products to it (shared/threatdownProducts.ts). Writes use a
// token with the "write" scope; the API client needs that ticked in OneView → Integrate.
//
// .env: THREATDOWN_MODE=oneview, THREATDOWN_CLIENT_ID, THREATDOWN_CLIENT_SECRET
//       THREATDOWN_API_URL (optional; default https://api.threatdown.com)
//
// The public docs disagree on the host and token path, so the first token request tries the
// known variants and remembers the one that works. `deno task threatdown-probe` shows what the
// real tenant returns.

const env = (k: string) => (Deno.env.get(k) ?? "").trim();

export function threatdownConfig() {
  return {
    mode: (env("THREATDOWN_MODE") || "oneview").toLowerCase(),
    clientId: env("THREATDOWN_CLIENT_ID"),
    clientSecret: env("THREATDOWN_CLIENT_SECRET"),
    baseUrl: (env("THREATDOWN_API_URL") || "https://api.threatdown.com").replace(/\/$/, ""),
  };
}

export function isConfigured() {
  const c = threatdownConfig();
  return !!(c.clientId && c.clientSecret);
}

export class ThreatDownError extends Error {
  constructor(message: string, public status = 0, public detail = "") { super(message); }
}

// One token per scope: "read" for everything, "read write" only for the calls that change OneView.
const cache = new Map<string, { token: string; base: string; expires: number }>();
let knownBase = "";

async function requestToken(base: string, path: string, id: string, secret: string, scope: string) {
  return await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope }),
    signal: AbortSignal.timeout(20_000),
  });
}

/** Bearer token for OneView, cached until a minute before it expires. */
export async function getToken(scope = "read"): Promise<{ token: string; base: string }> {
  const c = threatdownConfig();
  if (c.mode !== "oneview") throw new ThreatDownError(`THREATDOWN_MODE is "${c.mode}"; only "oneview" is supported`);
  if (!c.clientId || !c.clientSecret) {
    throw new ThreatDownError("ThreatDown is not configured: set THREATDOWN_CLIENT_ID and THREATDOWN_CLIENT_SECRET in .env");
  }
  const hit = cache.get(scope);
  if (hit && hit.expires > Date.now() + 60_000) return hit;

  const bases = [...new Set([knownBase, c.baseUrl, "https://api.threatdown.com", "https://api.malwarebytes.com"].filter(Boolean))];
  const paths = ["/oneview/oauth2/token", "/oauth2/token"];
  let last = "";
  for (const base of bases) {
    for (const path of paths) {
      let r: Response;
      try { r = await requestToken(base, path, c.clientId, c.clientSecret, scope); }
      catch (e) { last = `${base}${path}: ${(e as Error).message}`; continue; }
      const text = await r.text();
      if (r.ok) {
        let j: any = {};
        try { j = JSON.parse(text); } catch { /* not JSON */ }
        if (j.access_token) {
          const t = { token: j.access_token, base, expires: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
          cache.set(scope, t); knownBase = base;
          return t;
        }
      }
      if (r.status === 401 || r.status === 400 && /invalid_client/i.test(text)) {
        throw new ThreatDownError(
          "ThreatDown rejected the client ID or secret (401). Check them under OneView → Integrate, " +
          "or create a new OAuth client there and update .env.", r.status, text.slice(0, 300));
      }
      last = `${base}${path}: ${r.status} ${text.slice(0, 200)}`;
    }
  }
  throw new ThreatDownError(`Could not get a ThreatDown token. Last response: ${last}`);
}

async function call(method: "GET" | "POST" | "PUT", path: string, body?: any, scope = "read"): Promise<any> {
  const { token, base } = await getToken(scope);
  const r = await fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await r.text();
  if (!r.ok) {
    if (r.status === 401) cache.delete(scope);
    if (r.status === 403 && scope !== "read") {
      throw new ThreatDownError("ThreatDown refused the change (403). The PSA's API client in OneView → Integrate needs write access, " +
        "and the user it acts as needs permission to create and manage sites.", r.status, text.slice(0, 500));
    }
    throw new ThreatDownError(`ThreatDown ${method} ${path} → ${r.status}`, r.status, text.slice(0, 500));
  }
  try { return JSON.parse(text); } catch { return text; }
}
export const tdGet = (path: string) => call("GET", path);
export const tdPost = (path: string, body: any) => call("POST", path, body); // list-style searches (read)
export const tdPostWrite = (path: string, body: any) => call("POST", path, body, "read write");
export const tdPut = (path: string, body: any) => call("PUT", path, body, "read write");

/** First array found in a response: the list itself or {sites|endpoints|machines|items|data|results}. */
export function listOf(data: any): any[] {
  if (Array.isArray(data)) return data;
  for (const k of ["sites", "endpoints", "machines", "items", "data", "results"]) {
    if (Array.isArray(data?.[k])) return data[k];
  }
  return [];
}
const nextCursor = (d: any) => d?.next_cursor || d?.nextCursor || d?.pagination?.next_cursor || "";

// ---------------------------------------------------------------- sites

export type TdSite = { id: string; name: string; nebula_account_id: string; endpoint_count: number | null; raw: any };

export function normaliseSite(s: any): TdSite {
  return {
    id: String(s.id ?? s.site_id ?? s.account_id ?? ""),
    name: String(s.company_name ?? s.name ?? s.site_name ?? s.account_name ?? ""),
    nebula_account_id: String(s.nebula_account_id ?? s.account_id ?? s.nebula_account?.id ?? ""),
    endpoint_count: s.endpoint_count ?? s.endpoints_count ?? s.total_endpoints ?? s.machine_count ?? null,
    raw: s,
  };
}

export async function listSites(): Promise<TdSite[]> {
  const out: any[] = [];
  let cursor = "";
  for (let page = 0; page < 50; page++) {
    const q = new URLSearchParams({ page_size: "200" });
    if (cursor) q.set("next_cursor", cursor);
    const d = await tdGet(`/oneview/v1/sites?${q}`);
    out.push(...listOf(d));
    cursor = nextCursor(d);
    if (!cursor) break;
  }
  return out.map(normaliseSite).filter((s) => s.id);
}

// ---------------------------------------------------------------- endpoints

export type TdEndpoint = {
  id: string; hostname: string; serial: string; os: string; last_seen: string | null;
  agent_version: string; protected: boolean | null; raw: any;
};

// Shape checked against our tenant (15 Nov 2026): { machine: {id, last_seen_at, online, ...},
// agent: {host_name, serial_number, os_info, engine_version, machine_id, ...}, display_name,
// connected, protection_status (string) }.
export function normaliseEndpoint(e: any): TdEndpoint {
  const m = e.machine ?? {};
  const a = e.agent ?? {};
  const os = a.os_info ?? {};
  const ps = typeof e.protection_status === "string" ? e.protection_status.toLowerCase() : "";
  return {
    id: String(m.id ?? a.machine_id ?? e.id ?? ""),
    hostname: String(a.host_name ?? e.display_name ?? a.fully_qualified_host_name ?? ""),
    serial: String(a.serial_number ?? ""),
    os: typeof os === "string" ? os : String(os.os_release_name ?? os.os_type ?? os.name ?? ""),
    last_seen: m.last_seen_at ?? m.last_day_seen ?? m.last_active ?? null,
    agent_version: String(a.engine_version ?? a.service_version ?? ""),
    protected: ps ? !/(unprotected|not_protected|disabled|off|at_risk)/.test(ps) : null,
    raw: e,
  };
}

/**
 * Endpoints of one OneView site. The search takes the site's Nebula account id
 * (sites[].nebula_account_id), not the OneView site id, which the API refuses with 403.
 */
export async function listSiteEndpoints(nebulaAccountId: string): Promise<TdEndpoint[]> {
  if (!nebulaAccountId) throw new ThreatDownError("This ThreatDown site has no Nebula account id");
  const out: any[] = [];
  let cursor = "";
  for (let page = 0; page < 50; page++) {
    const d = await tdPost(`/oneview/v1/endpoints`, { account_ids: [nebulaAccountId], page_size: 500, ...(cursor ? { next_cursor: cursor } : {}) });
    out.push(...listOf(d));
    cursor = nextCursor(d);
    if (!cursor) break;
  }
  return out.map(normaliseEndpoint).filter((e) => e.id || e.hostname);
}

/** A site by its OneView id (endpoint searches need its Nebula account id). */
export async function getSite(siteId: string): Promise<TdSite | null> {
  return (await listSites()).find((s) => s.id === siteId) ?? null;
}

/**
 * Who owns new sites: THREATDOWN_SITE_OWNER (comma-separated emails) if set, otherwise whoever
 * owns most of the existing sites (the MSP's OneView admins).
 */
export function siteOwners(sites: TdSite[]): string[] {
  const set = env("THREATDOWN_SITE_OWNER").split(",").map((s) => s.trim()).filter(Boolean);
  if (set.length) return set;
  const n = new Map<string, number>();
  for (const s of sites) for (const o of s.raw?.account_owner || []) {
    const e = String(typeof o === "string" ? o : o?.email || "").trim().toLowerCase();
    if (e) n.set(e, (n.get(e) || 0) + 1);
  }
  const top = Math.max(0, ...n.values());
  return [...n].filter(([, c]) => c === top && c > 0).map(([e]) => e);
}

/** Create a OneView site for a customer. The contact is the customer's; owners are OneView users. */
export async function createSite(o: { company_name: string; firstname: string; lastname: string; email: string; account_owner: string[] }): Promise<TdSite> {
  const r = await call("POST", "/oneview/v1/sites", o, "read write");
  const site = normaliseSite(r || {});
  if (!site.id) throw new ThreatDownError("ThreatDown did not return the new site's id.", 0, JSON.stringify(r).slice(0, 300));
  return site;
}

// ---------------------------------------------------------------- matching helpers

const SUFFIX = /\b(ltd|limited|plc|llp|llc|inc|co|company|group|uk|the|and|&)\b/g;
export function normName(s: string) {
  return (s || "").toLowerCase().replace(/[.,'’()\-_/]/g, " ").replace(SUFFIX, " ").replace(/\s+/g, " ").trim();
}
/** 1 = exact after normalising, 0.8 = one contains the other, else word overlap (Jaccard). */
export function nameScore(a: string, b: string) {
  const x = normName(a), y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if ((x.length >= 4 && y.includes(x)) || (y.length >= 4 && x.includes(y))) return 0.8;
  const A = new Set(x.split(" ")), B = new Set(y.split(" "));
  const inter = [...A].filter((w) => B.has(w)).length;
  return inter / new Set([...A, ...B]).size;
}
export function normHost(s: string) {
  return (s || "").toLowerCase().split(".")[0].trim();
}
export function normSerial(s: string) {
  const v = (s || "").toUpperCase().replace(/\s+/g, "");
  return /^(|0+|NONE|N\/A|DEFAULTSTRING|TOBEFILLEDBYO\.E\.M\.|SYSTEMSERIALNUMBER|123456789)$/.test(v) ? "" : v;
}

/** PSA assets that should carry the ThreatDown agent: active computers (or already linked / in NetLock). */
export function agentCandidates(assets: any[]) {
  const COMPUTER = /^(Desktop|Laptop|Server)$/;
  return assets.filter((a: any) =>
    !['Retired', 'Lost/Stolen', 'Donor'].includes(a.status) &&
    (a.rmm_node_id || a.threatdown_endpoint_id || COMPUTER.test(a.asset_type || '')));
}

/** Matches a site's endpoints to a client's assets: saved link, then hostname, then serial. */
export function matchEndpointsToAssets(endpoints: TdEndpoint[], assets: any[]) {
  const candidates = agentCandidates(assets);
  const byHost = new Map<string, any>(), bySerial = new Map<string, any>(), byLinked = new Map<string, any>();
  for (const a of candidates) {
    const h = normHost(a.name); if (h && !byHost.has(h)) byHost.set(h, a);
    const s = normSerial(a.serial_number); if (s && !bySerial.has(s)) bySerial.set(s, a);
    if (a.threatdown_endpoint_id) byLinked.set(a.threatdown_endpoint_id, a);
  }
  const used = new Set<string>();
  const matched: any[] = [], threatdown_only: any[] = [];
  for (const e of endpoints) {
    let a = byLinked.get(e.id), how = 'linked';
    if (!a || used.has(a.id)) { a = byHost.get(normHost(e.hostname)); how = 'hostname'; }
    if (!a || used.has(a.id)) { a = bySerial.get(normSerial(e.serial)); how = 'serial'; }
    const ep = { id: e.id, hostname: e.hostname, serial: e.serial, os: e.os, last_seen: e.last_seen, agent_version: e.agent_version, protected: e.protected };
    if (a && !used.has(a.id)) {
      used.add(a.id);
      matched.push({ endpoint: ep, asset: { id: a.id, name: a.name, serial_number: a.serial_number || '', netlock: !!a.rmm_node_id },
        matched_by: how, linked: a.threatdown_endpoint_id === e.id });
    } else {
      threatdown_only.push(ep);
    }
  }
  const unprotected = candidates.filter((a: any) => !used.has(a.id)).map((a: any) => ({
    id: a.id, name: a.name, asset_type: a.asset_type || '', serial_number: a.serial_number || '',
    netlock: !!a.rmm_node_id, stale_link: !!a.threatdown_endpoint_id,
  }));
  return { matched, unprotected, threatdown_only, candidates };
}

// ---------------------------------------------------------------- detections

export type TdDetection = {
  id: string; account_id: string; machine_id: string; machine_name: string; threat_name: string;
  category: string; status: string; action_taken: string; path: string; detected_at: string; reported_at: string; handled: boolean;
};
const HANDLED = /(quarantin|remov|clean|delet|block|resolv)/i;

export function normaliseDetection(d: any): TdDetection {
  const status = String(d.status ?? ''), action = String(d.action_taken ?? '');
  return {
    id: String(d.detection_id ?? d.id ?? ''),
    account_id: String(d.account_id ?? ''),
    machine_id: String(d.machine_id ?? ''),
    machine_name: String(d.machine_name ?? d.host_name ?? ''),
    threat_name: String(d.threat_name ?? ''),
    category: String(d.category ?? ''),
    status, action_taken: action,
    path: String(d.path ?? ''),
    detected_at: d.scanned_at ?? d.reported_at ?? '',
    reported_at: d.reported_at ?? d.scanned_at ?? '',
    handled: HANDLED.test(status) || HANDLED.test(action),
  };
}

/** All detections for the given Nebula account ids (paged; newest data first if the API sorts that way). */
export async function listDetections(accountIds: string[], maxPages = 40): Promise<TdDetection[]> {
  if (!accountIds.length) return [];
  const out: any[] = [];
  let cursor = '';
  for (let page = 0; page < maxPages; page++) {
    const d = await tdPost(`/oneview/v1/detections`, { account_ids: accountIds, page_size: 500, ...(cursor ? { next_cursor: cursor } : {}) });
    out.push(...(Array.isArray(d?.detections) ? d.detections : listOf(d)));
    cursor = nextCursor(d);
    if (!cursor) break;
  }
  return out.map(normaliseDetection).filter((x) => x.id);
}
