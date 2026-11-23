// Service plans: a product with `service_plan` switched on says what a client gets when they
// take it (agents, monitoring, SLA, contract, billing). A ClientService is one plan for one client,
// with a checklist of setup steps. Used by the managedServices function and the PSA screens.
import { DEFAULT_TOOL_IDS, LEGACY_TOOLS } from './legacyTools.ts';
import { normaliseTdProducts, type TdProductId } from './threatdownProducts.ts';

export type PlanKind = 'managed' | 'essentials' | 'payg';

export const KIND_LABEL: Record<PlanKind, string> = {
  managed: 'Managed service',
  essentials: 'Netevo Essentials',
  payg: 'Pay-as-you-go remote support',
};

export interface Plan {
  enabled: boolean;
  kind: PlanKind;
  netlock: boolean;
  threatdown: boolean;
  threatdown_products: TdProductId[]; // what goes on the client's OneView site
  threatdown_servers: boolean;         // workstations and servers (not workstations only)
  netlock_policy: string;
  sla_policy_id: string;
  status_email: boolean;
  monthly_report: boolean;
  per: 'device' | 'client';
  max_devices: number;        // most devices the plan can be installed on (0 = no limit), e.g. Family Tech 5
  frequency: 'Monthly' | 'Annually' | 'None';
  term_months: number;
  renewal_notice_days: number;
  contract_template_id: string;
  payg_rate: number;          // £ per hour, before VAT
  payg_block_minutes: number; // charged in blocks of this many minutes
  payg_min_minutes: number;   // minimum charge per session
  payg_default_mode: 'prepaid' | 'pay_after';
  payg_low_credit_minutes: number; // warn when prepaid credit covers less than this much time
  remove_tools: string[];      // old tools from a previous provider to look for / remove
  remove_mode: 'check' | 'remove';
  monitoring_sensor_ids: number[]; // NetLock sensors added on top of the policy once the contract is agreed
  monitoring_job_ids: number[];    // NetLock scheduled jobs (scripts) added the same way
  remote_access: 'unattended' | 'attended' | 'none'; // how the contract describes remote access
  review_period: 'none' | 'monthly' | 'quarterly' | 'six_monthly' | 'annual'; // service review written into the contract
}

const ids = (v: any): number[] => (Array.isArray(v) ? [...new Set(v.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] : []) as number[];

/** The product's plan with defaults filled in for its kind. */
export function planOf(product: any): Plan {
  const p = product?.service_plan || {};
  const kind: PlanKind = ['managed', 'essentials', 'payg'].includes(p.kind) ? p.kind : 'managed';
  const freqFromProduct = product?.billing_period === 'Annually' ? 'Annually' : product?.billing_period === 'Monthly' ? 'Monthly' : null;
  const paid = kind === 'managed';
  return {
    enabled: !!p.enabled,
    kind,
    netlock: p.netlock ?? true,
    threatdown: p.threatdown ?? paid,
    threatdown_products: normaliseTdProducts(p.threatdown_products),
    threatdown_servers: !!p.threatdown_servers,
    netlock_policy: String(p.netlock_policy || (kind === 'managed' ? '' : 'Netevo Essentials')),
    sla_policy_id: String(p.sla_policy_id || ''),
    status_email: p.status_email ?? paid,
    monthly_report: p.monthly_report ?? paid,
    per: p.per === 'client' ? 'client' : 'device',
    max_devices: Math.max(0, Math.round(Number(p.max_devices) || 0)),
    frequency: p.frequency || (paid ? (freqFromProduct || 'Monthly') : 'None'),
    term_months: Math.max(0, Number(p.term_months ?? (paid ? 12 : 0)) || 0),
    renewal_notice_days: Math.max(0, Number(p.renewal_notice_days ?? 30) || 0),
    contract_template_id: String(p.contract_template_id || ''),
    payg_rate: Number(p.payg_rate ?? 0) || 0,
    payg_block_minutes: Math.max(1, Number(p.payg_block_minutes ?? 15) || 15),
    payg_min_minutes: Math.max(0, Number(p.payg_min_minutes ?? 15) || 0),
    payg_default_mode: p.payg_default_mode === 'pay_after' ? 'pay_after' : 'prepaid',
    payg_low_credit_minutes: Math.max(0, Number(p.payg_low_credit_minutes ?? 60) || 0),
    remove_tools: (Array.isArray(p.remove_tools) ? p.remove_tools : (paid ? DEFAULT_TOOL_IDS : [])).filter((id: string) => LEGACY_TOOLS.some((t) => t.id === id)),
    remove_mode: p.remove_mode === 'remove' ? 'remove' : 'check',
    monitoring_sensor_ids: ids(p.monitoring_sensor_ids),
    monitoring_job_ids: ids(p.monitoring_job_ids),
    remote_access: ['unattended', 'attended', 'none'].includes(p.remote_access) ? p.remote_access : (kind === 'managed' ? 'unattended' : 'attended'),
    review_period: ['none', 'monthly', 'quarterly', 'six_monthly', 'annual'].includes(p.review_period) ? p.review_period : (paid ? 'annual' : 'none'),
  };
}

export const STEP_LABEL: Record<string, string> = {
  client: 'Client record and SLA',
  netlock: 'NetLock tenant and policy',
  threatdown: 'ThreatDown site',
  install: 'Install agents',
  legacy: 'Old tools from previous provider',
  contract: 'Contract',
  monitoring: 'Monitoring and SLA',
  billing: 'Recurring billing',
  status_email: 'Daily service status email',
  monthly_report: 'Monthly managed report',
  payg: 'Pay-as-you-go account',
};

/** The setup checklist for a plan, in the order it runs. */
export function stepsFor(plan: Plan, price: number): { key: string; label: string; status: string; detail: string }[] {
  const keys = ['client'];
  if (plan.netlock) keys.push('netlock');
  if (plan.threatdown) keys.push('threatdown');
  if (plan.netlock || plan.threatdown) keys.push('install');
  if (plan.remove_tools.length && (plan.netlock || plan.threatdown)) keys.push('legacy');
  if (plan.contract_template_id) keys.push('contract');
  if (hasMonitoring(plan)) keys.push('monitoring');
  if (plan.frequency !== 'None' && price > 0) keys.push('billing');
  if (plan.kind === 'managed' && plan.status_email) keys.push('status_email');
  if (plan.kind === 'managed' && plan.monthly_report) keys.push('monthly_report');
  if (plan.kind === 'payg') keys.push('payg');
  return keys.map((key) => ({ key, label: STEP_LABEL[key], status: 'pending', detail: '' }));
}

/** Does the plan add anything once the contract is agreed (sensors, jobs, or an SLA that waits for the contract)? */
export function hasMonitoring(plan: Plan): boolean {
  return plan.kind === 'managed' && ((plan.netlock && (plan.monitoring_sensor_ids.length > 0 || plan.monitoring_job_ids.length > 0)) || (!!plan.sla_policy_id && !!plan.contract_template_id));
}

export const addMonths = (d: string, m: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString().slice(0, 10); };

/** When the service renews or ends: the term, or a year for annual billing; monthly rolling has none. */
export function renewalDate(plan: Plan, start: string): string | null {
  if (plan.term_months) return addMonths(start, plan.term_months);
  if (plan.frequency === 'Annually') return addMonths(start, 12);
  return null;
}

/** Overall status from the steps: waiting only on installs → awaiting_install; all done → active. */
export function overallStatus(steps: any[], current?: string): string {
  if (current === 'ended') return 'ended';
  const open = steps.filter((s) => s.status !== 'done' && s.status !== 'skipped');
  if (!open.length) return current === 'renewal_due' ? 'renewal_due' : 'active';
  if (open.every((s) => s.key === 'install' || s.key === 'legacy')) return 'awaiting_install';
  return 'setting_up';
}
