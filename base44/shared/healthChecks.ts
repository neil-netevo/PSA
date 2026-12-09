// Public health checks, as data: each check is a definition (questions, scoring, result wording and
// the price mapping for its draft quote). The IT Health Check (id "it") and the Cyber Essentials
// Readiness Check (id "cyber-essentials") are two definitions handled by the same code
// (functions/submitHealthCheck for visitors, functions/healthCheckAdmin for staff).
//
// Everything takes `db` (an entities object) so it can be tested in memory.
import { giveConsent } from './campaign.ts';
import { healthCheckLead } from './prospects.ts';
import { stopEnrollments } from './sequences.ts';

const DAY = 86400_000;
const str = (v: any, max = 200) => String(v ?? '').trim().slice(0, max);

// ── IT Health Check (the original one) ──────────────────────────────────────
// Its questions are in src/components/healthcheck/ITHealthCheckForm.jsx; scoring lives here.
export const IT_RECOMMENDATIONS: Record<string, string> = {
  mfa: "Enable Multi-Factor Authentication (MFA) immediately — it blocks over 99% of account takeover attacks and takes less than an hour to set up.",
  antivirus: "Deploy business-grade endpoint protection across all devices. Consumer antivirus is not sufficient for business environments.",
  phishing_history: "Conduct an urgent security review and implement phishing simulation training for all staff to prevent future incidents.",
  email_filtering: "Implement advanced email filtering (such as Microsoft Defender or Proofpoint) to block phishing, spam, and malicious attachments.",
  cyber_essentials: "Work towards Cyber Essentials certification — it's a government-backed scheme that demonstrates a baseline of cyber security and can reduce your insurance premiums.",
  backs_up: "Implement a 3-2-1 backup strategy urgently: 3 copies of data, on 2 different media, with 1 offsite. Data loss without backups can be catastrophic.",
  backup_location: "Move your backups offsite or to a cloud location. On-site-only backups are lost in the event of fire, flood, or ransomware.",
  restore_test: "Test your backup restore process quarterly. A backup you've never tested is not a backup you can rely on.",
  m365_backup: "Add a third-party backup for your Microsoft 365 or Google Workspace data. Microsoft and Google do not provide full backup protection by default.",
  ransomware_protection: "Implement immutable (air-gapped) backups to protect against ransomware — standard backups can be encrypted by ransomware too.",
  cyber_insurance: "Consider cyber liability insurance — the average UK SME data breach costs £3,230 and cyber insurance can cover recovery costs, legal fees, and reputational damage.",
  business_continuity: "Create a Business Continuity and Disaster Recovery (BCDR) plan. Without one, a significant incident could take your business weeks to recover from.",
  password_policy: "Enforce a password policy and deploy a business password manager. Weak or reused passwords are the #1 cause of data breaches.",
  dedicated_it: "Engage a Managed IT Services Provider (MSP) to proactively manage and monitor your IT — reactive support is always more expensive than prevention.",
  staff_training: "Introduce regular cybersecurity awareness training for all staff. Human error is responsible for over 80% of cyber incidents.",
  software_updates: "Set all devices to receive automatic security patches. Unpatched systems are a leading cause of ransomware infections.",
  recent_outage: "Review your IT resilience and SLA arrangements. Frequent outages indicate systemic issues that a managed service provider can resolve proactively.",
  sensitive_data: "Undertake a GDPR data audit to ensure you are handling sensitive data lawfully. Fines for non-compliance can be significant.",
  regulatory: "Engage a compliance specialist or IT provider to assess and close your regulatory gaps before an audit or incident forces the issue.",
};

export const IT_RISK_LABELS: Record<string, string> = {
  mfa: "No Multi-Factor Authentication in place",
  antivirus: "No business-grade antivirus / endpoint protection",
  phishing_history: "Previous phishing attack or data breach",
  email_filtering: "No email filtering in place",
  cyber_essentials: "Not Cyber Essentials certified",
  backs_up: "No regular data backup",
  backup_location: "Backups stored on-site only",
  restore_test: "Backup restore never tested",
  m365_backup: "No backup for Microsoft 365 / Google Workspace",
  ransomware_protection: "No ransomware / immutable backup protection",
  cyber_insurance: "No cyber liability insurance",
  business_continuity: "No Business Continuity / DR plan",
  password_policy: "No enforced password policy",
  dedicated_it: "No dedicated IT support or managed provider",
  staff_training: "No cybersecurity training for staff",
  software_updates: "Devices not regularly patched or updated",
  recent_outage: "Significant IT outage in last 12 months",
  sensitive_data: "Sensitive data stored without proper compliance",
  regulatory: "Regulatory compliance gaps identified",
};

export function scoreItCheck(answers: Record<string, any>) {
  const vals = Object.entries(answers || {}).map(([k, v]) => [k, Math.max(0, Math.min(2, Math.round(Number(v) || 0)))] as [string, number]);
  const score = vals.reduce((s, [, v]) => s + v, 0);
  const rating = score >= 40 ? 'Good' : score >= 25 ? 'Fair' : 'At Risk';
  const ranked = vals.filter(([k]) => IT_RECOMMENDATIONS[k]).sort((a, b) => a[1] - b[1]);
  const keys = [...ranked.filter(([, v]) => v === 0), ...ranked.filter(([, v]) => v === 1)].map(([k]) => k);
  return {
    score, rating,
    highest_risk_flags: keys.slice(0, 3).filter((k) => IT_RISK_LABELS[k]).map((k) => IT_RISK_LABELS[k]),
    recommendations: keys.slice(0, 8).map((k) => IT_RECOMMENDATIONS[k]),
  };
}

// ── Cyber Essentials Readiness Check ────────────────────────────────────────
type Opt = { label: string; value: 0 | 1 | 2 };
export type CeQuestion = { id: string; text: string; hint?: string; options: Opt[]; fix: string; gap: string };
export type CeArea = { id: string; title: string; fine: string; questions: CeQuestion[] };

const YES_PARTLY_NO = (partly = 'Partly, or not sure'): Opt[] => [{ label: 'Yes', value: 2 }, { label: partly, value: 1 }, { label: 'No', value: 0 }];

export const CE_CHECK = {
  id: 'cyber-essentials',
  title: 'Cyber Essentials Readiness Check',
  intro: 'Thirteen quick questions across the five areas Cyber Essentials checks. About 5 minutes. You get an instant result and a copy by email.',
  fund_note: "Small businesses can currently get 75% off Cyber Essentials certification through the government's First Step Fund, until March 2027 or until funding runs out.",
  bands: ['Likely to pass', 'Close', 'Not ready yet'] as const,
  areas: [
    {
      id: 'firewalls', title: 'Firewalls', fine: 'Your internet connections and laptops are behind a firewall.',
      questions: [
        { id: 'fw_router', text: 'Do all your office internet connections go through a router or firewall whose admin password has been changed from the default?',
          options: YES_PARTLY_NO(), fix: "change the router or firewall's default admin password", gap: 'firewall_review' },
        { id: 'fw_laptops', text: 'Do all laptops used outside the office have their built-in firewall switched on?',
          options: YES_PARTLY_NO('Some of them, or not sure'), fix: 'switch on the built-in firewall on every laptop', gap: 'firewall_review' },
      ],
    },
    {
      id: 'secure_config', title: 'Secure configuration', fine: 'Your computers and phones are tidied up and lock themselves.',
      questions: [
        { id: 'sc_unused', text: 'Have unused user accounts and software been removed from your computers and phones?',
          options: YES_PARTLY_NO(), fix: 'remove unused accounts and software', gap: 'account_audit' },
        { id: 'sc_lock', text: 'Do all devices lock automatically and need a PIN, password or fingerprint to unlock?',
          options: YES_PARTLY_NO('Some of them, or not sure'), fix: 'make every device lock itself and need a PIN, password or fingerprint', gap: 'device_policy' },
      ],
    },
    {
      id: 'updates', title: 'Security update management', fine: 'Your systems are supported and kept up to date.',
      questions: [
        { id: 'up_supported', text: 'Are all computers running a supported version of Windows or macOS?', hint: 'For example, no Windows 10 without paid extended updates.',
          options: YES_PARTLY_NO(), fix: 'upgrade or replace computers on unsupported versions of Windows or macOS', gap: 'unsupported_software' },
        { id: 'up_14days', text: 'Are operating system and app updates installed within 14 days of release?',
          options: [{ label: 'Yes, automatically', value: 2 }, { label: 'Usually, or not sure', value: 1 }, { label: 'No', value: 0 }], fix: 'install updates within 14 days (switch on automatic updates)', gap: 'device_policy' },
        { id: 'up_eol', text: 'Is any software in use that no longer gets security updates?',
          options: [{ label: 'No', value: 2 }, { label: 'Not sure', value: 1 }, { label: 'Yes', value: 0 }], fix: 'remove or replace software that no longer gets security updates', gap: 'unsupported_software' },
      ],
    },
    {
      id: 'access', title: 'User access control', fine: 'Everyone has their own login, admin rights are limited and MFA is on.',
      questions: [
        { id: 'ua_own_login', text: 'Does each person have their own login, with no shared accounts?',
          options: YES_PARTLY_NO(), fix: 'give each person their own login and stop sharing accounts', gap: 'account_audit' },
        { id: 'ua_admin', text: 'Do staff use a normal account day to day, with admin rights only for IT tasks?',
          options: YES_PARTLY_NO(), fix: 'take admin rights off everyday accounts', gap: 'admin_rights' },
        { id: 'ua_mfa', text: 'Is multi-factor authentication switched on for Microsoft 365 or Google Workspace and any other cloud services?',
          options: [{ label: 'Yes, for everyone', value: 2 }, { label: 'For some people or services', value: 1 }, { label: 'No', value: 0 }], fix: 'switch on multi-factor authentication for every cloud service', gap: 'mfa_rollout' },
        { id: 'ua_leavers', text: 'When someone leaves, are their accounts disabled the same day?',
          options: [{ label: 'Yes', value: 2 }, { label: 'Usually, but not always', value: 1 }, { label: 'No', value: 0 }], fix: "disable leavers' accounts on their last day", gap: 'account_audit' },
      ],
    },
    {
      id: 'malware', title: 'Malware protection', fine: 'Your computers have anti-malware and staff can only install approved apps.',
      questions: [
        { id: 'mw_antimalware', text: 'Do all computers have anti-malware software that updates itself?', hint: 'For example, Microsoft Defender switched on.',
          options: YES_PARTLY_NO('Some of them, or not sure'), fix: 'put self-updating anti-malware on every computer', gap: 'malware_protection' },
        { id: 'mw_app_stores', text: 'Are staff stopped from installing apps from outside approved stores?',
          options: YES_PARTLY_NO(), fix: 'stop apps being installed from outside approved stores', gap: 'app_control' },
      ],
    },
  ] as CeArea[],
  about: {
    company_types: ['Ltd', 'LLP', 'Sole trader', 'Partnership', 'Other'],
    asked_for_ce: ['Yes', 'No', 'Not sure'],
    it_provider: ['Nobody', 'Someone in-house', 'An IT company', 'Other'],
  },
};

export const CE_QUESTIONS = CE_CHECK.areas.flatMap((a) => a.questions.map((q) => ({ ...q, area: a.id })));
export const CE_MAX = CE_QUESTIONS.length * 2;

/** The definition the public form renders (no prices). */
export function publicDefinition(id: string) {
  if (id !== CE_CHECK.id) return null;
  return {
    id: CE_CHECK.id, title: CE_CHECK.title, intro: CE_CHECK.intro, fund_note: CE_CHECK.fund_note, about: CE_CHECK.about,
    areas: CE_CHECK.areas.map((a) => ({ id: a.id, title: a.title, questions: a.questions.map((q) => ({ id: q.id, text: q.text, hint: q.hint || null, options: q.options })) })),
  };
}

export type CeResult = {
  score: number; max: number; band: typeof CE_CHECK.bands[number];
  areas: { id: string; title: string; status: 'ok' | 'partly' | 'gaps'; score: number; max: number; line: string; fixes: string[] }[];
  gaps: string[]; // question ids answered 0
};

/** Score the answers. Throws (plain message) if any question is missing or not 0, 1 or 2. */
export function scoreCe(answers: Record<string, any>): CeResult {
  const a: Record<string, number> = {};
  for (const q of CE_QUESTIONS) {
    const v = Number(answers?.[q.id]);
    if (![0, 1, 2].includes(v) || answers?.[q.id] === '' || answers?.[q.id] == null) throw new Error('Please answer every question');
    a[q.id] = v;
  }
  const areas = CE_CHECK.areas.map((area) => {
    const scores = area.questions.map((q) => a[q.id]);
    const fixes = area.questions.filter((q) => a[q.id] < 2).map((q) => q.fix);
    const status = scores.every((s) => s === 2) ? 'ok' : scores.some((s) => s === 0) ? 'gaps' : 'partly';
    const line = status === 'ok' ? area.fine
      : `${status === 'gaps' ? 'Needs fixing' : 'Nearly there'}: ${fixes.join('; ')}.`.replace(/^(.)/, (m) => m.toUpperCase());
    return { id: area.id, title: area.title, status, score: scores.reduce((x, y) => x + y, 0), max: scores.length * 2, line, fixes } as CeResult['areas'][number];
  });
  const vals = Object.values(a);
  const band = vals.every((v) => v === 2) ? 'Likely to pass' : vals.some((v) => v === 0) ? 'Not ready yet' : 'Close';
  return { score: vals.reduce((x, y) => x + y, 0), max: CE_MAX, band, areas, gaps: CE_QUESTIONS.filter((q) => a[q.id] === 0).map((q) => q.id) };
}

export type CeAbout = { company_name: string; contact_name: string; email: string; phone: string; postcode: string; staff_count: number | null; computer_count: number | null;
  company_type: string; asked_for_ce: string; it_provider: string; marketing_opt_in: boolean };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const count = (v: any) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 && n < 100000 ? n : null; };

/** Clean and check the "about the business" answers. Throws a plain message. */
export function cleanAbout(b: any): CeAbout {
  const about: CeAbout = {
    company_name: str(b?.company_name), contact_name: str(b?.contact_name), email: str(b?.email, 254).toLowerCase(), phone: str(b?.phone, 40),
    postcode: str(b?.postcode, 10).toUpperCase(), staff_count: count(b?.staff_count), computer_count: count(b?.computer_count),
    company_type: CE_CHECK.about.company_types.includes(b?.company_type) ? b.company_type : '',
    asked_for_ce: CE_CHECK.about.asked_for_ce.includes(b?.asked_for_ce) ? b.asked_for_ce : 'Not sure',
    it_provider: CE_CHECK.about.it_provider.includes(b?.it_provider) ? b.it_provider : '',
    marketing_opt_in: b?.marketing_opt_in === true,
  };
  if (!about.company_name || !about.contact_name) throw new Error('Please give your name and company name');
  if (!EMAIL_RE.test(about.email)) throw new Error('Please give a valid email address');
  if (!about.staff_count) throw new Error('Please say how many staff you have');
  if (!about.company_type) throw new Error('Please choose your company type');
  return about;
}

/** Spec 1 legal form from the company type answer ("Other" stays Other: staff set it later). */
export const legalFormFromType = (t: string) => (['Ltd', 'LLP', 'Sole trader', 'Partnership'].includes(t) ? t : 'Other');

export const ceTaskPriority = (band: string, askedForCe: string) => (band === 'Not ready yet' || askedForCe === 'Yes' ? 'High' : 'Medium');

/**
 * A visitor submitted the Cyber Essentials check: store it, create or match the prospect, record an
 * explicit opt-in if they ticked the box, stop any sequence (reason Health Check) and make the
 * follow-up task. Returns what the result page and the emails need.
 */
export async function submitCeCheck(db: any, body: any, o: { now?: Date } = {}) {
  const now = o.now || new Date();
  const result = scoreCe(body?.answers || {});
  const about = cleanAbout(body?.about || body);
  const today = now.toISOString().slice(0, 10);
  const submission = await db.ITHealthCheck.create({
    check_type: CE_CHECK.id, contact_name: about.contact_name, company_name: about.company_name, email: about.email, phone: about.phone,
    answers: Object.fromEntries(CE_QUESTIONS.map((q) => [q.id, Number(body.answers[q.id])])), about,
    score: result.score, max_score: result.max, rating: result.band, area_results: result.areas,
    highest_risk_flags: CE_QUESTIONS.filter((q) => result.gaps.includes(q.id)).map((q) => q.fix),
    recommendations: result.areas.filter((a) => a.status !== 'ok').map((a) => `${a.title}: ${a.line}`),
    marketing_opt_in: about.marketing_opt_in, submitted_at: now.toISOString(),
  });

  const facts: any = { legal_form: legalFormFromType(about.company_type), staff_count: about.staff_count, postcode: about.postcode || undefined };
  if (about.asked_for_ce === 'Yes') { facts.last_trigger = 'Asked for Cyber Essentials'; facts.last_trigger_at = today; }
  const lead = await healthCheckLead(db, { contact_name: about.contact_name, company_name: about.company_name, email: about.email, phone: about.phone, facts,
    note: `Lead from the Cyber Essentials Readiness Check: ${result.band} (${result.score}/${result.max}).` },
    (c) => stopEnrollments(db, c.id, 'Health Check', { by: 'health check' }));
  await db.ITHealthCheck.update(submission.id, { linked_client_id: lead.client.id });

  if (about.marketing_opt_in) {
    await giveConsent({ entities: db }, lead.client, 'health_check', { note: 'Ticked the opt-in box on the Cyber Essentials Readiness Check', recorded_by: 'website' }).catch(() => {});
  }

  const priority = ceTaskPriority(result.band, about.asked_for_ce);
  const leadLine = lead.created ? 'New prospect created from this check.' : `Matched existing ${lead.client.status === 'Prospect' ? 'prospect' : 'client'} by ${lead.matched_by}${lead.stage_moved ? '; sales stage moved to Engaged' : ''}.`;
  const task = await db.CRMTask.create({
    client_id: lead.client.id,
    title: `Cyber Essentials check follow-up — ${about.company_name} (${result.band}${about.asked_for_ce === 'Yes' ? ', asked for CE' : ''})`,
    task_type: 'Follow-up', contact_method: 'Phone Call', status: 'Pending', priority, auto_triggered: true,
    due_date: new Date(now.getTime() + 2 * DAY).toISOString().slice(0, 10),
    notes: [
      `Lead from the Cyber Essentials Readiness Check. ${leadLine}`,
      `Contact: ${about.contact_name} · ${about.email} · ${about.phone || 'no phone'}`,
      `Result: ${result.band} (${result.score}/${result.max})`,
      `Staff ${about.staff_count}, computers ${about.computer_count ?? '?'}, ${about.company_type}; asked for Cyber Essentials: ${about.asked_for_ce}; IT today: ${about.it_provider || '?'}`,
      '', ...result.areas.map((a) => `${a.title}: ${a.line}`), '', `[health_check_id:${submission.id}]`,
    ].join('\n'),
  });
  await db.ITHealthCheck.update(submission.id, { linked_crm_id: task.id });
  return { submission: { ...submission, linked_client_id: lead.client.id, linked_crm_id: task.id }, result, about, lead, task };
}

// ── Draft quote ─────────────────────────────────────────────────────────────
export type PriceItem = { name: string; description: string; price: number };
export type PriceList = {
  managed: PriceItem & { product_id?: string | null };
  gaps: Record<string, PriceItem>;
  ce_prep: PriceItem;
};

/** Defaults until Neil edits them (Health check leads → Price list). One-off prices are placeholders. */
export const DEFAULT_PRICE_LIST: PriceList = {
  managed: { name: 'Managed IT support', description: 'Proactive managed IT support per user per month: helpdesk, monitoring, patching, endpoint protection and Microsoft 365 management.', price: 70, product_id: null },
  gaps: {
    firewall_review: { name: 'Firewall review and configuration', description: 'Change default router/firewall passwords, close unneeded ports and switch on laptop firewalls.', price: 195 },
    account_audit: { name: 'Leaver process and account audit', description: 'Remove unused and shared accounts and software; set up a same-day leaver process.', price: 145 },
    device_policy: { name: 'Device update and lock-screen policy', description: 'Automatic updates within 14 days and screen lock with PIN, password or biometrics on every device.', price: 195 },
    unsupported_software: { name: 'Remove unsupported software', description: 'Find and remove or replace operating systems and apps that no longer get security updates (any hardware quoted separately).', price: 145 },
    admin_rights: { name: 'Remove everyday admin rights', description: 'Standard user accounts for day-to-day work, separate admin accounts for IT tasks.', price: 145 },
    mfa_rollout: { name: 'MFA rollout', description: 'Switch on multi-factor authentication for Microsoft 365 / Google Workspace and other cloud services, with staff set-up.', price: 245 },
    malware_protection: { name: 'Anti-malware deployment', description: 'Self-updating anti-malware on every computer, centrally monitored.', price: 95 },
    app_control: { name: 'Application control', description: 'Stop staff installing apps from outside approved stores.', price: 145 },
  },
  ce_prep: { name: 'Cyber Essentials preparation support', description: 'Help preparing for the Cyber Essentials self-assessment. The certification fee is paid by you to the certification body and is not included.', price: 395 },
};

export function normalisePriceList(v: any): PriceList {
  const item = (x: any, d: PriceItem): PriceItem => ({ name: str(x?.name, 120) || d.name, description: str(x?.description, 600) || d.description, price: Math.max(0, Math.round((Number(x?.price ?? d.price) || 0) * 100) / 100) });
  const gaps: Record<string, PriceItem> = {};
  for (const [k, d] of Object.entries(DEFAULT_PRICE_LIST.gaps)) gaps[k] = item(v?.gaps?.[k], d);
  return { managed: { ...item(v?.managed, DEFAULT_PRICE_LIST.managed), product_id: v?.managed?.product_id ? String(v.managed.product_id) : null }, gaps, ce_prep: item(v?.ce_prep, DEFAULT_PRICE_LIST.ce_prep) };
}

export type QuoteLine = { key: string; name: string; description: string; quantity: number; unit_price: number; monthly?: boolean; optional?: boolean; from?: string[] };

/**
 * Lines for the Cyber Essentials draft quote: managed IT support sized to the business (computers,
 * else staff), one-off lines only for areas with a 0 answer, and Cyber Essentials preparation only
 * when staff tick it. The certification fee is never quoted.
 */
export function ceQuoteLines(sub: { answers: Record<string, any>; about?: any }, prices: PriceList, o: { includePrep?: boolean } = {}): QuoteLine[] {
  const qty = count(sub.about?.computer_count) || count(sub.about?.staff_count) || 1;
  const lines: QuoteLine[] = [{ key: 'managed', name: prices.managed.name, description: prices.managed.description, quantity: qty, unit_price: prices.managed.price, monthly: true }];
  const from = new Map<string, string[]>();
  for (const q of CE_QUESTIONS) if (Number(sub.answers?.[q.id]) === 0) from.set(q.gap, [...(from.get(q.gap) || []), q.id]);
  for (const [k, qs] of from) {
    const p = prices.gaps[k];
    if (p) lines.push({ key: k, name: p.name, description: p.description, quantity: 1, unit_price: p.price, from: qs });
  }
  if (o.includePrep) lines.push({ key: 'ce_prep', name: prices.ce_prep.name, description: prices.ce_prep.description, quantity: 1, unit_price: prices.ce_prep.price, optional: true });
  return lines;
}

/** Quote record (draft) from those lines. VAT rate 0 unless VAT registered. */
export function ceQuoteRecord(sub: any, lines: QuoteLine[], o: { vatRate: number; quoteNumber: string; today: string }) {
  const k = 1 + o.vatRate / 100;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const item = (l: QuoteLine, i: number) => {
    const total = r2(l.quantity * l.unit_price);
    return { id: `item_${l.key}_${i}`, name: l.name, description: l.description, quantity: l.quantity, unit_price: l.unit_price, unit_price_inc_vat: r2(l.unit_price * k),
      total_price: total, total_price_inc_vat: r2(total * k), margin_percent: 0,
      ...(l.monthly ? { is_monthly_fee: true, monthly_price_inc_vat: r2(total * k), hide_unit_price: false } : {}) };
  };
  const section = (id: string, title: string, description: string, ls: QuoteLine[], optional = false) => {
    const items = ls.map(item);
    const t = r2(items.reduce((s, x) => s + x.total_price, 0));
    return { id, title, description, items, section_total: t, section_total_inc_vat: r2(t * k), layout: 'lines', is_optional: optional };
  };
  const managed = lines.filter((l) => l.monthly), oneOff = lines.filter((l) => !l.monthly && !l.optional), optional = lines.filter((l) => l.optional);
  const qty = managed[0]?.quantity || 1;
  const sections = [
    section('sec_managed', 'Managed IT support (monthly)', `${qty} user${qty === 1 ? '' : 's'} at ${managed[0] ? `£${managed[0].unit_price.toFixed(2)}` : ''} per user per month. Keeps the Cyber Essentials controls in place day to day.`, managed),
    ...(oneOff.length ? [section('sec_gaps', 'One-off work to close the gaps', 'For the areas your Cyber Essentials Readiness Check answered "No".', oneOff)] : []),
    ...(optional.length ? [section('sec_ce_prep', 'Optional: Cyber Essentials preparation support', 'Only if you would like help with the self-assessment. The certification fee is paid by you to the certification body.', optional, true)] : []),
  ];
  const subtotal = r2(sections.filter((s) => !s.is_optional).reduce((s, x) => s + x.section_total, 0));
  const vat_amount = r2(subtotal * o.vatRate / 100);
  const a = sub.about || {};
  return {
    quote_number: o.quoteNumber, client_id: sub.linked_client_id, title: `Managed IT and Cyber Essentials readiness — ${sub.company_name}`, status: 'draft',
    quote_date: o.today, valid_until: new Date(Date.parse(o.today) + 30 * DAY).toISOString().slice(0, 10),
    intro_text: `Dear ${sub.contact_name},\n\nThank you for completing our Cyber Essentials Readiness Check. Your result was "${sub.rating}" (${sub.score}/${sub.max_score || CE_MAX}).\n\nOur managed IT support keeps the five Cyber Essentials controls in place day to day. ${oneOff.length ? 'The one-off items close the gaps your answers showed. ' : ''}The Cyber Essentials certification fee itself is paid directly to the certification body and isn't part of this quote.${a.computer_count ? '' : '\n\n(Sized on your number of staff; we will confirm the number of computers.)'}`,
    sections, subtotal, vat_rate: o.vatRate, vat_amount, total: r2(subtotal + vat_amount),
    notes: `Generated from Cyber Essentials Readiness Check ${sub.id}. Monthly managed service shown as the first month in the totals.`,
  };
}
