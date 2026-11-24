// How many devices a client's service plan covers, and how many it's on now.
// A plan can have a maximum (e.g. Family Tech: up to 5). Per-device plans are also limited
// to the quantity the client pays for. Devices are counted by name: the PSA's installs for the
// service, plus the client's NetLock tenant (for clients set up before the PSA did installs).
import { apiGetAll } from './netlockApi.ts';
import { planOf } from './servicePlans.ts';

const short = (h: any) => String(h || '').trim().toLowerCase().split('.')[0];

/** Devices this service may have, or null for no limit. */
export function deviceAllowance(plan: any, svc: any): number | null {
  const max = Number(plan.max_devices) || 0;
  const qty = plan.per === 'device' && plan.kind === 'managed' ? Math.max(1, Number(svc.quantity) || 1) : 0;
  if (max && qty) return Math.min(max, qty);
  return max || qty || null;
}

export async function deviceUsage(db: any, svc: any, product?: any, client?: any) {
  product = product || (await db.Product.filter({ id: svc.product_id }))[0];
  client = client || (await db.Client.filter({ id: svc.client_id }))[0];
  const plan = planOf(product);
  const names = new Set<string>();
  for (const id of svc.deployment_ids || []) {
    const [d] = await db.AgentDeployment.filter({ id }).catch(() => []);
    for (const dev of d?.devices || []) {
      if (['installed', 'already_installed', 'transferred', 'already_ours'].includes(dev.netlock) || ['installed', 'already_installed'].includes(dev.threatdown)) names.add(short(dev.hostname));
    }
  }
  let netlockOk = true;
  const tenantId = Number(client?.netlock_tenant_id) || 0;
  if (plan.netlock && tenantId) {
    const devs = await apiGetAll(`/v1/devices?tenantId=${tenantId}`).catch(() => { netlockOk = false; return []; });
    for (const d of devs) if (Number(d.tenantId ?? tenantId) === tenantId) names.add(short(d.deviceName ?? d.hostname ?? d.name));
  }
  names.delete('');
  const allowed = deviceAllowance(plan, svc);
  return { used: names.size, allowed, left: allowed == null ? null : Math.max(0, allowed - names.size), devices: [...names].sort(), counted_netlock: netlockOk };
}
