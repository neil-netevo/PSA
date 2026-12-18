// ThreatDown products a service plan can include, and putting them on a client's OneView site.
// OneView v2 "à la carte" API: a site has one base subscription (ep or edr, for workstations
// or workstations + servers), optionally mobile ("mob"), and add-on modules by catalogue code.
// See https://cloud.malwarebytes.com/api/v2/oneview/docs (Subscriptions / add-ons).
import { tdGet, tdPostWrite, tdPut } from './threatdownApi.ts';

// ThreatDown's reason is in the response body; put it in the message.
const why = (e: any) => new Error(`${e?.message || e}${e?.detail ? `: ${String(e.detail).slice(0, 300)}` : ''}`);

export type TdProductId = 'ep' | 'edr' | 'mdr' | 'itdr' | 'email' | 'dns' | 'va' | 'mobile' | 'appblock';

export const TD_PRODUCTS: { id: TdProductId; label: string; code?: string; note?: string; needs?: TdProductId }[] = [
  { id: 'ep', label: 'Endpoint Protection' },
  { id: 'edr', label: 'Endpoint Detection & Response', note: 'Includes Endpoint Protection' },
  { id: 'mdr', label: 'Managed Detection & Response', code: 'BUS-CLOUD-MDR-01', needs: 'edr' },
  { id: 'itdr', label: 'Identity Threat Detection & Response', code: 'BUS-TDITDR-01' },
  { id: 'email', label: 'Email Security', code: 'BUS-TDEMS-01', note: 'Microsoft 365 and Google Workspace only' },
  { id: 'dns', label: 'DNS Filtering', code: 'BUS-MBDNS-01' },
  { id: 'va', label: 'Vulnerability Assessment', code: 'BUS-MBVM-01' },
  { id: 'mobile', label: 'Mobile Security for Business' },
  { id: 'appblock', label: 'Application Block', code: 'BUS-MBAB-01' },
];
export const TD_PRODUCT_IDS = TD_PRODUCTS.map((p) => p.id);
export const tdLabel = (id: string) => TD_PRODUCTS.find((p) => p.id === id)?.label || id;

/** The plan's product list, tidied: known ids only, EDR implied by MDR, EP implied by EDR. */
export function normaliseTdProducts(v: any): TdProductId[] {
  const set = new Set<TdProductId>((Array.isArray(v) ? v : ['ep']).filter((x: any) => TD_PRODUCT_IDS.includes(x)));
  if (set.has('mdr')) set.add('edr');
  if (set.has('edr') || !set.size) set.add('ep');
  return TD_PRODUCT_IDS.filter((id) => set.has(id));
}

const ADDON_BY_CODE: Record<string, TdProductId> = Object.fromEntries(TD_PRODUCTS.filter((p) => p.code).map((p) => [p.code!, p.id]));
ADDON_BY_CODE['BUS-MBVPM-01'] = 'va'; // Vulnerability & Patch Management includes the assessment

export type SiteProducts = { subs: any[]; addons: any[]; have: TdProductId[]; servers: boolean };

/** What the site has now. */
export async function siteProducts(siteId: string): Promise<SiteProducts> {
  const [subsR, addR] = await Promise.all([
    tdGet(`/oneview/v2/sites/${siteId}/subscriptions`).catch(() => []),
    tdGet(`/oneview/v2/sites/${siteId}/addOns`).catch(() => []),
  ]);
  const subs = (Array.isArray(subsR) ? subsR : []).filter((s: any) => !s.expired);
  const addons = Array.isArray(addR) ? addR : [];
  const have = new Set<TdProductId>();
  for (const s of subs) {
    if (s.product === 'ep') have.add('ep');
    if (s.product === 'edr') { have.add('ep'); have.add('edr'); }
    if (s.product === 'mob' && (Number(s.allocations?.mob) || 0) > 0) have.add('mobile'); // listed with 0 seats on most sites
  }
  for (const a of addons) if (ADDON_BY_CODE[a.product]) have.add(ADDON_BY_CODE[a.product]);
  const servers = subs.some((s: any) => s.machine_type === 'ws-ser');
  return { subs, addons, have: TD_PRODUCT_IDS.filter((id) => have.has(id)), servers };
}

export function productDiff(want: TdProductId[], site: SiteProducts, servers: boolean) {
  const missing = want.filter((id) => !site.have.includes(id));
  const extra = site.have.filter((id) => !want.includes(id) && !(id === 'ep' && want.includes('edr')));
  return { missing, extra, servers_missing: servers && !site.servers };
}

const keepSub = (s: any) => {
  const o: any = { product: s.product, term_type: s.term_type, term_length: Number(s.term_length) || 0, allocations: { ...(s.allocations || {}) } };
  if (s.product !== 'mob') o.machine_type = s.machine_type || 'ws';
  if (s.auto_convert_trial_to_paid != null) o.auto_convert_trial_to_paid = !!s.auto_convert_trial_to_paid;
  return o;
};

/**
 * Add what the plan includes and the site lacks. Never removes anything (extras are only reported).
 * `seats` is the device count on the service; allocations are raised to at least that.
 * dryRun returns the request bodies without sending them.
 */
export async function applyProducts(siteId: string, want: TdProductId[], seats: number, servers: boolean, dryRun = false) {
  const site = await siteProducts(siteId);
  const n = Math.max(1, Math.round(seats) || 1);
  const subs = site.subs.map(keepSub);
  const wantEdr = want.includes('edr');
  const base = subs.find((s) => s.product === 'ep' || s.product === 'edr');
  const termOf = (s: any) => (s ? { term_type: s.term_type, term_length: s.term_length } : { term_type: 'paid', term_length: 0 });
  let subsChanged = false;
  if (!base) {
    const a: any = wantEdr ? { ir: 0, ep: n, edr: n } : { ir: 0, ep: n };
    if (servers) Object.assign(a, wantEdr ? { eps: 1, edrs: 1 } : { eps: 1 });
    subs.unshift({ product: wantEdr ? 'edr' : 'ep', machine_type: servers ? 'ws-ser' : 'ws', term_type: 'paid', term_length: 0, allocations: a });
    subsChanged = true;
  } else {
    const a = base.allocations;
    if (wantEdr && base.product === 'ep') { base.product = 'edr'; a.edr = Math.max(Number(a.edr) || 0, Number(a.ep) || 0, n); if (base.machine_type === 'ws-ser') a.edrs = Math.max(Number(a.edrs) || 0, Number(a.eps) || 0, 1); subsChanged = true; }
    if (servers && base.machine_type !== 'ws-ser') { base.machine_type = 'ws-ser'; a.eps = Math.max(Number(a.eps) || 0, 1); if (base.product === 'edr') a.edrs = Math.max(Number(a.edrs) || 0, 1); subsChanged = true; }
    for (const k of base.product === 'edr' ? ['ep', 'edr'] : ['ep']) if ((Number(a[k]) || 0) < n) { a[k] = n; subsChanged = true; }
  }
  if (want.includes('mobile')) {
    const mob = subs.find((s) => s.product === 'mob');
    if (!mob) { subs.push({ product: 'mob', ...termOf(base), allocations: { mob: n } }); subsChanged = true; }
    else if (!(Number(mob.allocations.mob) > 0)) { mob.allocations.mob = n; subsChanged = true; }
  }
  const addons = site.addons.map((x: any) => ({ product: x.product, term_type: x.term_type, term_length: Number(x.term_length) || 0, add_on_allocation: Number(x.add_on_allocation) || 0 }));
  let addonsChanged = false;
  for (const p of TD_PRODUCTS) {
    if (!p.code || !want.includes(p.id) || site.have.includes(p.id)) continue;
    addons.push({ product: p.code, term_type: 'paid', term_length: 0, add_on_allocation: n });
    addonsChanged = true;
  }
  const plan = {
    subscriptions: subsChanged ? { method: site.subs.length ? 'PUT' : 'POST', body: subs } : null,
    add_ons: addonsChanged ? { method: 'PUT', body: addons } : null,
  };
  if (dryRun) return { before: site.have, plan };
  try {
    if (plan.subscriptions) {
      if (plan.subscriptions.method === 'POST') await tdPostWrite(`/oneview/v2/sites/${siteId}/subscriptions`, subs[0]);
      else await tdPut(`/oneview/v2/sites/${siteId}/subscriptions`, subs);
      // POST takes one subscription; anything else (mobile) goes on with a PUT afterwards.
      if (plan.subscriptions.method === 'POST' && subs.length > 1) await tdPut(`/oneview/v2/sites/${siteId}/subscriptions`, subs);
    }
    if (plan.add_ons) await tdPut(`/oneview/v2/sites/${siteId}/addOns`, addons);
  } catch (e) { throw why(e); }
  const after = await siteProducts(siteId);
  return { before: site.have, after: after.have, plan };
}
