// Contract documents: the standard Managed Services Agreement, filling in its placeholders from
// the client, the service plan, the SLA and the company profile, and the signing audit trail.
// The text is a starting point to edit per client, written in plain English; have it checked
// before relying on it.
import { companyFor } from './company.ts';
import { addMonths, planOf } from './servicePlans.ts';
import { tdLabel } from './threatdownProducts.ts';

export const STANDARD_TEMPLATE_NAME = 'Managed Services Agreement (standard)';

export const STANDARD_TEMPLATE_HTML = `
<h1>Managed Services Agreement</h1>
<p><strong>Agreement number:</strong> {{contract_number}}<br><strong>Date:</strong> {{today}}</p>
<p>This agreement is between <strong>{{our_legal_name}}</strong>{{our_reg_number_text}}{{our_address_text}} ("we", "us") and <strong>{{client_name}}</strong>{{client_address_text}} ("you").</p>

<h2>1. What this agreement covers</h2>
<p>We will provide the <strong>{{plan_name}}</strong> service described below for {{coverage}}. The service starts on <strong>{{start_date}}</strong> and runs for {{term}}{{end_date_text}}.</p>

<h2>2. The services</h2>
{{services}}
<p>Anything not listed above, such as new equipment, projects, on-site visits, data recovery and work on devices that aren't covered, is outside this agreement. We will quote for it or charge it at our standard rates, and agree it with you first.</p>

<h2>3. Service levels</h2>
{{service_levels}}
<p>Times are measured from when you report the problem to us by phone, email or the client portal, or when our monitoring alerts us. Response means a technician has started work on it. Fix targets are what we aim for; some problems depend on third parties (such as your internet provider or software suppliers) and take longer.</p>

<h2>4. Fees and payment</h2>
{{fees}}
<p>The total is <strong>{{price_text}}</strong>, billed {{billing_text}}. Invoices are due within 14 days. If a payment is more than 30 days late we may pause the service, after telling you first. We may change our fees at renewal; we will tell you at least {{renewal_notice_days}} days before.</p>

<h2>5. Renewal and ending the agreement</h2>
<p>{{renewal_text}} Either of us can end the agreement at the end of a term by telling the other at least {{renewal_notice_days}} days before. Either of us can end it straight away if the other seriously breaks it and doesn't put it right within 30 days of being asked. When the agreement ends we will remove our monitoring and security software and hand back any of your passwords and information we hold.</p>

<h2>6. What we need from you</h2>
<ul>
<li>Keep our software installed on covered devices and don't remove or disable it.</li>
<li>Give us remote access when needed, and tell us about changes such as new devices, staff or software.</li>
<li>Keep supported, licensed versions of your software and replace equipment that is no longer supported by its maker.</li>
<li>Keep your own backups of important data unless backup is listed in the services above.</li>
<li>Tell us promptly about any security problem, such as a suspicious email you've clicked or a lost device.</li>
</ul>

<h2>7. Security and your data</h2>
<p>Security software greatly reduces risk but no product can stop every threat. We will act on alerts in line with the service levels and do our best to limit any damage. We process your personal data only to provide the services, under UK GDPR and the Data Protection Act 2018, and keep it confidential. Our suppliers for the services (such as our monitoring and security platforms) process data only for that purpose.</p>

<h2>8. Liability</h2>
<p>We are not liable for loss of profits, business or data, or for indirect losses. Our total liability under this agreement in any 12 months is limited to the fees you paid in that period. Nothing in this agreement limits liability for death or personal injury caused by negligence, for fraud, or anything else that can't be limited by law. If you are a consumer, your statutory rights are not affected.</p>

<h2>9. General</h2>
<p>This agreement, with any quote or order form it refers to, is the whole agreement between us about these services. Changes must be agreed in writing (email is fine). This agreement is governed by the law of England and Wales.</p>
<p>Questions about this agreement: {{our_email}} or {{our_phone}}. Support: {{our_support_email}}.</p>
`.trim();

const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n: any) => `£${(Number(n) || 0).toFixed(2)}`;
const ukDate = (d: any) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const hrs = (h: any) => { const n = Number(h) || 0; if (!n) return 'best endeavours'; if (n < 1) return `${Math.round(n * 60)} minutes`; return `${n} hour${n === 1 ? '' : 's'}`; };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const list = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

/** Support hours from Settings → Working Hours, e.g. "Monday to Friday, 09:00 to 17:00". */
async function supportHours(db: any): Promise<string> {
  const rows = (await db.WorkingHours.list().catch(() => [])).filter((w: any) => w.is_working_day).sort((a: any, b: any) => a.day_of_week - b.day_of_week);
  if (!rows.length) return 'Monday to Friday, 09:00 to 17:00';
  const same = rows.every((r: any) => r.start_time === rows[0].start_time && r.end_time === rows[0].end_time);
  const days = rows.map((r: any) => r.day_of_week);
  const run = days.every((d: number, i: number) => i === 0 || d === days[i - 1] + 1);
  const dayText = run && days.length > 2 ? `${DAYS[days[0]]} to ${DAYS[days[days.length - 1]]}` : days.map((d: number) => DAYS[d]).join(', ');
  return same ? `${dayText}, ${rows[0].start_time} to ${rows[0].end_time}, excluding UK bank holidays` : rows.map((r: any) => `${DAYS[r.day_of_week]} ${r.start_time} to ${r.end_time}`).join('; ');
}

export type ContractItem = { product: any; plan: any | null; qty: number; price: number; description?: string };

/** What each ThreatDown product does, in plain words (for the agreement and the AI). */
export const TD_PLAIN: Record<string, string> = {
  ep: 'Next-generation antivirus that stops viruses, ransomware, spyware and other malicious software before it can run, blocks dangerous and fake websites, and stops attempts to break in by guessing passwords. It learns from threats seen across millions of devices and updates itself automatically.',
  edr: 'Everything in Endpoint Protection, plus round-the-clock recording of what happens on each device so suspicious behaviour is spotted even when it is something new that antivirus has never seen. If something gets through we can see exactly what it did, cut the device off from the network with one click to stop it spreading, remove every trace of it, and on Windows roll files back to before a ransomware attack.',
  mdr: 'ThreatDown\'s own team of security analysts watches your devices 24 hours a day, 365 days a year, investigates anything suspicious and acts to contain real threats straight away, day or night, so a person is checking even when we are asleep.',
  itdr: 'Watches your online accounts (such as Microsoft 365 sign-ins) for signs that a password has been stolen or an account taken over, and alerts us so it can be locked down quickly.',
  email: 'Checks incoming email for phishing, fake invoices, impersonation and harmful attachments or links before they reach your inbox (Microsoft 365 and Google Workspace).',
  dns: 'Blocks access to known harmful, scam and unwanted websites for every covered device, wherever it is connected, before the page even loads.',
  va: 'Regularly scans your devices for out-of-date or unsafe software and settings that attackers could use, so they can be fixed before they are exploited.',
  mobile: 'Protection for phones and tablets against harmful apps, scam texts and dangerous websites.',
  appblock: 'Lets us stop chosen programs from running on your devices, for example unapproved or risky software.',
};

const ACTIVE_ASSET = (a: any) => !['Retired', 'Disposed', 'Lost', 'Stolen', 'Sold'].includes(String(a?.status || ''));
/** The client's devices we look after (not retired), for the "devices covered" schedule. */
export async function coveredAssets(db: any, clientId: string) {
  if (!clientId) return [];
  const all = await db.Asset.filter({ client_id: clientId }).catch(() => []);
  const rank = (a: any) => (a.rmm_node_id ? 0 : 1);
  return all.filter(ACTIVE_ASSET).sort((a: any, b: any) => rank(a) - rank(b) || String(a.name || '').localeCompare(String(b.name || ''))).slice(0, 60).map((a: any) => ({
    name: String(a.name || a.asset_tag || 'Device').trim(),
    type: a.asset_type || 'Device',
    make_model: [a.manufacturer, a.model].filter(Boolean).join(' ') || null,
    operating_system: a.os || null,
    serial: a.serial_number && !/virtualbox|vmware|default|to be filled/i.test(a.serial_number) ? a.serial_number : null,
    our_agent_installed: !!a.rmm_node_id,
    security_installed: !!a.managed_security || !!a.security_software,
    currently_online: a.custom_data?.online ?? null,
  }));
}
const deviceLine = (a: any) => `<strong>${esc(a.name)}</strong> – ${esc([a.type, a.make_model, a.operating_system].filter(Boolean).join(', '))}${a.serial ? ` (serial ${esc(a.serial)})` : ''}`;

const REVIEW_TEXT: Record<string, string> = {
  monthly: 'every month', quarterly: 'every three months', six_monthly: 'every six months', annual: 'once a year',
};
const REVIEW_RANK = ['none', 'annual', 'six_monthly', 'quarterly', 'monthly'];
const coverageOf = (plan: any, qty: number) =>
  plan.per !== 'client' ? `${qty} device${qty === 1 ? '' : 's'}` : plan.max_devices ? `up to ${plan.max_devices} devices` : 'your devices';

/** The services section, from every product on the contract: plans merged, other products listed. */
function servicesHtml(items: ContractItem[], sensorNames: Map<number, string>, devices: any[] = []): string {
  const plans = items.filter((i) => i.plan?.enabled);
  const others = items.filter((i) => !i.plan?.enabled);
  if (!plans.length) {
    const lines = others.map((i) => esc(i.description || i.product?.name || '')).filter(Boolean);
    return lines.length ? list(lines) : '<p>As set out in the attached quote or order form.</p>';
  }
  const parts: string[] = [];
  parts.push(list(plans.map((i) => `<strong>${esc(String(i.product?.name || 'Service').trim())}</strong> ${i.plan.kind === 'payg' ? 'when you need it' : `for ${coverageOf(i.plan, i.qty)}`}`)));
  const any = (f: (p: any) => boolean) => plans.some((i) => f(i.plan));
  const payg = plans.find((i) => i.plan.kind === 'payg')?.plan;

  if (any((p) => p.netlock)) {
    parts.push('<h3>Management</h3>');
    parts.push(list([
      'Our remote management agent (NetLock RMM) installed on each covered device',
      'Windows and supported application updates applied on a regular schedule',
      'Remote support for covered devices during support hours',
      'A record of your devices, their hardware and installed software',
    ]));
    // The most open setting on the contract decides the wording.
    const ra = any((p) => p.netlock && p.remote_access === 'unattended') ? 'unattended' : any((p) => p.netlock && p.remote_access === 'attended') ? 'attended' : 'none';
    parts.push('<h3>Remote access</h3>');
    parts.push(`<p>${{
      unattended: 'We can connect to covered devices remotely to carry out maintenance and fix problems, including when nobody is at the device. If someone is using the device we will ask before taking control, unless it is urgent (for example a security incident). Every remote session is logged.',
      attended: 'We only connect to your devices remotely with your permission: you are asked each time and can end the session whenever you like. Every remote session is logged.',
      none: 'This service does not include remote access to your devices.',
    }[ra]}</p>`);

    parts.push('<h3>Monitoring</h3>');
    const mon = ['24/7 automated monitoring of covered devices, alerting us to problems such as low disk space, failing services, high memory or processor use and unexpected shutdowns'];
    const sIds = [...new Set(plans.flatMap((i) => i.plan.monitoring_sensor_ids || []))];
    const jIds = [...new Set(plans.flatMap((i) => i.plan.monitoring_job_ids || []))];
    const named = sIds.map((id) => sensorNames.get(Number(id))).filter(Boolean) as string[];
    if (named.length) mon.push(`Extra checks for your service, switched on once this agreement is signed: ${named.slice(0, 15).map(esc).join(', ')}${named.length > 15 ? ` and ${named.length - 15} more` : ''}`);
    else if (sIds.length) mon.push(`${sIds.length} extra monitoring check${sIds.length === 1 ? '' : 's'} for your service, switched on once this agreement is signed`);
    if (jIds.length) mon.push(`${jIds.length} scheduled maintenance task${jIds.length === 1 ? '' : 's'} run automatically on covered devices`);
    parts.push(list(mon));
  }

  if (any((p) => p.threatdown)) {
    parts.push('<h3>Security</h3>');
    const prods = [...new Set(plans.filter((i) => i.plan.threatdown).flatMap((i) => i.plan.threatdown_products || ['ep']))] as string[];
    // EDR includes Endpoint Protection, so list it once.
    const sec = prods.filter((p) => !(p === 'ep' && prods.includes('edr')))
      .map((p) => `<strong>ThreatDown ${esc(tdLabel(p))}</strong>${TD_PLAIN[p] ? `: ${esc(TD_PLAIN[p])}` : ''}`);
    if (any((p) => p.threatdown && p.threatdown_servers)) sec.push('Servers are covered as well as workstations');
    sec.push('We review security alerts and deal with threats that are found');
    parts.push(list(sec));
  }

  const reports: string[] = [];
  if (any((p) => p.status_email)) reports.push('A service status email each working day showing the state of your devices');
  if (any((p) => p.monthly_report)) reports.push('A monthly health and security report: updates, alerts, threats found and anything that needs your attention');
  const review = plans.map((i) => i.plan.review_period || 'none').sort((a, b) => REVIEW_RANK.indexOf(b) - REVIEW_RANK.indexOf(a))[0];
  if (review && review !== 'none') reports.push(`A service review ${REVIEW_TEXT[review]}, by phone, video call or in person, to go through how things are running, upcoming renewals and anything you'd like to change`);
  if (reports.length) { parts.push('<h3>Reports and reviews</h3>'); parts.push(list(reports)); }

  if (payg) {
    parts.push('<h3>Extra support, pay as you go</h3>');
    parts.push(list([
      `Remote support when you ask for it, charged at ${money(payg.payg_rate)} an hour (before VAT) in ${payg.payg_block_minutes}-minute blocks, with a ${payg.payg_min_minutes}-minute minimum per session`,
      payg.payg_default_mode === 'prepaid' ? 'Time is taken from prepaid credit; we will tell you when your credit is running low' : 'Each job is invoiced when it is finished',
    ]));
  }
  const extra = others.map((i) => esc(i.description || i.product?.name || '')).filter(Boolean);
  if (extra.length) { parts.push('<h3>Also included</h3>'); parts.push(list(extra)); }
  const managed = devices.filter((d) => d.our_agent_installed);
  if (managed.length && any((p) => p.netlock || p.threatdown)) {
    parts.push('<h3>Devices covered</h3>');
    parts.push('<p>These are the devices we look after today. Tell us when you get a new device or stop using one and we\'ll update this list; new devices are covered as soon as our agent is installed.</p>');
    parts.push(list(managed.map(deviceLine)));
  }
  return parts.join('\n');
}

/** The price lines: one per product on the contract. */
function feesHtml(items: ContractItem[], vatText: string): string {
  const lines = items.filter((i) => !(i.plan?.enabled && i.plan.kind === 'payg') && (i.price || i.qty)).map((i) => {
    const name = esc(String(i.description || i.product?.name || 'Item').trim());
    return i.qty > 1 ? `${name}: ${i.qty} × ${money(i.price)} = ${money(i.qty * i.price)}${vatText}` : `${name}: ${money(i.price)}${vatText}`;
  });
  return lines.length > 1 ? list(lines) : '';
}

async function serviceLevelsHtml(db: any, plan: any, client: any): Promise<string> {
  const id = plan?.sla_policy_id || client?.sla_policy_id;
  const all = await db.SLAPolicy.list().catch(() => []);
  const sla = (id && all.find((s: any) => s.id === id)) || all.find((s: any) => /standard/i.test(s.name || '')) || null;
  const hours = await supportHours(db);
  if (!sla) return `<p><strong>Support hours:</strong> ${esc(hours)}. We respond to requests as quickly as we can, normally the same working day.</p>`;
  const row = (label: string, what: string, k: string) => `<strong>${label}</strong> (${what}): response within ${hrs(sla[`response_time_${k}`])}, fix target ${hrs(sla[`resolution_time_${k}`])}`;
  return [
    `<p><strong>Support hours:</strong> ${esc(hours)}.${sla.business_hours_only ? ' Response and fix times count support hours only.' : ' Response and fix times run around the clock.'}</p>`,
    `<p>Service level: <strong>${esc(sla.name)}</strong></p>`,
    list([
      row('Critical', 'you cannot work, or a security incident', 'critical'),
      row('High', 'a serious problem affecting several people or a key system', 'high'),
      row('Medium', 'a problem affecting one person, with a workaround', 'medium'),
      row('Low', 'questions, changes and minor problems', 'low'),
    ]),
  ].join('\n');
}

const clientName = (c: any) => c?.company_name || [c?.first_name, c?.last_name].filter(Boolean).join(' ') || 'the client';
const clientAddress = (c: any) => [c?.address, c?.address_line1, c?.address_line2, c?.city, c?.town, c?.county, c?.postcode].filter((x) => x && String(x).trim()).map(String).join(', ');

/** Sensor names from NetLock for the monitoring list (skipped if NetLock doesn't answer quickly). */
async function sensorNamesFor(items: ContractItem[]): Promise<Map<number, string>> {
  return new Map([...(await sensorInfoFor(items))].map(([k, v]) => [k, v.name]));
}
async function sensorInfoFor(items: ContractItem[]): Promise<Map<number, { name: string; description: string }>> {
  const out = new Map<number, { name: string; description: string }>();
  if (!items.some((i) => i.plan?.monitoring_sensor_ids?.length)) return out;
  try {
    const { monitoringCatalogue } = await import('./netlockPolicies.ts');
    const cat: any = await Promise.race([monitoringCatalogue(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]);
    for (const x of cat.sensors || []) out.set(Number(x.id), { name: String(x.name || '').replace(/^Netevo[:\s-]*/i, '').trim(), description: String(x.description || '').trim() });
  } catch { /* names are a nice-to-have */ }
  return out;
}

/**
 * Fill a template's placeholders from the contract's products (ctx.items), or from one managed
 * service (ctx.svc + ctx.product). Returns the text and suggested contract fields.
 */
export async function buildContract(base44: any, html: string, ctx: { client: any; contract?: any; svc?: any; product?: any; items?: ContractItem[] }) {
  const db = base44.asServiceRole.entities;
  const co: any = await companyFor(base44);
  const { client, svc } = ctx;
  const contract = ctx.contract || {};
  let items: ContractItem[] = ctx.items || [];
  if (!items.length && ctx.product) items = [{ product: ctx.product, plan: planOf(ctx.product), qty: Number(svc?.quantity || 1), price: Number(svc?.unit_price ?? ctx.product?.sell_price ?? ctx.product?.price ?? 0) }];
  const plans = items.filter((i) => i.plan?.enabled);
  const main = plans.find((i) => i.plan.kind !== 'payg') || plans[0] || null;
  const plan = main?.plan || null;
  const total = items.reduce((a, i) => a + (i.plan?.kind === 'payg' ? 0 : i.qty * i.price), 0);
  const value = Number(contract.value) || total;
  const period = contract.billing_period || (plan && plan.frequency !== 'None' ? plan.frequency : '') || 'Monthly';
  const months = Math.max(0, ...plans.map((i) => i.plan.term_months || 0)) || Number(contract.contract_period) || 12;
  let start = contract.start_date || svc?.start_date || new Date().toISOString().slice(0, 10);
  let end = contract.end_date || svc?.renewal_date || '';
  // Services linked from the old system can have the start set to the next renewal: count back a term.
  if (end && start >= end) start = addMonths(end, -months);
  if (!end && months) { const e = addMonths(start, months); end = new Date(Date.parse(`${e}T12:00:00Z`) - 86400_000).toISOString().slice(0, 10); }
  const notice = contract.renewal_notice_days || Math.max(0, ...plans.map((i) => i.plan.renewal_notice_days || 0)) || 30;
  const vat = co.vat_registered ? ' plus VAT' : '';
  const onlyPayg = plans.length > 0 && plans.every((i) => i.plan.kind === 'payg') && !items.some((i) => !i.plan?.enabled && i.price);
  const coverage = main ? coverageOf(main.plan, main.qty) : 'the items listed below';
  const priceText = onlyPayg ? `charged per job as set out in section 2${vat}` :
    items.length === 1 && main && main.plan.per !== 'client' && main.qty > 1 ? `${money(main.price)} per device${vat} (${money(value)} for ${main.qty} devices)` : `${money(value)}${vat}`;
  const billingText = { Monthly: 'monthly in advance', Quarterly: 'quarterly in advance', Annually: 'annually in advance', 'One-off': 'once', None: 'as work is done' }[period as string] || String(period).toLowerCase();
  // The plan names for the title and opening paragraph; pay-as-you-go top-ups aren't "the service".
  const named = plans.filter((i) => i.plan.kind !== 'payg').length ? plans.filter((i) => i.plan.kind !== 'payg') : plans;
  const names = named.map((i) => String(i.product?.name || '').trim()).filter(Boolean);
  const vars: Record<string, string> = {
    contract_number: esc(contract.contract_number || ''),
    today: ukDate(new Date().toISOString()),
    our_company: esc(co.company_trading_name || co.company_name),
    our_legal_name: esc(co.company_name || co.company_trading_name),
    our_reg_number_text: co.company_reg_number ? `, company number ${esc(co.company_reg_number)}` : '',
    our_address: esc(co.address_one_line || ''),
    our_address_text: co.address_one_line ? `, ${esc(co.address_one_line)}` : '',
    our_email: esc(co.company_email || ''),
    our_support_email: esc(co.company_support_email || co.company_email || ''),
    our_phone: esc(co.company_phone || ''),
    client_name: esc(clientName(client)),
    client_address: esc(clientAddress(client)),
    client_address_text: clientAddress(client) ? ` of ${esc(clientAddress(client))}` : '',
    plan_name: esc(names.length ? names.join(' and ') : contract.title || 'managed IT'),
    coverage,
    quantity: String(main?.qty || 1),
    device_limit: plan?.max_devices ? String(plan.max_devices) : 'no limit',
    start_date: ukDate(start),
    end_date: ukDate(end),
    end_date_text: end ? ` (until ${ukDate(end)})` : '',
    term: plan?.frequency === 'None' && !plans.some((i) => i.plan.term_months) ? 'until either of us ends it' : `${months} month${months === 1 ? '' : 's'}`,
    price: money(main?.price || value), value: money(value), price_text: priceText, billing_period: esc(period), billing_text: billingText,
    fees: feesHtml(items, vat),
    renewal_notice_days: String(notice),
    renewal_text: contract.auto_renew === false
      ? 'The agreement ends at the end of the term unless we both agree to renew it.'
      : 'At the end of each term the agreement renews for the same length of time unless either of us ends it as below.',
    services: servicesHtml(items, await sensorNamesFor(items), await coveredAssets(db, client?.id)),
    service_levels: await serviceLevelsHtml(db, plans.find((i) => i.plan.sla_policy_id)?.plan || plan, client),
    support_hours: esc(await supportHours(db)),
  };
  // The editor wraps a placeholder on its own line in <p>; the lists and headings can't go inside one.
  const blocks = String(html || '').replace(/<p>\s*(\{\{(?:services|service_levels|fees)\}\})\s*<\/p>/g, '$1');
  const out = blocks.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  return {
    html: out,
    suggest: {
      title: names.length ? `${names.join(' + ')} – ${clientName(client)}` : '',
      value, billing_period: period, contract_period: months, renewal_notice_days: notice, start_date: start, end_date: end,
      auto_renew: true, plans: names,
    },
  };
}

/** Just the filled text (used when the setup checklist makes a contract). */
export async function fillContract(base44: any, html: string, ctx: { client: any; contract?: any; svc?: any; product?: any; items?: ContractItem[] }) {
  return (await buildContract(base44, html, ctx)).html;
}

export async function sha256(text: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newSignToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/**
 * The agreement split into sections for approval: each <h2> heading starts one (s1, s2, …);
 * anything before the first heading is the introduction. With no headings, the whole agreement
 * is one section. The signing page splits the same way (src/pages/ContractSign.jsx).
 */
export function contractSections(html: string): { id: string; title: string; html: string }[] {
  const src = String(html || '');
  const starts: number[] = [];
  const re = /<h2[\s>]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) starts.push(m.index);
  if (!starts.length) return src.trim() ? [{ id: 's1', title: 'The agreement', html: src }] : [];
  return starts.map((at, i) => {
    const part = src.slice(at, starts[i + 1] ?? src.length);
    const title = (part.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || `Section ${i + 1}`).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
    return { id: `s${i + 1}`, title, html: part };
  });
}

// ── AI-written agreement ──────────────────────────────────────────────────

const plain = (h: any) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** Does the agreement have any words in it (the editor leaves "<p></p>" when empty)? */
export const hasAgreementText = (html: any) => plain(html).length > 0;

/** Only the tags the editor and signing page use; no attributes, scripts or styles. */
export function cleanAgreementHtml(html: string) {
  return String(html || '')
    .replace(/```html?|```/g, '')
    .replace(/<(script|style|iframe|object)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(\/?)(h1|h2|h3|p|ul|ol|li|strong|em|b|i|br)\b[^>]*>/gi, '<$1$2>')
    .replace(/<(?!\/?(h1|h2|h3|p|ul|ol|li|strong|em|b|i|br)>)[^>]+>/gi, '')
    .trim();
}

/**
 * Everything known about the contract, as plain facts for the AI: each product with its cost and
 * what its plan includes (monitoring, security, remote access, reports, reviews), the SLA,
 * support hours, term and company details.
 */
export async function contractFacts(base44: any, ctx: { client: any; contract?: any; svc?: any; product?: any; items?: ContractItem[] }) {
  const db = base44.asServiceRole.entities;
  const co: any = await companyFor(base44);
  const built = await buildContract(base44, '', ctx); // for the dates, term and totals it works out
  const sg: any = built.suggest;
  const { client, svc } = ctx;
  let items: ContractItem[] = ctx.items || [];
  if (!items.length && ctx.product) items = [{ product: ctx.product, plan: planOf(ctx.product), qty: Number(svc?.quantity || 1), price: Number(svc?.unit_price ?? ctx.product?.sell_price ?? 0) }];
  const info = await sensorInfoFor(items);
  const devices = await coveredAssets(db, client?.id);
  const plans = items.filter((i) => i.plan?.enabled);
  const slaId = plans.find((i) => i.plan.sla_policy_id)?.plan.sla_policy_id || client?.sla_policy_id;
  const all = await db.SLAPolicy.list().catch(() => []);
  const sla = (slaId && all.find((s: any) => s.id === slaId)) || all.find((s: any) => /standard/i.test(s.name || '')) || null;
  const pri = (k: string) => sla ? { response_hours: Number(sla[`response_time_${k}`]) || null, fix_target_hours: Number(sla[`resolution_time_${k}`]) || null } : null;
  return {
    provider: { trading_name: co.company_trading_name, legal_name: co.company_name, company_number: co.company_reg_number || null, address: co.address_one_line || null,
      email: co.company_email, support_email: co.company_support_email, phone: co.company_phone, vat_registered: !!co.vat_registered, vat_rate: co.vat_rate || 0 },
    client: { name: clientName(client), address: clientAddress(client) || null, type: client?.client_category === 'Business' || client?.client_category === 'Both' ? 'business' : 'home user (consumer)' },
    contract: { number: ctx.contract?.contract_number || null, start_date: sg.start_date, end_date: sg.end_date, term_months: sg.contract_period, billing: sg.billing_period,
      renewal_notice_days: sg.renewal_notice_days, auto_renew: ctx.contract?.auto_renew !== false, total_per_billing_period: sg.value },
    products: items.map((i) => {
      const p = i.plan;
      const base: any = { name: String(i.product?.name || i.description || '').trim(), description: plain(i.product?.short_description || i.product?.description || '').slice(0, 600) || null,
        quantity: i.qty, unit_price: i.price, line_total: Math.round(i.qty * i.price * 100) / 100 };
      if (!p?.enabled) return { ...base, type: 'product or service (not a managed plan)' };
      return {
        ...base,
        type: { managed: 'managed service plan', essentials: 'Netevo Essentials (remote support access only)', payg: 'pay-as-you-go remote support' }[p.kind as string],
        priced: p.per === 'client' ? 'per client' : 'per device', max_devices: p.max_devices || null, billing: p.frequency, term_months: p.term_months || null,
        management: p.netlock ? 'NetLock RMM agent: patching of Windows and supported apps, remote support, hardware and software inventory' : null,
        remote_access: p.netlock ? { unattended: 'unattended: we may connect without the user present for maintenance; we ask before taking control while someone is using it; sessions logged',
          attended: 'only with the user\'s permission each time; they can end it; sessions logged', none: 'no remote access' }[p.remote_access as string] : 'no remote access',
        monitoring: p.netlock ? {
          base: '24/7 automated monitoring with alerts to us (disk space, services, memory/CPU, unexpected shutdowns), so we often spot and fix problems before you notice them',
          extra_checks: (p.monitoring_sensor_ids || []).map((id: number) => { const x = info.get(Number(id)); return x ? { name: x.name, technical_detail: x.description || null } : { name: `check #${id}` }; }),
          scheduled_tasks: (p.monitoring_job_ids || []).length,
          start: (p.monitoring_sensor_ids || []).length || (p.monitoring_job_ids || []).length ? 'extra checks switch on once the agreement is signed' : null,
        } : null,
        security: p.threatdown ? { products: ((p.threatdown_products || ['ep']) as string[]).filter((x, _i, a) => !(x === 'ep' && a.includes('edr'))).map((x: string) => ({ name: `ThreatDown ${tdLabel(x)}`, what_it_does: TD_PLAIN[x] || null })), servers_covered: !!p.threatdown_servers,
          handling: 'we review security alerts and deal with threats found' } : null,
        reports: [p.status_email ? 'daily service status email on working days' : null, p.monthly_report ? 'monthly health and security report' : null].filter(Boolean),
        service_review: p.review_period && p.review_period !== 'none' ? REVIEW_TEXT[p.review_period] : null,
        pay_as_you_go: p.kind === 'payg' ? { rate_per_hour_ex_vat: p.payg_rate, block_minutes: p.payg_block_minutes, minimum_minutes: p.payg_min_minutes, mode: p.payg_default_mode === 'prepaid' ? 'prepaid credit' : 'invoiced after each job' } : null,
      };
    }),
    devices_covered: {
      note: devices.length ? 'the client\'s devices on our records today; our_agent_installed=false means not yet set up' : 'no devices recorded yet: they are added as our agent is installed',
      paid_for: plans.filter((i) => i.plan.kind !== 'payg').map((i) => ({ product: String(i.product?.name || '').trim(), devices: i.plan.per === 'client' ? (i.plan.max_devices ? `up to ${i.plan.max_devices}` : 'all the client\'s devices') : i.qty })),
      list: devices,
    },
    service_levels: sla ? { name: sla.name, support_hours: await supportHours(db), clock: sla.business_hours_only ? 'support hours only' : '24/7',
      critical: pri('critical'), high: pri('high'), medium: pri('medium'), low: pri('low') } : { support_hours: await supportHours(db) },
  };
}

/** Ask the AI to write the agreement from the facts. Returns clean HTML with numbered <h2> sections. */
export async function aiWriteContract(base44: any, facts: any, reference: string, instructions = '') {
  const prompt = `You are writing a managed IT services agreement for a UK IT support company to send to its client for approval and signature.

Write it from these facts only. Do not invent prices, products, features, response times or company details that aren't in the facts. Where something isn't given, leave it out.

FACTS (JSON):
${JSON.stringify(facts, null, 2)}

A standard version of the agreement is below for the structure and the legal terms we normally use. Keep its legal protections (payment terms, renewal and notice, client responsibilities, security and data protection under UK GDPR, liability limits, consumer rights note, governing law of England and Wales) but rewrite the services, service levels and fees so they describe these products specifically.

STANDARD VERSION:
${plain(reference).slice(0, 12000)}

Who reads it and the tone:
- The reader is a ${facts.client?.type === 'business' ? 'small business owner' : 'home user'} deciding whether to sign. We want to win their business and leave them feeling looked after: confident, warm and reassuring, showing that every part of their IT and security is watched and handled by us, so they can get on with their ${facts.client?.type === 'business' ? 'work' : 'day'}.
- Explain the benefit of each thing in everyday words ("what this means for you"), not just the technical name. No jargon without a short explanation.
- Stay honest: no guarantees that nothing will ever go wrong, no claims beyond the facts, no exclamation marks, no hard sell. The legal sections stay clear and fair.

Requirements:
- Plain, friendly UK English. Short sentences. Use "we" and "you".
- Output HTML only, using just these tags: h1, h2, h3, p, ul, li, strong, br. No other tags, no attributes, no markdown, no code fences.
- Start with <h1>Managed Services Agreement</h1>, then a short paragraph with the agreement number, date, and who it is between.
- Use numbered <h2> headings for each section (e.g. <h2>1. What this agreement covers</h2>). The client approves each <h2> section separately, so keep each section about one topic.
- Include these sections in this order:
  1. What this agreement covers: a short, reassuring overview in a few sentences and a bullet list of the main protections ("in short, you're covered for…").
  2. Devices covered: list every device in devices_covered.list where our_agent_installed is true (name, type, make/model, operating system), say how many devices are paid for, and explain simply that new or replacement devices are added when they tell us and our agent is installed${facts.products?.some((p: any) => p.priced === 'per device') ? ', and extra devices are charged at the per-device price in the fees' : ''}. Mention devices not yet set up (our_agent_installed false) only as "to be set up". If there are no devices, say they will be listed as we set them up.
  3. The services: an <h3> per product, covering management (patching, inventory, what that protects them from), remote access, and reports and reviews with how often.
  4. Monitoring: what 24/7 monitoring means in simple terms, then a bullet for each extra check: its name in <strong> and one or two plain sentences on what it watches for and why it matters to them (use technical_detail to understand it, but do not copy technical wording). Say the extra checks switch on once the agreement is signed if the facts say so.
  5. Security: an <h3> or bullet for each ThreatDown product, explaining in plain words what it protects against and what it does for them (based on what_it_does), whether servers are covered, and that we review alerts and deal with threats found.
  6. Service levels: support hours, and the response and fix target for each priority, saying in plain words what each priority means with an example.
  7. Fees: a list with every product, quantity, unit price and line total, then the total and how it's billed${facts.provider?.vat_registered ? ', saying prices are plus VAT' : ''}.
  Then: payment; renewal and ending the agreement; what we need from you; security and your data; liability; general.
- Pay-as-you-go support: describe the hourly rate, blocks and minimum instead of a fixed fee.
- Prices in pounds with two decimals, e.g. £55.00.
${instructions ? `\nExtra instructions from our staff: ${instructions}\n` : ''}`;
  const r: any = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    response_json_schema: { type: 'object', properties: { html: { type: 'string', description: 'The complete agreement as HTML' } }, required: ['html'] },
  });
  const html = cleanAgreementHtml(typeof r === 'string' ? r : r?.html || '');
  if (!hasAgreementText(html) || !/<h2>/i.test(html)) throw new Error('The AI did not return an agreement. Try again.');
  return html;
}
