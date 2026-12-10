// Sales prospects held as Client records (status "Prospect").
// Used by the prospects function, submitHealthCheck, campaign audiences and the billing/renewal guards.
// Everything that touches the database takes `db` (an entities object, e.g. base44.asServiceRole.entities)
// so it can be tested with an in-memory stand-in (server/tests/prospects_test.ts).

export const SALES_STAGES = ['Targeted', 'In sequence', 'Engaged', 'Meeting booked', 'Proposal sent', 'Won', 'Lost'] as const;
export const OPEN_STAGES = ['Targeted', 'In sequence', 'Engaged', 'Meeting booked', 'Proposal sent'];
export const LOST_REASONS = ['Price', 'Timing', 'Stayed with current provider', 'No reply', 'Too small', 'Other'];
export const LEGAL_FORMS = ['Ltd', 'LLP', 'PLC', 'Sole trader', 'Partnership', 'Charity', 'Other corporate body', 'Other', 'Unknown'];

/**
 * Legal form from a Companies House company profile `type`. Anything on the register with its own
 * legal personality is a corporate subscriber under PECR. Limited and Scottish partnerships map to
 * Partnership (opt-in needed), the cautious reading. Guarantee companies (often charities) map to
 * Ltd: corporate either way; change it to Charity by hand if it is one.
 */
export function chLegalForm(type: string): string {
  const t = String(type || '').toLowerCase().trim();
  if (!t) return 'Unknown';
  if (t === 'llp') return 'LLP';
  if (['plc', 'old-public-company', 'european-public-limited-liability-company-se'].includes(t)) return 'PLC';
  if (t.includes('charitable-incorporated-organisation')) return 'Charity';
  if (t === 'ltd' || t.startsWith('private-limited') || t.startsWith('private-unlimited')) return 'Ltd';
  if (t === 'limited-partnership' || t === 'scottish-partnership') return 'Partnership';
  return 'Other corporate body'; // registered societies, royal charter, NI companies, colleges, overseas companies …
}
export const SEGMENTS = ['Professional services', 'Trades and construction', 'Manufacturing', 'Healthcare', 'Office services', 'Other'];
export const LEAD_SOURCES = ['Outbound', 'Health Check', 'Referral', 'Partner', 'Event', 'Inbound call', 'Website', 'Other'];
export const SCORE_BANDS = ['Hot', 'Warm', 'Cold'];

/** Prospects are clients we haven't won yet. They stay out of billing, renewals and client counts. */
export const isProspect = (c: any): boolean => !!c && c.status === 'Prospect';

/** Hot 70+, Warm 45-69, Cold under 45. Null when there is no score. */
export function scoreBand(score: any): 'Hot' | 'Warm' | 'Cold' | null {
  if (score === null || score === undefined || score === '') return null;
  const n = Number(score);
  if (!Number.isFinite(n)) return null;
  return n >= 70 ? 'Hot' : n >= 45 ? 'Warm' : 'Cold';
}

// ── Distance from base ──────────────────────────────────────────────────────
/** Netevo's base: Hixon, ST18 0 (village centre). Distances are straight-line miles. */
export const BASE = { label: 'Hixon ST18 0', lat: 52.8295, lng: -1.9985 };

export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export const normPostcode = (p: any) => String(p || '').toUpperCase().replace(/\s+/g, '');

/** Look up postcodes on postcodes.io (no key; the travel planner uses it too). Falls back to the outcode. */
export async function postcodeLocations(postcodes: string[], fetcher: typeof fetch = fetch): Promise<Map<string, { lat: number; lng: number }>> {
  const base = (Deno.env.get('POSTCODES_BASE_URL') || 'https://api.postcodes.io').replace(/\/$/, '');
  const out = new Map<string, { lat: number; lng: number }>();
  const wanted = [...new Set(postcodes.map(normPostcode).filter((p) => p.length >= 2))];
  for (let i = 0; i < wanted.length; i += 100) {
    const chunk = wanted.slice(i, i + 100);
    try {
      const r = await fetcher(`${base}/postcodes`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postcodes: chunk }) });
      const j = await r.json();
      for (const x of j?.result || []) {
        if (x?.result?.latitude != null) out.set(normPostcode(x.query), { lat: x.result.latitude, lng: x.result.longitude });
      }
    } catch { /* network trouble: leave these blank */ }
  }
  // Partial or mistyped postcodes: use the outcode's centre (e.g. "ST16").
  for (const p of wanted.filter((p) => !out.has(p))) {
    const outcode = p.length > 4 ? p.slice(0, -3) : p;
    try {
      const r = await fetcher(`${base}/outcodes/${encodeURIComponent(outcode)}`);
      const j = await r.json();
      if (j?.result?.latitude != null) out.set(p, { lat: j.result.latitude, lng: j.result.longitude });
    } catch { /* ignore */ }
  }
  return out;
}

export async function distanceFromBase(postcode: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  const loc = (await postcodeLocations([postcode], fetcher)).get(normPostcode(postcode));
  return loc ? milesBetween(BASE, loc) : null;
}

// ── Matching ────────────────────────────────────────────────────────────────
export const normEmail = (e: any) => String(e || '').trim().toLowerCase();
export const normName = (s: any) => String(s || '').trim().toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ')
  .replace(/\b(limited|ltd|llp|plc)$/, '').trim();

/** Companies House numbers: upper case, no spaces, all-digit numbers padded to 8 (e.g. 1234567 → 01234567). */
export function normCompanyNumber(n: any): string {
  const s = String(n ?? '').toUpperCase().replace(/\s+/g, '');
  return /^\d{1,7}$/.test(s) ? s.padStart(8, '0') : s;
}

/** Find a client by email first, then by company name. Archived clients are ignored. */
export function findClientMatch(clients: any[], who: { email?: string; company_name?: string }): { client: any; by: 'email' | 'company name' } | null {
  const live = clients.filter((c) => !c.archived && c.company_name !== 'Unknown Client');
  const email = normEmail(who.email);
  if (email) {
    const hits = live.filter((c) => normEmail(c.email) === email);
    // Prefer a prospect, then the oldest record (the original rather than a duplicate).
    if (hits.length) return { client: hits.sort((a, b) => Number(isProspect(b)) - Number(isProspect(a)) || String(a.created_date || '').localeCompare(String(b.created_date || '')))[0], by: 'email' };
  }
  const name = normName(who.company_name);
  if (name) {
    const hit = live.find((c) => normName(c.company_name) === name);
    if (hit) return { client: hit, by: 'company name' };
  }
  return null;
}

export async function listAllClients(db: any): Promise<any[]> {
  const PAGE = 5000; let skip = 0; let all: any[] = [];
  while (true) {
    const batch = await db.Client.filter({ archived: { $ne: true } }, '-created_date', PAGE, skip);
    all = all.concat(batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
  }
  return all;
}

export async function nextClientRef(db: any): Promise<number> {
  const all = await db.Client.list('-created_date', 20000);
  return all.reduce((m: number, c: any) => { const n = parseInt(c.client_ref); return isNaN(n) ? m : Math.max(m, n); }, 0) + 1;
}

/** Defaults every new prospect gets. */
export function prospectDefaults(c: any = {}) {
  return {
    status: 'Prospect',
    client_type: c.client_type || 'Prospect',
    client_category: c.client_category || 'Business',
    legal_form: c.legal_form || 'Unknown',
    sales_stage: c.sales_stage || 'Targeted',
  };
}

// ── Health Check → prospect ─────────────────────────────────────────────────
/**
 * Link an IT Health Check submission to a client:
 *  - matches an existing client (email, then company name) → use it; a prospect at Targeted or
 *    In sequence moves to Engaged;
 *  - no match → a new prospect (lead source Health Check, stage Engaged).
 * Stage history is written by the Client trigger (see onClientChange).
 */
export type LeadFacts = { legal_form?: string; staff_count?: number; postcode?: string; last_trigger?: string; last_trigger_at?: string };

/** What a health check adds to a matched client: blanks filled in (never overwriting staff entries), a new trigger always. */
export function leadFactsPatch(c: any, f: LeadFacts = {}) {
  const patch: any = {};
  if (f.legal_form && (!c.legal_form || c.legal_form === 'Unknown')) patch.legal_form = f.legal_form;
  if (f.staff_count && !(Number(c.staff_count) > 0)) patch.staff_count = f.staff_count;
  if (f.postcode && !String(c.postcode || '').trim()) patch.postcode = f.postcode;
  if (f.last_trigger) { patch.last_trigger = f.last_trigger; patch.last_trigger_at = f.last_trigger_at || new Date().toISOString().slice(0, 10); }
  return patch;
}

export async function healthCheckLead(db: any, sub: { contact_name?: string; company_name?: string; email?: string; phone?: string; score?: number; rating?: string;
  facts?: LeadFacts; note?: string },
  onMatched?: (client: any) => Promise<unknown>) {
  const now = new Date().toISOString();
  const clients = await listAllClients(db);
  const m = findClientMatch(clients, sub);
  if (m) {
    const c = m.client;
    // e.g. stop their email sequence (reason Health Check) before the stage moves.
    if (onMatched) await onMatched(c);
    let stage_moved = false;
    const patch: any = leadFactsPatch(c, sub.facts);
    if (isProspect(c) && (!c.sales_stage || c.sales_stage === 'Targeted' || c.sales_stage === 'In sequence')) {
      Object.assign(patch, { sales_stage: 'Engaged', stage_changed_at: now });
      stage_moved = true;
    }
    if (Object.keys(patch).length) { await db.Client.update(c.id, patch); Object.assign(c, patch); }
    return { client: c, created: false, matched_by: m.by, stage_moved };
  }
  const parts = String(sub.contact_name || '').trim().split(/\s+/);
  const phone = String(sub.phone || '').trim();
  const client = await db.Client.create({
    ...prospectDefaults(),
    ...leadFactsPatch({}, sub.facts),
    company_name: String(sub.company_name || '').trim() || String(sub.contact_name || '').trim(),
    first_name: parts[0] || '',
    last_name: parts.slice(1).join(' '),
    email: String(sub.email || '').trim(),
    ...(phone ? (/^(\+?44|0)7/.test(phone.replace(/\s+/g, '')) ? { mobile: phone } : { phone }) : {}),
    client_ref: String(await nextClientRef(db)),
    lead_source: 'Health Check',
    sales_stage: 'Engaged',
    stage_changed_at: now,
    notes: sub.note || `Lead from IT Health Check. Score: ${sub.score ?? '?'}/50 — ${sub.rating || ''}`.trim(),
  });
  return { client, created: true, matched_by: null, stage_moved: false };
}

// ── Stage changes (Client entity trigger) ───────────────────────────────────
/**
 * Runs for every Client create/update (workflow "Prospects - Stage History").
 *  - new prospect without a stage → Targeted (plus Business / legal form Unknown defaults)
 *  - sales_stage changed → stage_changed_at set (unless the same save set it) and a SalesStageChange row
 * Returns what it did, for tests and logs.
 */
export async function onClientChange(db: any, payload: any, changedBy = 'system') {
  const type = payload?.event?.type;
  const id = payload?.event?.entity_id || payload?.data?.id;
  if (!id || (type !== 'create' && type !== 'update')) return { skipped: true };
  // Act on the saved record, not the posted payload (anyone could post a made-up event).
  const cur = (await db.Client.filter({ id }))[0];
  if (!cur) return { skipped: true };

  // A brand-new prospect (or one just switched to Prospect) gets its defaults; that save fires this again.
  if (isProspect(cur) && !cur.sales_stage) {
    const d = prospectDefaults(cur);
    const patch: any = { sales_stage: d.sales_stage, stage_changed_at: new Date().toISOString() };
    if (!cur.client_category) patch.client_category = d.client_category;
    if (!cur.legal_form) patch.legal_form = d.legal_form;
    await db.Client.update(id, patch);
    return { defaults: patch };
  }

  const to = cur.sales_stage || null;
  if (!to) return { skipped: true };
  // "From" is where the history last left it, so a repeated or replayed event adds nothing.
  const last = (await db.SalesStageChange.filter({ client_id: id }, '-created_date', 1))[0];
  const from = last ? last.to_stage : (type === 'create' ? null : (payload?.old_data?.sales_stage || null));
  if (from === to) return { skipped: true };

  // Keep stage_changed_at if this save set it; otherwise stamp it now.
  const fresh = cur.stage_changed_at && (!last || String(cur.stage_changed_at) > String(last.changed_at));
  const at = fresh ? cur.stage_changed_at : new Date().toISOString();
  if (at !== cur.stage_changed_at) await db.Client.update(id, { stage_changed_at: at });
  const row = await db.SalesStageChange.create({
    client_id: id, from_stage: from, to_stage: to, changed_at: at, changed_by: changedBy,
    ...(to === 'Lost' && cur.lost_reason ? { lost_reason: cur.lost_reason } : {}),
  });
  return { history: row };
}

/** Field changes for "Mark as won". */
export function wonPatch(c: any, now = new Date().toISOString()) {
  return {
    status: 'Active',
    sales_stage: 'Won',
    won_at: now,
    stage_changed_at: now,
    lost_reason: null,
    ...(c.client_type === 'Prospect' || !c.client_type ? { client_type: 'Break/Fix' } : {}),
    // Customer since = the day they were won (prospects never had one that meant anything).
    customer_since: now.slice(0, 10),
    customer_since_source: 'won from prospect',
  };
}

/** Field changes for marking a prospect Lost. Throws without a valid reason. */
export function lostPatch(reason: string, now = new Date().toISOString()) {
  if (!LOST_REASONS.includes(reason)) throw new Error('Choose why it was lost');
  return { sales_stage: 'Lost', lost_reason: reason, stage_changed_at: now };
}

// ── CSV import ──────────────────────────────────────────────────────────────
/** RFC 4180-ish CSV parser (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

// Header aliases → Client field. Headers are compared lower-case with spaces/punctuation removed.
const HEADER_MAP: Record<string, string> = {
  companyname: 'company_name', company: 'company_name', name: 'company_name', businessname: 'company_name',
  companynumber: 'company_number', companyno: 'company_number', crn: 'company_number', companieshousenumber: 'company_number',
  address: 'address_line1', address1: 'address_line1', addressline1: 'address_line1', address2: 'address_line2', addressline2: 'address_line2',
  town: 'city', city: 'city', county: 'county', postcode: 'postcode', postalcode: 'postcode',
  website: 'website', web: 'website', url: 'website', phone: 'phone', telephone: 'phone', tel: 'phone', mobile: 'mobile',
  email: 'email', emailaddress: 'email', contactname: 'contact_name', contact: 'contact_name',
  firstname: 'first_name', lastname: 'last_name', surname: 'last_name',
  legalform: 'legal_form', companytype: 'legal_form', siccodes: 'sic_codes', sic: 'sic_codes', siccode: 'sic_codes',
  segment: 'segment', sector: 'segment', staffcount: 'staff_count', staff: 'staff_count', employees: 'staff_count',
  leadscore: 'lead_score', score: 'lead_score', leadsource: 'lead_source', source: 'lead_source',
  currentitprovider: 'current_it_provider', itprovider: 'current_it_provider',
  lasttrigger: 'last_trigger', lasttriggerat: 'last_trigger_at', lasttriggerdate: 'last_trigger_at',
  tags: 'tags', notes: 'notes',
  salesstage: 'sales_stage', stage: 'sales_stage',
};
const headerKey = (h: string) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const pickEnum = (v: string, options: string[]) => {
  const k = headerKey(v);
  return options.find((o) => headerKey(o) === k) || null;
};
// Companies House "company type" wording → our legal form.
function legalForm(v: string): string | null {
  const k = headerKey(v);
  if (!k) return null;
  const direct = pickEnum(v, LEGAL_FORMS);
  if (direct) return direct;
  if (/^(privatelimited|limited|ltdcompany|private)/.test(k) || k === 'privatelimitedcompany') return 'Ltd';
  if (k.includes('limitedliabilitypartnership')) return 'LLP';
  if (k.includes('publiclimited')) return 'PLC';
  if (k.includes('soletrader') || k === 'soleproprietor') return 'Sole trader';
  if (k.includes('partnership')) return 'Partnership';
  if (k.includes('charit') || k === 'cio') return 'Charity';
  if (/^(othercorporate|publicbody|council|localauthority|registeredsociety|cooperative|communityinterest|cic$)/.test(k)) return k === 'cic' || k.startsWith('communityinterest') ? 'Ltd' : 'Other corporate body';
  return null;
}

export type ImportRow = { line: number; data: any; warnings: string[] };

/** Turn CSV text into prospect records. Rows without a company name are reported as errors. */
export function csvToProspects(text: string): { rows: ImportRow[]; errors: { line: number; reason: string }[]; unknownHeaders: string[] } {
  const table = parseCsv(text);
  if (!table.length) return { rows: [], errors: [{ line: 1, reason: 'The file is empty' }], unknownHeaders: [] };
  const headers = table[0].map((h) => HEADER_MAP[headerKey(h)] || null);
  const unknownHeaders = table[0].filter((_h, i) => !headers[i]).map((h) => h.trim()).filter(Boolean);
  const rows: ImportRow[] = [];
  const errors: { line: number; reason: string }[] = [];
  for (let r = 1; r < table.length; r++) {
    const raw: Record<string, string> = {};
    headers.forEach((f, i) => { if (f) raw[f] = String(table[r][i] ?? '').trim(); });
    const line = r + 1;
    const warnings: string[] = [];
    if (!raw.company_name) { errors.push({ line, reason: 'No company name' }); continue; }
    const d: any = { company_name: raw.company_name };
    for (const f of ['address_line1', 'address_line2', 'city', 'county', 'website', 'phone', 'mobile', 'current_it_provider', 'last_trigger', 'notes']) if (raw[f]) d[f] = raw[f];
    if (raw.postcode) d.postcode = raw.postcode.toUpperCase().replace(/\s+/g, ' ').trim();
    if (raw.email) {
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.email)) d.email = raw.email;
      else warnings.push(`email "${raw.email}" doesn't look right, left blank`);
    }
    if (raw.company_number) d.company_number = normCompanyNumber(raw.company_number);
    const contact = raw.contact_name || [raw.first_name, raw.last_name].filter(Boolean).join(' ');
    if (raw.first_name || raw.last_name) { d.first_name = raw.first_name || ''; d.last_name = raw.last_name || ''; }
    else if (contact) { const p = contact.split(/\s+/); d.first_name = p[0]; d.last_name = p.slice(1).join(' '); }
    if (raw.legal_form) { const lf = legalForm(raw.legal_form); if (lf) d.legal_form = lf; else warnings.push(`legal form "${raw.legal_form}" not recognised, set to Unknown`); }
    if (raw.segment) { const s = pickEnum(raw.segment, SEGMENTS); if (s) d.segment = s; else warnings.push(`segment "${raw.segment}" not recognised`); }
    if (raw.lead_source) { const s = pickEnum(raw.lead_source, LEAD_SOURCES); if (s) d.lead_source = s; else warnings.push(`lead source "${raw.lead_source}" not recognised, set to Outbound`); }
    if (raw.sales_stage) {
      // Only open stages can be imported; Won and Lost need a real outcome (won_at, lost reason).
      const s = pickEnum(raw.sales_stage, OPEN_STAGES);
      if (s) d.sales_stage = s; else warnings.push(`sales stage "${raw.sales_stage}" can't be imported, set to Targeted`);
    }
    if (raw.sic_codes) d.sic_codes = raw.sic_codes.split(/[;|,\s]+/).map((x) => x.trim()).filter(Boolean);
    if (raw.tags) d.tags = raw.tags.split(/[;|]+/).map((x) => x.trim()).filter(Boolean);
    if (raw.staff_count) { const n = parseInt(raw.staff_count.replace(/[^\d]/g, '')); if (!isNaN(n)) d.staff_count = n; }
    if (raw.lead_score) {
      const n = Number(raw.lead_score);
      if (Number.isFinite(n) && n >= 0 && n <= 100) d.lead_score = Math.round(n); else warnings.push(`lead score "${raw.lead_score}" should be 0 to 100`);
    }
    if (raw.last_trigger_at) { const t = Date.parse(raw.last_trigger_at); if (!isNaN(t)) d.last_trigger_at = new Date(t).toISOString().slice(0, 10); }
    rows.push({ line, data: d, warnings });
  }
  return { rows, errors, unknownHeaders };
}

/**
 * Import prospects. Rows whose company number or email already exists (in the PSA or earlier in the
 * file) are skipped and reported. With dryRun nothing is written.
 */
export async function importProspects(db: any, text: string, opts: { dryRun?: boolean; fetcher?: typeof fetch } = {}) {
  const { rows, errors, unknownHeaders } = csvToProspects(text);
  return importProspectRows(db, rows, { ...opts, errors, unknownHeaders });
}

/** The import itself, for rows already turned into prospect fields (CSV import, Lead Finder approvals). */
export async function importProspectRows(db: any, rows: ImportRow[], opts: { dryRun?: boolean; fetcher?: typeof fetch; errors?: { line: number; reason: string }[]; unknownHeaders?: string[] } = {}) {
  const errors = opts.errors || [], unknownHeaders = opts.unknownHeaders || [];
  const existing = await db.Client.list('-created_date', 20000);
  const numbers = new Map<string, any>(), emails = new Map<string, any>();
  for (const c of existing) {
    if (c.company_number) numbers.set(normCompanyNumber(c.company_number), c);
    if (c.email) emails.set(normEmail(c.email), c);
  }
  const skipped: { line: number; company: string; reason: string }[] = [];
  const keep: ImportRow[] = [];
  for (const r of rows) {
    const d = r.data;
    const byNum = d.company_number && numbers.get(d.company_number);
    const byEmail = d.email && emails.get(normEmail(d.email));
    if (byNum || byEmail) {
      const hit = byNum || byEmail;
      skipped.push({ line: r.line, company: d.company_name, reason: `${byNum ? `company number ${d.company_number}` : `email ${d.email}`} already ${hit.__row ? `on line ${hit.__row}` : `used by ${hit.company_name || 'a client'}`}` });
      continue;
    }
    if (d.company_number) numbers.set(d.company_number, { __row: r.line });
    if (d.email) emails.set(normEmail(d.email), { __row: r.line });
    keep.push(r);
  }
  // Distances in one go.
  const locs = await postcodeLocations(keep.filter((r) => r.data.distance_miles == null).map((r) => r.data.postcode).filter(Boolean), opts.fetcher);
  for (const r of keep) {
    if (r.data.distance_miles != null && r.data.distance_for_postcode === r.data.postcode) continue; // already worked out
    const loc = r.data.postcode && locs.get(normPostcode(r.data.postcode));
    if (loc) { r.data.distance_miles = milesBetween(BASE, loc); r.data.distance_for_postcode = r.data.postcode; }
    else if (r.data.postcode) r.warnings.push(`postcode ${r.data.postcode} not found, no distance`);
  }
  const created: any[] = [];
  if (!opts.dryRun && keep.length) {
    let ref = await nextClientRef(db);
    const now = new Date().toISOString();
    for (const r of keep) {
      const c = await db.Client.create({
        ...prospectDefaults(r.data), ...r.data,
        lead_source: r.data.lead_source || 'Outbound',
        stage_changed_at: now,
        client_ref: String(ref++),
      });
      created.push({ id: c.id, company_name: c.company_name, line: r.line });
    }
  }
  return {
    to_create: keep.length,
    created: created.length,
    created_list: created,
    skipped, errors, unknown_headers: unknownHeaders,
    warnings: keep.filter((r) => r.warnings.length).map((r) => ({ line: r.line, company: r.data.company_name, warnings: r.warnings })),
    preview: opts.dryRun ? keep.slice(0, 20).map((r) => ({ line: r.line, ...r.data })) : undefined,
  };
}

// ── Guards for billing and renewals ─────────────────────────────────────────
/** Which of these client ids are prospects (billing, reminders and renewals skip them). */
export async function prospectIdSet(db: any, clientIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(clientIds.filter(Boolean))];
  if (!ids.length) return new Set();
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await db.Client.filter({ id: { $in: ids.slice(i, i + 500) }, status: 'Prospect' }, '-created_date', 500);
    for (const c of rows) out.add(c.id);
  }
  return out;
}
