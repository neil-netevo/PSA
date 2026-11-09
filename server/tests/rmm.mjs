// Checks the RMM backend (netlock function + sync/poll/alert functions) against a NetLock
// API (real or the mock). Run from the repo root:
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... node server/tests/rmm.mjs
// Read-only against NetLock unless WRITE=1 (the mock accepts writes).
import { createClient } from "@base44/sdk";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
const WRITE = process.env.WRITE === "1";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: process.env.APP_ID ?? "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: process.env.APP_ID ?? "clickit-support", serverUrl: BASE, token: login.access_token });
const nl = async (payload) => (await b.functions.invoke("netlock", payload)).data;
const api = (method, path, body, extra = {}) => nl({ action: "api", method, path, body, ...extra });

const t = await nl({ action: "test" });
ok(t.success && t.token_name, `test: ${t.message}`);
const ov = await nl({ action: "overview" });
ok(ov.success && Array.isArray(ov.devices) && ov.counts.total === ov.devices.length, `overview: ${ov.counts?.total} devices, ${ov.counts?.online} online, compliance ${ov.compliance?.compliancePct}%`);
const all = await api("GET", "/v1/tenants", null, { all: true });
ok(all.success && all.items.length > 0, `paged list: ${all.items.length} tenants`);
const d = ov.devices.find((x) => x.online) || ov.devices[0];
for (const p of [`/v1/devices/${d.id}`, `/v1/devices/${d.id}/inventory/software`, `/v1/devices/${d.id}/updates?status=available`, `/v1/devices/${d.id}/sensors`, "/v1/events?pageSize=5", "/v1/updates?status=available", "/v1/patch-compliance", "/v1/policies", "/v1/automations", "/v1/maintenance-windows", "/v1/patch-runs?pageSize=5"]) {
  const r = await api("GET", p);
  ok(r.success, `GET ${p}${r.success ? "" : ` → ${r.error}`}`);
}
const blocked = await api("GET", `/v1/devices/${d.id}/bitlocker/recovery-keys`).catch((e) => ({ status: e.response?.status }));
ok(blocked.status === 403 || blocked.success === false, "BitLocker keys are blocked");
const bad = await api("GET", "/v1/../etc").catch((e) => ({ status: e.response?.status }));
ok(bad.status === 400 || bad.success === false, "path traversal refused");

if (WRITE) {
  const off = ov.devices.find((x) => !x.online);
  if (off) {
    const r = await api("POST", `/v1/devices/${off.id}/actions/reboot`);
    ok(r.success === false && r.code === "device_offline" && /offline/i.test(r.error), `offline device → friendly error: ${r.error}`);
  }
  const r1 = await api("POST", `/v1/devices/${d.id}/actions/run-command`, { command: "Get-Service", language: "powershell" });
  ok(r1.success && r1.data?.actionId, `run-command → action ${r1.data?.actionId}`);
  const r2 = await api("GET", `/v1/device-actions/${r1.data.actionId}`);
  ok(r2.success, `device-action status ${r2.data?.status}`);
  const r3 = await nl({ action: "patch_update", updateIds: ["KB5127690"] });
  ok(r3.success && r3.started >= 1, `patch_update started on ${r3.started}, failed ${r3.failed}`);
  const r4 = await api("POST", "/v1/patch-auto-approval-rules", { name: "Test rule", platforms: ["Windows"], severities: ["Critical"] });
  ok(r4.success && r4.data?.id, "create auto-approval rule");
  const r5 = await api("POST", "/v1/devices/bulk/move", { ids: [d.id], locationId: d.locationId });
  ok(r5.success, "bulk move");
  for (const action of ["sync_tenants", "sync_devices"]) {
    const s = (await b.functions.invoke("netlockSync", { action })).data;
    ok(s.success, `netlockSync ${action}: ${JSON.stringify(s.results ? { c: s.results.created.length, u: s.results.updated.length, s: s.results.skipped.length } : s.error)}`);
  }
  const s2 = (await b.functions.invoke("netlockSync", { action: "sync_tenants" })).data;
  ok(s2.success && s2.results.created.length === 0, "second tenant sync creates nothing");
  const assets = await b.entities.Asset.filter({ rmm_node_id: `nl_${d.id}` });
  ok(assets.length === 1, `asset for nl_${d.id} exists once`);
  const p = (await b.functions.invoke("netlockPoll", { force: true })).data;
  ok(p.success && p.device_count === ov.devices.length, `poll: ${JSON.stringify(p.results)}`);
  const nodes = await b.entities.RMMNode.filter({ node_id: `nl_${d.id}` });
  ok(nodes.length === 1 && nodes[0].status, `RMMNode status ${nodes[0]?.status}, disk ${nodes[0]?.disk_usage}`);
  const rule = await b.entities.NetLockAlertRule.create({ name: "CPU test", metric: "cpu_usage", condition: "gt", threshold: "1", enabled: true, notify_email: "" });
  const a = (await b.functions.invoke("netlockCheckAlerts", {})).data;
  ok(a.fired >= 1, `alert rules fired ${a.fired}`);
  const a2 = (await b.functions.invoke("netlockCheckAlerts", {})).data;
  ok(a2.fired === 0, "alert rules don't fire twice for an open alert");
  await b.entities.NetLockAlertRule.delete(rule.id);
  const client = (await b.entities.Client.filter({ netlock_tenant_id: String(d.tenantId) }))[0];
  if (client && assets[0]) {
    const s = (await b.functions.invoke("syncAssetTenant", { asset_id: assets[0].id, client_id: client.id })).data;
    ok(s.success, `syncAssetTenant: ${s.tenant_action || s.error || s.reason}`);
  }
}
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
