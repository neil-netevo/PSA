/**
 * NetLock RMM Public API client (https://<nl-backend>/v1), shared by the netlock function
 * (the RMM pages), the sync/poll/alert functions and the managed-client report.
 * .env: NETLOCK_RMM_URL=https://nl-backend.netevo.co.uk  NETLOCK_RMM_API_TOKEN=nlk_…
 * (token from NetLock console → Settings → API tokens).
 */

export function getApiConfig() {
  const url = (Deno.env.get("NETLOCK_RMM_URL") || "").trim().replace(/\/$/, "").replace(/\/v1$/, "");
  const token = (Deno.env.get("NETLOCK_RMM_API_TOKEN") || "").trim();
  return { url, token };
}

/** An error from the NetLock API, with its problem-details code (e.g. device_offline). */
export class NetLockApiError extends Error {
  status: number; code: string; detail: string;
  constructor(status: number, path: string, body: any) {
    const detail = typeof body === "string" ? body : (body?.detail || body?.title || JSON.stringify(body));
    super(`NetLock ${status}${body?.code ? ` ${body.code}` : ""} on ${path}: ${String(detail).slice(0, 300)}`);
    this.status = status; this.code = body?.code || ""; this.detail = String(detail || "");
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One request to the NetLock Public API (https://<backend>/v1/...).
 * Retries rate limits (429, honouring Retry-After) and brief server errors.
 * POST actions get an Idempotency-Key so a retry never runs a command twice.
 */
export async function apiRequest(method: string, path: string, token?: string, body?: any, opts: { idempotencyKey?: string } = {}) {
  const { url, token: envToken } = getApiConfig();
  const tok = token || envToken;
  if (!url) throw new Error("NETLOCK_RMM_URL is not set.");
  if (!tok) throw new Error("NETLOCK_RMM_API_TOKEN is not set.");
  const headers: Record<string, string> = { Authorization: `Bearer ${tok}`, Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method === "POST") headers["Idempotency-Key"] = opts.idempotencyKey || crypto.randomUUID();
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${url}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) {
      if (attempt < 2) { await sleep(1000 * (attempt + 1)); continue; }
      throw new Error(`NetLock unreachable at ${url}: ${(e as Error).message}`);
    }
    if ((res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) && attempt < 3) {
      const ra = Number(res.headers.get("retry-after")) || (attempt + 1) * 2;
      await sleep(Math.min(ra, 30) * 1000);
      continue;
    }
    const text = await res.text().catch(() => "");
    let data: any = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!res.ok) throw new NetLockApiError(res.status, path, data);
    return data ?? { success: true };
  }
}

export const apiGet = (path: string, token?: string) => apiRequest("GET", path, token);
export const apiPost = (path: string, token?: string, body: any = {}, opts: { idempotencyKey?: string } = {}) => apiRequest("POST", path, token, body, opts);
export const apiPatch = (path: string, token?: string, body: any = {}) => apiRequest("PATCH", path, token, body);
export const apiPut = (path: string, token?: string, body: any = {}) => apiRequest("PUT", path, token, body);
export const apiDelete = (path: string, token?: string) => apiRequest("DELETE", path, token);

function withParam(path: string, key: string, value: string | number) {
  const [base, qs = ""] = path.split("?");
  const p = new URLSearchParams(qs);
  p.set(key, String(value));
  return `${base}?${p.toString()}`;
}

/** NetLock sends platform in lower case (windows); the PSA's screens use Windows / Linux / MacOS. */
export function platformName(p: any): string {
  const v = String(p || "").toLowerCase();
  return v === "windows" ? "Windows" : v === "linux" ? "Linux" : v === "macos" ? "MacOS" : v === "android" ? "Android" : v === "ios" ? "iOS" : String(p || "");
}

/**
 * Every item of a list endpoint. Handles both kinds of NetLock list:
 * page-numbered ({items, page, totalPages, hasMore}) and cursor ({items, nextCursor, hasMore}).
 * maxItems stops early on very large lists.
 */
export async function apiGetAll(path: string, token?: string, maxItems = 5000): Promise<any[]> {
  const out: any[] = [];
  let first = await apiGet(withParam(path, "pageSize", 100), token);
  out.push(...toArray(first));
  if (first?.nextCursor !== undefined) {
    let cursor = first.nextCursor;
    while (cursor && first?.hasMore !== false && out.length < maxItems) {
      first = await apiGet(withParam(withParam(path, "pageSize", 100), "cursor", cursor), token);
      out.push(...toArray(first));
      cursor = first?.nextCursor;
    }
  } else {
    let page = 1;
    while (first?.hasMore && out.length < maxItems) {
      page++;
      first = await apiGet(withParam(withParam(path, "pageSize", 100), "page", page), token);
      const items = toArray(first);
      if (!items.length) break;
      out.push(...items);
    }
  }
  return out.slice(0, maxItems);
}

export function toArray(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (!data) return [];
  return data.items || data.data || data.results || data.values || [];
}
