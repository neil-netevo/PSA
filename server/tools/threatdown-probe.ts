// Read-only probe of the ThreatDown OneView API, to check the PSA's ThreatDown code against the
// real responses for our tenant. Changes nothing in ThreatDown.
//
//   docker compose exec app deno task threatdown-probe > threatdown-probe.json
//
// Lists are cut to 2 items, long text is shortened and anything that looks like a secret is
// replaced, so the file is safe to share.

import {
  getToken, isConfigured, listOf, listSiteEndpoints, normaliseSite, tdGet, threatdownConfig,
} from "../../base44/shared/threatdownApi.ts";

if (!isConfigured()) {
  console.error("Set THREATDOWN_CLIENT_ID and THREATDOWN_CLIENT_SECRET in .env first.");
  Deno.exit(1);
}

const SECRET = /(token|secret|password|passwd|apikey|api_key|accesskey|access_key|privatekey|license_key|install_token)/i;
function trim(v: any): any {
  if (Array.isArray(v)) return v.slice(0, 2).map(trim).concat(v.length > 2 ? [`…${v.length - 2} more`] : []);
  if (v && typeof v === "object") {
    const o: any = {};
    for (const [k, x] of Object.entries(v)) o[k] = SECRET.test(k) && typeof x === "string" && x ? "«redacted»" : trim(x);
    return o;
  }
  if (typeof v === "string" && v.length > 300) return v.slice(0, 300) + "…";
  return v;
}

const out: Record<string, any> = {};
try {
  const { base } = await getToken();
  out.token = { ok: true, base, mode: threatdownConfig().mode };
  const sitesRaw = await tdGet("/oneview/v1/sites?page_size=200");
  out["GET /oneview/v1/sites"] = { count: listOf(sitesRaw).length, body: trim(sitesRaw) };
  const sites = listOf(sitesRaw).map(normaliseSite);
  out.sites_normalised = sites.map((s) => ({ id: s.id, name: s.name, endpoint_count: s.endpoint_count }));
  const first = sites.find((s) => s.raw?.workstation_installed || s.raw?.server_installed) ?? sites[0];
  if (first) {
    const eps = await listSiteEndpoints(first.nebula_account_id);
    out[`endpoints of site "${first.name}"`] = {
      count: eps.length,
      normalised: trim(eps.map(({ raw: _r, ...e }) => e)),
      raw: trim(eps.map((e) => e.raw)),
    };
  }
} catch (e: any) {
  out.error = { message: e.message, status: e.status, detail: e.detail };
}
console.log(JSON.stringify(out, null, 2));
