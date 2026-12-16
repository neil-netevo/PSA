// Local Lead Finder: limited companies within 20 miles of Hixon from the free Companies House data,
// scored for how likely each is to become a client, approved by Neil into Prospects each week.
//
//  - Base list: the monthly "Basic Company Data" bulk file (no API calls), filtered by postcode area,
//    status, company type, SIC code and straight-line distance (postcodes.io, cached).
//  - Detail and weekly changes: the Companies House API (filing history → new director / owner,
//    moved premises, latest accounts → employees and growth). Needs COMPANIES_HOUSE_API_KEY.
//
// Everything takes `db` (an entities object) so it can be tested in memory.
import {
  BASE, milesBetween, normPostcode, normName, normCompanyNumber, postcodeLocations, scoreBand, isProspect,
  importProspectRows, type ImportRow,
} from './prospects.ts';
import { emailConsent } from './campaign.ts';
import { ukDay } from './sendTimes.ts';
import { winRates } from './pipeline.ts';

const DAY = 86400_000;
const str = (v: any) => String(v ?? '').trim();

// ── Settings (Settings → Lead Finder) ───────────────────────────────────────
export type Weights = {
  staff_5_25: number; staff_26_49: number; staff_3_4: number; segment_top: number; segment_other: number;
  within_12: number; within_20: number; corporate: number; growth: number; trigger: number; cyber_essentials: number; warm_link: number;
};
export const DEFAULT_WEIGHTS: Weights = {
  staff_5_25: 20, staff_26_49: 12, staff_3_4: 5, segment_top: 15, segment_other: 8,
  within_12: 10, within_20: 5, corporate: 5, growth: 10, trigger: 20, cyber_essentials: 10, warm_link: 15,
};
export const FACTOR_LABELS: Record<keyof Weights, string> = {
  staff_5_25: 'Staff 5 to 25', staff_26_49: 'Staff 26 to 49', staff_3_4: 'Staff 3 or 4', segment_top: 'Top segment (professional services, trades)',
  segment_other: 'Target segment', within_12: 'Within 12 miles', within_20: '12 to 20 miles', corporate: 'Ltd, LLP or PLC', growth: 'Accounts show growth',
  trigger: 'Trigger in the last 90 days', cyber_essentials: 'Likely to need Cyber Essentials', warm_link: 'Warm link',
};
export const SEGMENT_ORDER = ['Professional services', 'Trades and construction', 'Manufacturing', 'Healthcare', 'Office services'];

export type LeadSettings = {
  radius_miles: number;
  areas: string[];                         // postcode areas ("ST") or districts ("DE13")
  segment_sics: Record<string, string[]>;  // segment → codes or ranges ("10000-33200")
  exclude_sics: string[];
  ce_sics: string[];                       // SIC codes suggesting public-sector supply (Cyber Essentials)
  segment_tags: Record<string, string>;    // segment → sequence enrolment tag
  weights: Weights;
  weekly_cap: number;
};
export const DEFAULT_SETTINGS: LeadSettings = {
  radius_miles: 20,
  areas: ['ST', 'WS', 'DE6', 'DE13', 'DE14', 'DE65', 'TF10', 'CW3'],
  segment_sics: {
    'Professional services': ['69101', '69102', '69109', '69201', '69202', '69203', '66190', '66220', '68310', '68320', '70229', '71111', '71112'],
    'Trades and construction': ['41201', '41202', '42990', '43210', '43220', '43290', '43320', '43390', '43910', '43999', '71129'],
    Manufacturing: ['10000-33200'],
    Healthcare: ['86210', '86220', '86230', '86900', '75000', '87100', '87300', '88100'],
    'Office services': ['73110', '73120', '78100', '78200', '78300', '82110', '82990', '74100', '74909'],
  },
  exclude_sics: ['62011', '62012', '62020', '62030', '62090', '63110', '61100-61900', '99999', '64209'],
  ce_sics: ['71121', '71122', '71200', '72190', '80100', '81100', '81210', '38110', '38210', '49410', '52290'],
  segment_tags: {
    'Professional services': 'seq-prof-services', 'Trades and construction': 'seq-trades', Manufacturing: 'seq-manufacturing',
    Healthcare: 'seq-general', 'Office services': 'seq-general',
  },
  weights: DEFAULT_WEIGHTS,
  weekly_cap: 75,
};
export const SETTINGS_KEY = 'lead_finder_settings';
const codeList = (v: any) => (Array.isArray(v) ? v : String(v || '').split(/[\s,;]+/)).map((x: any) => str(x)).filter((x: string) => /^\d{4,5}(-\d{4,5})?$/.test(x));

export function normaliseSettings(v: any): LeadSettings {
  const d = DEFAULT_SETTINGS;
  const num = (x: any, def: number, max = 1000) => { const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= max ? n : def; };
  const weights: any = {};
  for (const k of Object.keys(d.weights) as (keyof Weights)[]) weights[k] = num(v?.weights?.[k], d.weights[k], 100);
  const segment_sics: Record<string, string[]> = {};
  for (const s of SEGMENT_ORDER) segment_sics[s] = v?.segment_sics?.[s] != null ? codeList(v.segment_sics[s]) : d.segment_sics[s];
  const segment_tags: Record<string, string> = {};
  for (const s of SEGMENT_ORDER) segment_tags[s] = str(v?.segment_tags?.[s] ?? d.segment_tags[s]).toLowerCase().replace(/\s+/g, '-');
  const areas = (Array.isArray(v?.areas) ? v.areas : String(v?.areas ?? '').split(/[\s,;]+/)).map((a: any) => str(a).toUpperCase()).filter((a: string) => /^[A-Z]{1,2}\d{0,2}[A-Z]?$/.test(a));
  return {
    radius_miles: num(v?.radius_miles, d.radius_miles, 60),
    areas: areas.length ? areas : d.areas,
    segment_sics,
    exclude_sics: v?.exclude_sics != null ? codeList(v.exclude_sics) : d.exclude_sics,
    ce_sics: v?.ce_sics != null ? codeList(v.ce_sics) : d.ce_sics,
    segment_tags,
    weights,
    weekly_cap: Math.round(num(v?.weekly_cap, d.weekly_cap, 500)) || d.weekly_cap,
  };
}
export async function loadSettings(db: any): Promise<LeadSettings> {
  const [r] = await db.AppSetting.filter({ key: SETTINGS_KEY }).catch(() => []);
  try { return normaliseSettings(r?.value ? JSON.parse(r.value) : {}); } catch { return normaliseSettings({}); }
}
export async function saveSettings(db: any, v: any) {
  const s = normaliseSettings(v);
  const [r] = await db.AppSetting.filter({ key: SETTINGS_KEY }).catch(() => []);
  if (r) await db.AppSetting.update(r.id, { value: JSON.stringify(s) });
  else await db.AppSetting.create({ category: 'sales', key: SETTINGS_KEY, value: JSON.stringify(s) });
  return s;
}

// ── SIC codes ───────────────────────────────────────────────────────────────
/** "69201 - Accounting and auditing activities" → "69201". */
export const sicCode = (t: any) => (str(t).match(/^(\d{4,5})\b/)?.[1] || '').padStart(5, '0');
function inList(code: string, list: string[]) {
  const n = Number(code);
  return list.some((x) => { const [a, b] = x.split('-'); return b ? n >= Number(a) && n <= Number(b) : x.padStart(5, '0') === code; });
}
/** The segment for a company's SIC codes (first code that maps wins), or why it is left out. */
export function classifySics(codes: string[], s: LeadSettings): { segment: string | null; excluded: string | null } {
  const c = codes.map(sicCode).filter((x) => x !== '00000');
  if (!c.length) return { segment: null, excluded: 'no SIC code' };
  const bad = c.find((x) => inList(x, s.exclude_sics));
  if (bad) return { segment: null, excluded: bad === '99999' ? 'dormant' : bad === '64209' ? 'holding company' : `IT or telecoms (${bad})` };
  for (const code of c) for (const seg of SEGMENT_ORDER) if (inList(code, s.segment_sics[seg] || [])) return { segment: seg, excluded: null };
  return { segment: null, excluded: 'not a target SIC code' };
}
export const segmentRank = (seg: string | null) => (seg ? SEGMENT_ORDER.indexOf(seg) + 1 : 0);

// ── Company types and size ──────────────────────────────────────────────────
/** Bulk-file company category → legal form; null = not a corporate subscriber we target. */
export function bulkLegalForm(category: string): string | null {
  const k = str(category).toLowerCase();
  if (k === 'private limited company' || k.startsWith('pri/lbg') || k.startsWith('pri/ltd by guar') || k === 'community interest company') return 'Ltd';
  if (k === 'public limited company' || k === 'plc') return 'PLC';
  if (k === 'limited liability partnership') return 'LLP';
  if (k.includes('charitable incorporated organisation')) return 'Charity';
  return null;
}
const SMALL_ACCOUNTS = ['MICRO ENTITY', 'SMALL', 'TOTAL EXEMPTION FULL', 'TOTAL EXEMPTION SMALL', 'UNAUDITED ABRIDGED'];
const LARGE_ACCOUNTS = ['FULL', 'MEDIUM', 'GROUP', 'AUDITED ABRIDGED'];
/** What the accounts category says about size. */
export function sizeFromAccounts(cat: string): 'small' | 'large' | 'dormant' | null {
  const k = str(cat).toUpperCase();
  if (k === 'DORMANT') return 'dormant';
  if (SMALL_ACCOUNTS.includes(k)) return 'small';
  if (LARGE_ACCOUNTS.includes(k)) return 'large';
  return null;
}

// ── Scoring ─────────────────────────────────────────────────────────────────
export type Breakdown = { factor: keyof Weights; label: string; points: number; note?: string }[];
/**
 * Score 0-100 (capped) with its breakdown. Unknown staff count: small accounts are scored as 5 to 25
 * ("estimated"); larger accounts get no staff points.
 */
export function scoreLead(r: any, s: LeadSettings, now = new Date()) {
  const w = s.weights;
  const parts: Breakdown = [];
  const add = (factor: keyof Weights, note?: string) => { if (w[factor] > 0) parts.push({ factor, label: FACTOR_LABELS[factor], points: w[factor], ...(note ? { note } : {}) }); };
  const staff = Number(r.staff_count);
  if (r.staff_count != null && r.staff_count !== '' && Number.isFinite(staff)) {
    if (staff >= 5 && staff <= 25) add('staff_5_25');
    else if (staff >= 26 && staff <= 49) add('staff_26_49');
    else if (staff >= 3 && staff <= 4) add('staff_3_4');
  } else if (sizeFromAccounts(r.accounts_category) === 'small') add('staff_5_25', 'estimated from accounts type');
  const rank = segmentRank(r.segment);
  if (rank === 1 || rank === 2) add('segment_top'); else if (rank >= 3) add('segment_other');
  const d = Number(r.distance_miles);
  if (r.distance_miles != null && Number.isFinite(d)) { if (d <= 12) add('within_12'); else if (d <= 20) add('within_20'); }
  if (['Ltd', 'LLP', 'PLC'].includes(r.legal_form)) add('corporate');
  if (r.growth) add('growth');
  if (r.last_trigger_at && now.getTime() - Date.parse(r.last_trigger_at) <= 90 * DAY) add('trigger', r.last_trigger);
  if (['Manufacturing', 'Trades and construction'].includes(r.segment) || (r.sic_codes || []).some((c: string) => inList(sicCode(c), s.ce_sics))) add('cyber_essentials');
  if (r.warm_link) add('warm_link', r.warm_link === true ? undefined : String(r.warm_link));
  const score = Math.min(100, parts.reduce((a, p) => a + p.points, 0));
  return { score, band: scoreBand(score), breakdown: parts, staff_estimated: !(r.staff_count > 0) && parts.some((p) => p.note === 'estimated from accounts type') };
}

// ── Bulk file ───────────────────────────────────────────────────────────────
const dmy = (v: any) => { const m = str(v).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
export const outcodeOf = (pc: string) => { const p = normPostcode(pc); return p.length > 4 ? p.slice(0, -3) : p; };
export function inAreas(pc: string, areas: string[]) {
  const out = outcodeOf(pc);
  const area = out.match(/^[A-Z]+/)?.[0] || '';
  return areas.some((a) => (/\d/.test(a) ? out === a : area === a));
}

/** One bulk-file record → a candidate (before distance), or the reason it is left out. */
export function candidateFromBulk(rec: Record<string, string>, s: LeadSettings, now = new Date()): { row?: any; skip?: string } {
  const g = (k: string) => str(rec[k] ?? rec[` ${k}`]);
  const postcode = g('RegAddress.PostCode').toUpperCase();
  if (!inAreas(postcode, s.areas)) return { skip: 'outside postcode areas' };
  if (g('CompanyStatus') !== 'Active') return { skip: 'not active' };
  const legal_form = bulkLegalForm(g('CompanyCategory'));
  if (!legal_form) return { skip: 'company type' };
  const sics = [1, 2, 3, 4].map((i) => g(`SICCode.SicText_${i}`)).filter(Boolean);
  const { segment, excluded } = classifySics(sics, s);
  if (!segment) return { skip: excluded || 'not a target' };
  if (sizeFromAccounts(g('Accounts.AccountCategory')) === 'dormant') return { skip: 'dormant' };
  const incorporated_on = dmy(g('IncorporationDate'));
  return {
    row: {
      company_number: normCompanyNumber(g('CompanyNumber')), company_name: g('CompanyName'), company_type: g('CompanyCategory'), legal_form,
      sic_codes: sics.map(sicCode), sic_text: sics, segment,
      address_line1: g('RegAddress.AddressLine1'), address_line2: g('RegAddress.AddressLine2'), town: g('RegAddress.PostTown'), county: g('RegAddress.County'),
      postcode: postcode.replace(/\s+/g, ' '), incorporated_on, accounts_category: g('Accounts.AccountCategory'), last_accounts_date: dmy(g('Accounts.LastMadeUpDate')),
      young: !!incorporated_on && now.getTime() - Date.parse(incorporated_on) < 365 * DAY,
    },
  };
}

/** CSV records from a stream of text chunks (quoted fields may hold commas, quotes and newlines). */
export async function* csvRecords(chunks: AsyncIterable<string> | Iterable<string>): AsyncGenerator<Record<string, string>> {
  let header: string[] | null = null;
  let field = '', row: string[] = [], q = false, quoteAtEnd = false;
  const make = (r: string[]) => Object.fromEntries(header!.map((h, i) => [h, r[i] ?? '']));
  for await (const chunk of chunks as any) {
    const out: string[][] = [];
    let i = 0;
    if (quoteAtEnd) { // a quote ended the last chunk while inside quotes: "" (literal) or the closing quote
      quoteAtEnd = false;
      if (chunk[0] === '"') { field += '"'; i = 1; } else q = false;
    }
    for (; i < chunk.length; i++) {
      const ch = chunk[i];
      if (q) {
        if (ch !== '"') field += ch;
        else if (i + 1 === chunk.length) quoteAtEnd = true;
        else if (chunk[i + 1] === '"') { field += '"'; i++; }
        else q = false;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field.replace(/\r$/, '')); field = ''; out.push(row); row = []; }
      else field += ch;
    }
    for (const r of out) {
      if (!header) { header = r.map((h) => h.trim()); continue; }
      if (r.length === 1 && !r[0]) continue;
      yield make(r);
    }
  }
  if (field || row.length) { row.push(field.replace(/\r$/, '')); if (header) yield make(row); }
}

/** Latest bulk file date and its part URLs, from the Companies House download page. */
export async function latestBulk(fetcher: typeof fetch = fetch) {
  const html = await (await fetcher('https://download.companieshouse.gov.uk/en_output.html')).text();
  const parts = [...new Set([...html.matchAll(/BasicCompanyData-(\d{4}-\d{2}-\d{2})-part(\d+)_(\d+)\.zip/g)].map((m) => m[0]))].sort();
  const date = parts[0]?.match(/\d{4}-\d{2}-\d{2}/)?.[0] || null;
  return { date, urls: parts.filter((p) => p.includes(date || '#')).map((p) => `https://download.companieshouse.gov.uk/${p}`) };
}

/** Text chunks of the CSV inside a zip, streamed (nothing written to disk). */
export async function* zipText(url: string, fetcher: typeof fetch = fetch): AsyncGenerator<string> {
  const { Unzip, UnzipInflate } = await import('npm:fflate@0.8.2');
  const r = await fetcher(url);
  if (!r.ok || !r.body) throw new Error(`Download failed (${r.status}) ${url}`);
  const dec = new TextDecoder();
  const queue: string[] = []; let err: any = null;
  const uz = new Unzip((file: any) => {
    file.ondata = (e: any, chunk: Uint8Array, final: boolean) => { if (e) { err = e; return; } const t = dec.decode(chunk, { stream: !final }); if (t) queue.push(t); };
    file.start();
  });
  uz.register(UnzipInflate);
  for await (const chunk of r.body) {
    uz.push(chunk);
    if (err) throw err;
    while (queue.length) yield queue.shift()!;
  }
  uz.push(new Uint8Array(0), true);
  if (err) throw err;
  while (queue.length) yield queue.shift()!;
}

// ── Postcode cache ──────────────────────────────────────────────────────────
type LatLng = { lat: number; lng: number };
/** Locations for postcodes, from the PostcodeLocation cache or postcodes.io (cached after). Not found → null. */
export async function locate(db: any, postcodes: string[], fetcher?: typeof fetch): Promise<Map<string, LatLng | null>> {
  const want = [...new Set(postcodes.map(normPostcode).filter((p) => p.length >= 5))];
  const out = new Map<string, LatLng | null>();
  for (let i = 0; i < want.length; i += 1000) {
    const rows = await db.PostcodeLocation.filter({ postcode: { $in: want.slice(i, i + 1000) } }, undefined, 1000).catch(() => []);
    for (const r of rows) out.set(r.postcode, r.lat != null ? { lat: r.lat, lng: r.lng } : null);
  }
  const missing = want.filter((p) => !out.has(p));
  if (missing.length) {
    const found = await postcodeLocations(missing, fetcher);
    const now = new Date().toISOString();
    for (const p of missing) {
      const loc = found.get(p) || null;
      out.set(p, loc);
      await db.PostcodeLocation.create({ postcode: p, lat: loc?.lat ?? null, lng: loc?.lng ?? null, looked_up_at: now }).catch(() => {});
    }
  }
  return out;
}

// ── Matching with clients ───────────────────────────────────────────────────
export type ClientIndex = { byNumber: Map<string, any>; byNamePostcode: Map<string, any> };
export function clientIndex(clients: any[]): ClientIndex {
  const byNumber = new Map<string, any>(), byNamePostcode = new Map<string, any>();
  for (const c of clients) {
    if (c.archived) continue;
    if (c.company_number) byNumber.set(normCompanyNumber(c.company_number), c);
    if (c.company_name && c.postcode) byNamePostcode.set(`${normName(c.company_name)}|${normPostcode(c.postcode)}`, c);
  }
  return { byNumber, byNamePostcode };
}
/** The client this company already is: company number first, then name and postcode. */
export function matchClient(row: any, idx: ClientIndex): any | null {
  return idx.byNumber.get(normCompanyNumber(row.company_number)) || idx.byNamePostcode.get(`${normName(row.company_name)}|${normPostcode(row.postcode)}`) || null;
}
const matchStatus = (c: any) => (isProspect(c) ? 'Already a prospect' : 'Already a client');

async function listAll(e: any, q: any) {
  const out: any[] = []; let skip = 0;
  while (true) { const b = await e.filter(q, 'created_date', 5000, skip); out.push(...b); if (b.length < 5000) break; skip += 5000; }
  return out;
}

// ── Import / refresh from the bulk file ─────────────────────────────────────
/**
 * Build or refresh the Lead Finder table from bulk-file records. Adds new companies, updates existing
 * rows (by company number, never duplicating), marks companies that are already clients, and marks
 * rows no longer in the file (dissolved, moved away, now dormant) as Gone.
 */
export async function importBulk(db: any, records: AsyncIterable<Record<string, string>> | Iterable<Record<string, string>>, o: { now?: Date; fetcher?: typeof fetch; fileDate?: string; deadline?: number } = {}) {
  const now = o.now || new Date();
  const s = await loadSettings(db);
  const stats = { read: 0, candidates: 0, out_of_radius: 0, no_location: 0, added: 0, updated: 0, gone: 0, already_client: 0 };
  const skips: Record<string, number> = {};
  const cands: any[] = [];
  for await (const rec of records as any) {
    stats.read++;
    const r = candidateFromBulk(rec, s, now);
    if (r.row) cands.push(r.row); else if (r.skip !== 'outside postcode areas') skips[r.skip!] = (skips[r.skip!] || 0) + 1;
  }
  stats.candidates = cands.length;
  const locs = await locate(db, cands.map((c) => c.postcode), o.fetcher);
  const existing = await listAll(db.LeadFinderCompany, {});
  const byNum = new Map(existing.map((r: any) => [r.company_number, r]));
  const idx = clientIndex(await listAll(db.Client, { archived: { $ne: true } }));
  const seen = new Set<string>();
  const stamp = o.fileDate || ukDay(now);
  for (const c of cands) {
    if (o.deadline && Date.now() > o.deadline) throw new Error('Ran out of time; run the import again to carry on');
    const loc = locs.get(normPostcode(c.postcode));
    if (!loc) { stats.no_location++; continue; }
    c.lat = loc.lat; c.lng = loc.lng; c.distance_miles = milesBetween(BASE, loc);
    if (c.distance_miles > s.radius_miles) { stats.out_of_radius++; continue; }
    if (seen.has(c.company_number)) continue;
    seen.add(c.company_number);
    const have: any = byNum.get(c.company_number);
    const client = matchClient(c, idx);
    const merged = { ...(have || {}), ...c, bulk_seen: stamp };
    // Keep what the API told us (staff from accounts) over the bulk file's blanks.
    for (const k of ['staff_count', 'growth', 'last_trigger', 'last_trigger_at', 'triggers']) if (have && have[k] != null) merged[k] = have[k];
    const sc = scoreLead(merged, s, now);
    const patch: any = { ...c, bulk_seen: stamp, score: sc.score, band: sc.band, score_breakdown: sc.breakdown, staff_estimated: sc.staff_estimated };
    if (client && (!have || ['New', 'Gone', 'Rejected', 'Already a client', 'Already a prospect'].includes(have.status))) {
      patch.status = matchStatus(client); patch.client_id = client.id; stats.already_client++;
    } else if (!have || have.status === 'Gone') patch.status = 'New';
    if (have) { await db.LeadFinderCompany.update(have.id, patch); stats.updated++; }
    else { await db.LeadFinderCompany.create({ ...patch, first_seen: stamp }); stats.added++; }
  }
  for (const r of existing) {
    if (!seen.has(r.company_number) && ['New', 'Rejected'].includes(r.status)) { await db.LeadFinderCompany.update(r.id, { status: 'Gone' }); stats.gone++; }
  }
  return { ...stats, skipped: skips };
}

// ── Companies House API (rate-limited) ──────────────────────────────────────
/** 600 requests per 5 minutes → one every 520 ms, with back-off on 429 and 5xx. */
export class CompaniesHouse {
  private last = 0;
  constructor(private key: string, private fetcher: typeof fetch = fetch, private sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), private gapMs = 520) {}
  private auth() { return 'Basic ' + btoa(this.key + ':'); }
  async raw(url: string, accept = 'application/json', tries = 4): Promise<Response> {
    for (let i = 0; ; i++) {
      const wait = this.last + this.gapMs - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.last = Date.now();
      const r = await this.fetcher(url, { headers: { Authorization: this.auth(), Accept: accept }, redirect: 'manual' });
      if ((r.status === 429 || r.status >= 500) && i < tries) {
        const ra = Number(r.headers.get('retry-after'));
        await this.sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 30_000 * 2 ** i);
        continue;
      }
      return r;
    }
  }
  async get(path: string) {
    const r = await this.raw(`https://api.company-information.service.gov.uk${path}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Companies House ${r.status} for ${path}`);
    return r.json();
  }
  /** iXBRL accounts document as text (null when only a PDF is available). */
  async accountsDocument(metadataUrl: string): Promise<string | null> {
    // Filing history links point at the website's document host, which doesn't take API keys.
    metadataUrl = documentApiUrl(metadataUrl);
    const meta = await (await this.raw(metadataUrl)).json().catch(() => null);
    if (!meta?.resources?.['application/xhtml+xml']) return null;
    const r = await this.raw(`${metadataUrl.replace(/\/$/, '')}/content`, 'application/xhtml+xml');
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      const doc = await this.fetcher(r.headers.get('location')!); // pre-signed link: no key sent
      return doc.ok ? doc.text() : null;
    }
    return r.ok ? r.text() : null;
  }
}

/** frontend-doc-api…/document/X (from filing history) → document-api…/document/X (the keyed API). */
export const documentApiUrl = (u: string) => str(u).replace(/^(https?:\/\/)?frontend-doc-api\.company-information\.service\.gov\.uk/i, 'https://document-api.company-information.service.gov.uk');

// ── Accounts (iXBRL) ────────────────────────────────────────────────────────
/** Average employees and net assets for the latest and previous period, from iXBRL accounts. */
export function parseAccounts(html: string) {
  const periods = new Map<string, string>();
  for (const m of html.matchAll(/<xbrli:context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/xbrli:context>/g)) {
    if (/<xbrli:segment|<xbrldi:/.test(m[2])) continue; // dimensional contexts (e.g. per director) are not the company total
    const end = m[2].match(/<xbrli:(?:endDate|instant)>\s*([\d-]+)\s*</)?.[1];
    if (end) periods.set(m[1], end);
  }
  const facts = (name: RegExp) => {
    const out = new Map<string, number>();
    for (const m of html.matchAll(/<ix:nonFraction\b([^>]*)>([\s\S]*?)<\/ix:nonFraction>/g)) {
      const attrs = m[1];
      const nm = attrs.match(/\bname="([^"]+)"/)?.[1] || '';
      if (!name.test(nm)) continue;
      const ctx = attrs.match(/\bcontextRef="([^"]+)"/)?.[1] || '';
      const end = periods.get(ctx);
      if (!end) continue;
      const text = m[2].replace(/<[^>]+>/g, '').replace(/[,\s]/g, '');
      let v = /^-?$/.test(text) ? 0 : Number(text);
      if (!Number.isFinite(v)) continue;
      const scale = Number(attrs.match(/\bscale="(-?\d+)"/)?.[1] || 0);
      v = v * 10 ** scale;
      if (/\bsign="-"/.test(attrs)) v = -v;
      if (!out.has(end)) out.set(end, v);
    }
    const ends = [...out.keys()].sort().reverse();
    return { current: ends[0] ? out.get(ends[0])! : null, previous: ends[1] ? out.get(ends[1])! : null };
  };
  const emp = facts(/:AverageNumberEmployeesDuringPeriod$/);
  const na = facts(/:(NetAssetsLiabilities|NetAssetsLiabilitiesIncludingPensionAssetLiability)$/);
  const growth = (emp.current != null && emp.previous != null && emp.current > emp.previous) || (na.current != null && na.previous != null && na.current > na.previous);
  return { employees: emp.current, employees_prev: emp.previous, net_assets: na.current, net_assets_prev: na.previous, growth };
}

// ── Triggers (filing history) ───────────────────────────────────────────────
const TRIGGER_TYPES: [RegExp, string][] = [[/^AP0[1-4]$/, 'New director'], [/^PSC0[1-3]$/, 'New owner'], [/^PSC0[4-7]$/, 'Change of owner'], [/^AD01$/, 'Moved premises']];
/** Triggers in the last 90 days from filing history items, newest first. */
export function triggersFromFilings(items: any[], now = new Date()) {
  const since = new Date(now.getTime() - 90 * DAY).toISOString().slice(0, 10);
  const out: { type: string; date: string; detail: string }[] = [];
  for (const it of items || []) {
    const t = TRIGGER_TYPES.find(([re]) => re.test(str(it.type)));
    const date = str(it.action_date || it.date).slice(0, 10);
    if (t && date >= since) out.push({ type: t[1], date, detail: str(it.description).replace(/-/g, ' ') });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Weekly check of one company: triggers from its filing history, and (Warm or Hot only) staff and
 * growth from its latest accounts when they haven't been read yet. Writes the latest trigger to the
 * prospect too, once approved.
 */
export async function checkCompany(db: any, ch: CompaniesHouse, row: any, s: LeadSettings, now = new Date()) {
  const fh = await ch.get(`/company/${encodeURIComponent(row.company_number)}/filing-history?items_per_page=50`);
  const items = fh?.items || [];
  const triggers = triggersFromFilings(items, now);
  const patch: any = { triggers_checked_at: now.toISOString(), triggers };
  if (triggers[0]) { patch.last_trigger = triggers[0].type; patch.last_trigger_at = triggers[0].date; }
  const accounts = items.find((i: any) => i.category === 'accounts' && i.links?.document_metadata);
  const madeUp = str(accounts?.description_values?.made_up_date || accounts?.date);
  if (accounts && (row.score ?? 0) >= 45 && row.accounts_checked_for !== madeUp) {
    patch.accounts_checked_for = madeUp;
    const doc = await ch.accountsDocument(accounts.links.document_metadata).catch(() => null);
    if (doc) {
      const a = parseAccounts(doc);
      if (a.employees != null) { patch.staff_count = Math.round(a.employees); patch.staff_from = `accounts to ${madeUp}`; }
      patch.employees_prev = a.employees_prev; patch.net_assets = a.net_assets; patch.net_assets_prev = a.net_assets_prev; patch.growth = a.growth;
    }
  }
  const merged = { ...row, ...patch };
  const sc = scoreLead(merged, s, now);
  Object.assign(patch, { score: sc.score, band: sc.band, score_breakdown: sc.breakdown, staff_estimated: sc.staff_estimated });
  await db.LeadFinderCompany.update(row.id, patch);
  if (row.client_id && triggers[0]) {
    const [c] = await db.Client.filter({ id: row.client_id }).catch(() => []);
    if (c && isProspect(c) && str(c.last_trigger_at) < triggers[0].date) await db.Client.update(c.id, { last_trigger: triggers[0].type, last_trigger_at: triggers[0].date });
    if (c && isProspect(c) && patch.staff_count && !(Number(c.staff_count) > 0)) await db.Client.update(c.id, { staff_count: patch.staff_count });
  }
  return { ...row, ...patch };
}

/** Companies due a weekly check (not checked for 7 days), best scores first. */
export async function dueForCheck(db: any, now = new Date()) {
  const cutoff = new Date(now.getTime() - 7 * DAY).toISOString();
  const rows = (await listAll(db.LeadFinderCompany, { status: { $in: ['New', 'Approved'] } }))
    .filter((r: any) => !r.triggers_checked_at || r.triggers_checked_at < cutoff);
  return rows.sort((a: any, b: any) => (b.score || 0) - (a.score || 0));
}

/** Rejections older than 12 months come back as New; everything is rescored (trigger windows age). */
export async function reopenAndRescore(db: any, now = new Date()) {
  const s = await loadSettings(db);
  const today = ukDay(now);
  let reopened = 0, rescored = 0;
  for (const r of await listAll(db.LeadFinderCompany, { status: { $in: ['New', 'Rejected'] } })) {
    const patch: any = {};
    if (r.status === 'Rejected' && r.rejected_until && r.rejected_until <= today) { patch.status = 'New'; patch.rejected_until = null; reopened++; }
    const sc = scoreLead(r, s, now);
    if (sc.score !== r.score) { Object.assign(patch, { score: sc.score, band: sc.band, score_breakdown: sc.breakdown, staff_estimated: sc.staff_estimated }); rescored++; }
    if (Object.keys(patch).length) await db.LeadFinderCompany.update(r.id, patch);
  }
  return { reopened, rescored };
}

// ── Approval ────────────────────────────────────────────────────────────────
export const NEEDS_CONTACT_TAG = 'needs-contact';
const usableEmail = (e: any) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(e));

/**
 * Approve companies into Prospects (through the prospect import, so duplicates are refused):
 * lead source Outbound, stage Targeted. With a usable email the segment's sequence tag starts the
 * sequence; without, they're tagged needs-contact and a CRM task asks for contact details.
 */
export async function approve(db: any, ids: string[], o: { by?: string; now?: Date; fetcher?: typeof fetch; opening_lines?: Record<string, string> } = {}) {
  const now = o.now || new Date();
  const s = await loadSettings(db);
  if (ids.length > s.weekly_cap) throw new Error(`Approve up to ${s.weekly_cap} at a time`);
  const rows: any[] = [];
  for (let i = 0; i < ids.length; i += 500) rows.push(...await db.LeadFinderCompany.filter({ id: { $in: ids.slice(i, i + 500) } }).catch(() => []));
  const idx = clientIndex(await listAll(db.Client, { archived: { $ne: true } }));
  const result = { approved: [] as any[], already: [] as any[], skipped: [] as any[], needs_contact: 0, in_sequence: 0 };
  const toImport: ImportRow[] = [];
  rows.forEach((r) => {
    if (r.status !== 'New') { result.skipped.push({ id: r.id, company: r.company_name, reason: `status is ${r.status}` }); return; }
    const hit = matchClient(r, idx);
    if (hit) { result.already.push({ id: r.id, company: r.company_name, client_id: hit.id }); return; }
    const email = usableEmail(r.email) ? str(r.email) : null;
    const tag = email && emailConsent({ ...r, email, legal_form: r.legal_form, status: 'Prospect', client_category: 'Business' }).ok ? s.segment_tags[r.segment] : null;
    toImport.push({
      line: toImport.length + 1, warnings: [],
      data: {
        __lead: r.id,
        company_name: prettyName(r.company_name), company_number: r.company_number, legal_form: r.legal_form, sic_codes: r.sic_codes || [], segment: r.segment,
        address_line1: r.address_line1 || undefined, address_line2: r.address_line2 || undefined, city: r.town ? titleCase(r.town) : undefined, county: r.county || undefined,
        postcode: r.postcode, distance_miles: r.distance_miles, distance_for_postcode: r.postcode,
        staff_count: r.staff_count ?? undefined, lead_score: r.score, lead_source: 'Outbound', sales_stage: 'Targeted', client_category: 'Business',
        last_trigger: r.last_trigger || undefined, last_trigger_at: r.last_trigger_at || undefined,
        email: email || undefined, phone: r.phone || undefined, website: r.website || undefined,
        tags: tag ? [tag] : [NEEDS_CONTACT_TAG],
        // Spec 7: the opening line shown beside it on the approval screen; approving the batch approves it.
        ...(openingLine(o.opening_lines?.[r.id]) ? { opening_line: openingLine(o.opening_lines?.[r.id]), opening_line_status: 'approved', opening_line_approved_by: o.by || null, opening_line_approved_at: now.toISOString() } : {}),
        notes: `From Lead Finder (Companies House ${r.company_number}), score ${r.score}: ${(r.score_breakdown || []).map((b: any) => `${b.label} ${b.points}`).join(', ')}.`,
      },
    });
    if (tag) result.in_sequence++; else result.needs_contact++;
  });
  // Already a client / prospect: mark the rows so they stop showing.
  for (const a of result.already) {
    const [c] = await db.Client.filter({ id: a.client_id }).catch(() => []);
    await db.LeadFinderCompany.update(a.id, { status: c && isProspect(c) ? 'Already a prospect' : 'Already a client', client_id: a.client_id });
  }
  const leadOf = new Map(toImport.map((r) => [r.line, r.data.__lead]));
  for (const r of toImport) delete r.data.__lead;
  const imp = toImport.length ? await importProspectRows(db, toImport, { fetcher: o.fetcher }) : { created_list: [], skipped: [] } as any;
  for (const c of imp.created_list) {
    const leadId = leadOf.get(c.line);
    await db.LeadFinderCompany.update(leadId, { status: 'Approved', client_id: c.id, approved_at: now.toISOString(), approved_by: o.by || null });
    result.approved.push({ id: leadId, client_id: c.id, company: c.company_name });
  }
  for (const sk of imp.skipped || []) result.skipped.push({ id: leadOf.get(sk.line), company: sk.company, reason: sk.reason });
  const needs = result.approved.length ? toImport.filter((r) => r.data.tags?.includes(NEEDS_CONTACT_TAG) && result.approved.some((a) => a.id === leadOf.get(r.line))).length : 0;
  result.needs_contact = needs;
  result.in_sequence = result.approved.length - needs;
  if (needs) {
    await db.CRMTask.create({
      title: `Add contact details for ${needs} new prospect${needs === 1 ? '' : 's'} from Lead Finder`, task_type: 'Custom', contact_method: 'Email', status: 'Pending', priority: 'Medium',
      due_date: ukDay(now), auto_triggered: true, related_entity_type: 'None', auto_key: `needs_contact:${now.toISOString()}`,
      notes: 'Companies House gives director names but no email or phone. Open Lead Finder → Needs contact details and add the website, phone and email (a generic info@ address is fine for limited companies). Adding an email starts the segment\'s sequence.',
    });
  }
  return result;
}
const openingLine = (v: any) => { const l = str(v); return l && l.split(/\s+/).length <= 25 ? l : ''; };
const titleCase = (t: string) => t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
const SMALL_WORDS = new Set(['of', 'and', 'the', 'to', 'in', 'at', 'by', 'on', 'for', 'a']);
/** Companies House names are in capitals: "CMH DESIGN & CONSULTANCY SERVICES LTD" → "CMH Design & Consultancy Services Ltd". */
export function prettyName(name: string): string {
  const n = str(name);
  if (n !== n.toUpperCase()) return n; // already mixed case
  return n.split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w)) return w;
    const letters = w.replace(/[^A-Z]/g, '');
    const lower = w.toLowerCase();
    if (i > 0 && SMALL_WORDS.has(lower)) return lower;
    if (['ltd', 'plc', 'llp', 'cic'].includes(lower.replace(/[^a-z]/g, ''))) return lower.replace(/[^a-z]/g, '') === 'ltd' ? w.replace(/ltd/i, 'Ltd') : w.toUpperCase();
    if (letters.length >= 2 && (!/[AEIOUY]/.test(letters) || letters.length <= 2)) return w; // initials: CMH, AJ, UK
    return lower.replace(/(^|[-('/&.])([a-z])/g, (_m, p, c) => p + c.toUpperCase());
  }).join('');
}

/** Reject: hidden for 12 months. */
export async function reject(db: any, ids: string[], reason: string | null, o: { by?: string; now?: Date } = {}) {
  const now = o.now || new Date();
  const until = new Date(now.getTime() + 365 * DAY).toISOString().slice(0, 10);
  let n = 0;
  for (const id of ids) {
    const [r] = id ? await db.LeadFinderCompany.filter({ id }) : [];
    if (!r || r.status !== 'New') continue;
    await db.LeadFinderCompany.update(r.id, { status: 'Rejected', rejected_until: until, reject_reason: str(reason) || null, rejected_by: o.by || null });
    n++;
  }
  return { rejected: n, until };
}

/**
 * A prospect from Lead Finder got an email (from the Needs contact details list or the client page):
 * swap the needs-contact tag for the segment's sequence tag so the sequence starts.
 */
export async function contactAdded(db: any, c: any) {
  const tags: string[] = (c?.tags || []).map((t: string) => str(t).toLowerCase());
  if (!c || !tags.includes(NEEDS_CONTACT_TAG) || !usableEmail(c.email) || !isProspect(c)) return null;
  if (!emailConsent(c).ok) return null;
  const s = await loadSettings(db);
  const tag = s.segment_tags[c.segment];
  const next = [...new Set([...tags.filter((t) => t !== NEEDS_CONTACT_TAG), ...(tag ? [tag] : [])])];
  await db.Client.update(c.id, { tags: next });
  return { tag };
}

/** Prospects from Lead Finder still missing an email. */
export async function needsContact(db: any) {
  const rows = await db.Client.filter({ status: 'Prospect', archived: { $ne: true } }, '-created_date', 20000).catch(() => []);
  return rows.filter((c: any) => (c.tags || []).map((t: string) => str(t).toLowerCase()).includes(NEEDS_CONTACT_TAG))
    .map((c: any) => ({ id: c.id, company: c.company_name, town: c.city || '', segment: c.segment || '', postcode: c.postcode || '', company_number: c.company_number || '', email: c.email || '', phone: c.phone || '', website: c.website || '', lead_score: c.lead_score ?? null }));
}

/** Monday: "Approve this week's targets", with the Hot and Warm counts waiting. */
export async function mondayTask(db: any, now = new Date()) {
  const rows = await listAll(db.LeadFinderCompany, { status: 'New' });
  const live = rows.filter(visible);
  const hot = live.filter((r: any) => r.band === 'Hot').length, warm = live.filter((r: any) => r.band === 'Warm').length;
  const day = ukDay(now);
  const [have] = await db.CRMTask.filter({ auto_key: `lead_finder_approve:${day}` }).catch(() => []);
  if (have) return { created: false, hot, warm };
  const s = await loadSettings(db);
  await db.CRMTask.create({
    title: `Approve this week's targets: ${hot} Hot, ${warm} Warm waiting`, task_type: 'Custom', contact_method: 'Email', status: 'Pending', priority: hot ? 'High' : 'Medium',
    due_date: day, auto_triggered: true, related_entity_type: 'None', auto_key: `lead_finder_approve:${day}`,
    notes: `Open Lead Finder, tick up to ${s.weekly_cap} and approve. ${live.length} companies are waiting in total.`,
  });
  return { created: true, hot, warm };
}

// ── Listing and learning ────────────────────────────────────────────────────
/** New rows show unless brand new (incorporated in the last 12 months) with no trigger. */
export const visible = (r: any) => r.status === 'New' && (!r.young || !!r.last_trigger);

export type ListFilters = { status?: string; segment?: string; band?: string; town?: string; max_distance?: number; search?: string; limit?: number; offset?: number };
export async function list(db: any, f: ListFilters = {}) {
  const status = f.status || 'New';
  let rows = await listAll(db.LeadFinderCompany, { status });
  if (status === 'New') rows = rows.filter(visible);
  const all = rows;
  if (f.segment) rows = rows.filter((r: any) => r.segment === f.segment);
  if (f.band) rows = rows.filter((r: any) => (r.band || 'Cold') === f.band);
  if (f.town) rows = rows.filter((r: any) => str(r.town).toLowerCase() === str(f.town).toLowerCase());
  if (f.max_distance) rows = rows.filter((r: any) => Number(r.distance_miles) <= Number(f.max_distance));
  if (f.search) { const q = str(f.search).toLowerCase(); rows = rows.filter((r: any) => str(r.company_name).toLowerCase().includes(q) || r.company_number === q.toUpperCase()); }
  rows.sort((a: any, b: any) => (b.score || 0) - (a.score || 0) || (a.distance_miles || 0) - (b.distance_miles || 0));
  const offset = Math.max(0, Number(f.offset) || 0), limit = Math.min(500, Number(f.limit) || 200);
  const towns = [...new Set(all.map((r: any) => titleCase(str(r.town))).filter(Boolean))].sort();
  return { total: rows.length, rows: rows.slice(offset, offset + limit), towns };
}

/** Counts per status and band, for the page header. */
export async function counts(db: any) {
  const rows = await listAll(db.LeadFinderCompany, {});
  const by: Record<string, number> = {};
  for (const r of rows) by[r.status] = (by[r.status] || 0) + 1;
  const live = rows.filter(visible);
  return { by_status: by, waiting: live.length, hot: live.filter((r: any) => r.band === 'Hot').length, warm: live.filter((r: any) => r.band === 'Warm').length, total: rows.length };
}

/** Once 30+ Lead Finder prospects have closed: win rate by score band and by scoring factor. */
export async function learning(db: any, minClosed = 30) {
  const approved = await listAll(db.LeadFinderCompany, { status: 'Approved' });
  const ids = approved.map((r: any) => r.client_id).filter(Boolean);
  const clients: any[] = [];
  for (let i = 0; i < ids.length; i += 500) clients.push(...await db.Client.filter({ id: { $in: ids.slice(i, i + 500) } }).catch(() => []));
  const stage = new Map(clients.map((c) => [c.id, c.sales_stage]));
  const closed = approved.filter((r: any) => ['Won', 'Lost'].includes(stage.get(r.client_id)));
  if (closed.length < minClosed) return { closed: closed.length, needed: minClosed, ready: false as const };
  const won = (r: any) => stage.get(r.client_id) === 'Won';
  const by_band = winRates(closed.map((r: any) => ({ won: won(r), group: r.band || 'Cold' })));
  const by_factor = (Object.keys(FACTOR_LABELS) as (keyof Weights)[]).map((f) => {
    const has = closed.filter((r: any) => (r.score_breakdown || []).some((b: any) => b.factor === f));
    const not = closed.filter((r: any) => !(r.score_breakdown || []).some((b: any) => b.factor === f));
    const rate = (xs: any[]) => (xs.length >= 5 ? xs.filter(won).length / xs.length : null);
    return { factor: f, label: FACTOR_LABELS[f], with: has.length, with_rate: rate(has), without: not.length, without_rate: rate(not) };
  });
  return { closed: closed.length, needed: minClosed, ready: true as const, by_band, by_factor };
}
