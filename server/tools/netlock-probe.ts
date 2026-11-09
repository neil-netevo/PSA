// Read-only probe of the NetLock Public API, used to check the PSA's RMM code against the
// real responses of this server. Makes GET requests only and changes nothing (unless --action).
//
//   docker compose exec app deno task netlock-probe > netlock-probe.json
//   docker compose exec app deno task netlock-probe --action > /dev/null   (prints the action shape)
//
// Lists are cut to 2 items, long text is shortened and anything that looks like a secret
// (keys, tokens, passwords, recovery keys) is replaced, so the file is safe to share.

const base = (Deno.env.get("NETLOCK_RMM_URL") || "").replace(/\/$/, "");
const token = (Deno.env.get("NETLOCK_RMM_API_TOKEN") || "").trim();
if (!base || !token) {
  console.error("Set NETLOCK_RMM_URL and NETLOCK_RMM_API_TOKEN in .env first.");
  Deno.exit(1);
}

const SECRET = /(token|secret|password|passwd|recovery|apikey|api_key|accesskey|access_key|privatekey|hash|connectorurl|webhookurl|botToken)/i;

function trim(v: any, depth = 0): any {
  if (Array.isArray(v)) return v.slice(0, 2).map((x) => trim(x, depth + 1)).concat(v.length > 2 ? [`…${v.length - 2} more`] : []);
  if (v && typeof v === "object") {
    const o: any = {};
    for (const [k, x] of Object.entries(v)) {
      o[k] = SECRET.test(k) && typeof x === "string" && x ? "«redacted»" : trim(x, depth + 1);
    }
    return o;
  }
  if (typeof v === "string" && v.length > 300) return v.slice(0, 300) + "…";
  return v;
}

const out: Record<string, any> = {};
async function get(path: string) {
  try {
    const r = await fetch(base + path, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
    const text = await r.text();
    let body: any = text;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    out[path] = { status: r.status, body: trim(body) };
    return r.ok ? body : null;
  } catch (e) {
    out[path] = { error: (e as Error).message };
    return null;
  }
}
const items = (b: any): any[] => (Array.isArray(b) ? b : b?.items || b?.data || b?.results || []);

await get("/v1/version");
await get("/v1/me");
await get("/v1/platform/health");
const tenants = items(await get("/v1/tenants"));
await get("/v1/locations");
await get("/v1/groups");
const devices = items(await get("/v1/devices?pageSize=2"));
await get("/v1/devices?limit=2");
await get("/v1/devices/map");
await get("/v1/events?pageSize=2");
await get("/v1/events/summary");
await get("/v1/custom-fields");
await get("/v1/updates");
await get("/v1/patch-compliance");
await get("/v1/patch-jobs");
await get("/v1/patch-runs");
await get("/v1/patch-auto-approval-rules");
await get("/v1/patch-auto-approval-log");
await get("/v1/vulnerabilities");
await get("/v1/scripts");
await get("/v1/jobs");
await get("/v1/sensors");
const policies = items(await get("/v1/policies"));
await get("/v1/automations");
await get("/v1/maintenance-windows");
await get("/v1/enrollment/pending");
await get("/v1/uptime-monitors");
await get("/v1/agent-packages");
await get("/v1/software-deployments");
await get("/v1/reports");
await get("/v1/report-templates");
await get("/v1/webhooks");
if (tenants[0]?.id) await get(`/v1/tenants/${tenants[0].id}`);
if (policies[0]?.id) await get(`/v1/policies/${policies[0].id}`);
const id = devices.find((d: any) => d.online)?.id ?? devices[0]?.id;
if (id) {
  for (const p of ["", "/inventory", "/inventory/software", "/inventory/disks", "/inventory/antivirus", "/events",
    "/updates", "/update-history", "/sensors", "/custom-fields", "/vulnerabilities", "/antivirus", "/processes"]) {
    await get(`/v1/devices/${id}${p}`);
  }
}

console.log(JSON.stringify({ probed_at: new Date().toISOString(), base, results: out }, null, 2));

// Optional: `deno task netlock-probe --action` also sends one harmless "refresh policy" (sync)
// to the first online device and records what the action and its status look like.
if (Deno.args.includes("--action")) {
  const r0 = await fetch(`${base}/v1/devices?online=true&pageSize=1`, { headers: { Authorization: `Bearer ${token}` } });
  const online = items(await r0.json().catch(() => null))[0];
  if (!online) console.error("--action: no device is online right now, so nothing was sent.");
  if (online) {
    const r = await fetch(`${base}/v1/devices/${online.id}/actions/sync`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: "{}",
    });
    const sent = await r.json().catch(() => null);
    const action: any = { status: r.status, body: trim(sent) };
    const id = sent?.actionId ?? sent?.id;
    if (id) {
      await new Promise((res) => setTimeout(res, 4000));
      const s = await fetch(`${base}/v1/device-actions/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      action.statusCheck = { status: s.status, body: trim(await s.json().catch(() => null)) };
    }
    console.error(JSON.stringify({ action }, null, 2));
  }
}
