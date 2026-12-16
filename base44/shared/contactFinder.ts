// Contact check: finds a prospect's website, phone, email and social pages from the company's own
// website (and Companies House for status / registered office), compares them with the Client
// record and keeps only the differences for review (Lead Finder → Contact check).
//
//  - Websites: the stored one, else a guess from the company name (allett.co.uk), else an AI web
//    search. A guessed or searched site only counts when its pages name the company and show its
//    company number, postcode or town.
//  - Pages read: the home page and up to 3 contact/about pages on the same site, respecting
//    robots.txt, with a pause between requests. Nothing is fetched from Facebook or LinkedIn
//    (their terms forbid scraping): their links come from the company's own site or a web search.
//  - Emails: generic business addresses (info@, sales@) on the company's own domain come first,
//    and every value keeps the page it came from.
//
// Everything takes `db` (an entities object) and an injectable fetcher so it can be tested in memory.
import { isSafeFetchUrl } from './urlValidation.ts';
import { isProspect, normCompanyNumber, normPostcode } from './prospects.ts';
import { CORPORATE_FORMS } from './campaign.ts';

const DAY = 86400_000;
const str = (v: any) => String(v ?? '').trim();
export const USER_AGENT = 'Mozilla/5.0 (compatible; NetevoPSA-ContactCheck/1.0)';
export const RECHECK_DAYS = 30;

// ── Fields ──────────────────────────────────────────────────────────────────
export const FIELDS = [
  { field: 'website', label: 'Website' },
  { field: 'phone', label: 'Phone' },
  { field: 'email', label: 'Email' },
  { field: 'facebook_url', label: 'Facebook' },
  { field: 'linkedin_url', label: 'LinkedIn' },
] as const;
export type Field = typeof FIELDS[number]['field'];

export const hostOf = (u: any): string => {
  const s = str(u);
  if (!s) return '';
  try { return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
};
/** UK numbers as 0-leading digits: +44 (0)1889 270000 → 01889270000. */
export function phoneDigits(p: any): string {
  let d = str(p).replace(/[^\d+]/g, '');
  if (d.startsWith('+44')) d = '0' + d.slice(3);
  else if (d.startsWith('0044')) d = '0' + d.slice(4);
  else if (d.startsWith('44') && d.length === 12) d = '0' + d.slice(2);
  d = d.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(1); // "+44 (0)1889" → 001889
  return d;
}
export const validUkPhone = (d: string) => /^0[1-37-9]\d{8,9}$/.test(d) && !/^0(\d)\1{8,}$/.test(d);
/** Readable UK format: 01889 270000, 0121 496 0000, 020 7946 0000, 07700 900000. */
export function formatPhone(p: any): string {
  const d = phoneDigits(p);
  if (!validUkPhone(d)) return str(p);
  if (/^02/.test(d)) return `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}`;
  if (/^01\d1/.test(d) || /^011/.test(d)) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (/^0[389]/.test(d)) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return `${d.slice(0, 5)} ${d.slice(5)}`;
}
const socialKey = (u: any) => {
  try { const x = new URL(str(u)); return (x.hostname.replace(/^(www|m|uk|en-gb)\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase(); } catch { return str(u).toLowerCase(); }
};
/** The comparable form of a value, so "www.acme.co.uk/" and "https://acme.co.uk" match. */
export function normValue(field: Field, v: any): string {
  if (!str(v)) return '';
  if (field === 'website') return hostOf(v);
  if (field === 'phone') return phoneDigits(v);
  if (field === 'email') return str(v).toLowerCase();
  return socialKey(v);
}

// ── Reading pages ───────────────────────────────────────────────────────────
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', commat: '@', period: '.' };
export const decodeHtml = (s: string) => s
  .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);?/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

export const GENERIC_LOCAL = ['info', 'enquiries', 'enquiry', 'sales', 'hello', 'office', 'admin', 'contact', 'mail', 'general', 'reception', 'accounts', 'service', 'support', 'team', 'help', 'bookings', 'orders'];
const FREE_MAIL = ['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.co.uk', 'outlook.com', 'live.co.uk', 'yahoo.com', 'yahoo.co.uk', 'btinternet.com', 'btconnect.com', 'aol.com', 'sky.com', 'talktalk.net', 'icloud.com', 'virginmedia.com', 'ntlworld.com', 'tiscali.co.uk'];
const JUNK_EMAIL = /\.(png|jpe?g|gif|svg|webp|css|js)$|@(example|domain|email|yourdomain|sentry|[a-z0-9-]*\.?wixpress|[a-z0-9-]*\.?sentry\.io)\b|^(no-?reply|donotreply|privacy|gdpr|dpo|webmaster|abuse|postmaster)@/i;
const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const PHONE_RE = /(?:\+44\s?\(?0?\)?\s?|\b0)(?:\d[\s\-.]?){8,10}\d\b/g;
const SOCIAL: Record<'facebook_url' | 'linkedin_url', RegExp> = {
  facebook_url: /^https?:\/\/(?:www\.|m\.|en-gb\.)?facebook\.com\/(?!sharer|share|dialog|plugins|tr\b|login|groups\/?$)[^?#"'\s<>]+/i,
  linkedin_url: /^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:company|in|showcase)\/[^?#"'\s<>/]+/i,
};

export type Hit = { value: string; how: 'mailto' | 'tel' | 'schema' | 'text' | 'link'; url: string };
export type PageFacts = { emails: Hit[]; phones: Hit[]; facebook_url: Hit[]; linkedin_url: Hit[]; links: string[]; text: string };

/** Emails, phones, social links and same-site contact/about links on one HTML page. */
export function extractPage(html: string, pageUrl: string): PageFacts {
  const out: PageFacts = { emails: [], phones: [], facebook_url: [], linkedin_url: [], links: [], text: '' };
  const raw = String(html || '').slice(0, 1_500_000);
  // schema.org JSON-LD (telephone, email, sameAs) before scripts are stripped.
  for (const m of raw.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const walk = (o: any) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) return o.forEach(walk);
      if (typeof o.telephone === 'string') out.phones.push({ value: o.telephone, how: 'schema', url: pageUrl });
      if (typeof o.email === 'string') out.emails.push({ value: o.email.replace(/^mailto:/i, ''), how: 'schema', url: pageUrl });
      for (const s of [].concat(o.sameAs || [])) if (typeof s === 'string') addSocial(s, 'schema');
      Object.values(o).forEach(walk);
    };
    try { walk(JSON.parse(m[1])); } catch { /* bad JSON-LD */ }
  }
  function addSocial(href: string, how: Hit['how']) {
    for (const [k, re] of Object.entries(SOCIAL) as [keyof typeof SOCIAL, RegExp][]) {
      const m = href.match(re);
      if (m) out[k].push({ value: m[0].replace(/\/+$/, ''), how, url: pageUrl });
    }
  }
  const body = raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ');
  let base: URL | null = null;
  try { base = new URL(pageUrl); } catch { /* */ }
  for (const m of body.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeHtml(m[1]).trim();
    const label = decodeHtml(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().toLowerCase();
    if (/^mailto:/i.test(href)) { const e = decodeURIComponent(href.slice(7).split('?')[0]).trim(); if (e) out.emails.push({ value: e, how: 'mailto', url: pageUrl }); continue; }
    if (/^tel:/i.test(href)) { out.phones.push({ value: decodeURIComponent(href.slice(4)), how: 'tel', url: pageUrl }); continue; }
    if (/facebook\.com|linkedin\.com/i.test(href)) { addSocial(href, 'link'); continue; }
    if (!base) continue;
    try {
      const u = new URL(href, base);
      if (hostOf(u.href) === hostOf(base.href) && /contact|about|get-in-touch|find-us|location|reach/i.test(u.pathname + ' ' + label)) {
        u.hash = '';
        if (!out.links.includes(u.href) && u.href !== base.href) out.links.push(u.href);
      }
    } catch { /* bad href */ }
  }
  const text = decodeHtml(body.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  out.text = text;
  // Plain-text and lightly obfuscated emails: "info [at] acme [dot] co [dot] uk".
  const deob = text.replace(/\s*[[(]\s*at\s*[\])]\s*/gi, '@').replace(/\s*[[(]\s*dot\s*[\])]\s*/gi, '.');
  for (const m of deob.matchAll(EMAIL_RE)) out.emails.push({ value: m[0], how: 'text', url: pageUrl });
  for (const m of text.matchAll(PHONE_RE)) out.phones.push({ value: m[0].trim(), how: 'text', url: pageUrl });
  return out;
}

/** Simple robots.txt check for our user agent / "*". */
export function robotsAllows(robots: string | null, path: string): boolean {
  if (!robots) return true;
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: any = null, lastWasAgent = false;
  for (const line of robots.split(/\r?\n/)) {
    const [k, ...rest] = line.replace(/#.*/, '').split(':');
    const key = k.trim().toLowerCase(), val = rest.join(':').trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase()); lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && cur) {
      lastWasAgent = false;
      if (val) cur.rules.push({ allow: key === 'allow', path: val });
    } else lastWasAgent = false;
  }
  const mine = groups.find((g) => g.agents.some((a) => a.includes('netevopsa'))) || groups.find((g) => g.agents.includes('*'));
  if (!mine) return true;
  let best: { allow: boolean; path: string } | null = null;
  for (const r of mine.rules) {
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(path) && (!best || r.path.length > best.path.length)) best = r;
  }
  return !best || best.allow;
}

/** Polite page reader: safe URLs only, robots.txt, one request at a time with a gap, HTML only, size cap. */
export class WebReader {
  private last = 0;
  private robots = new Map<string, string | null>();
  requests = 0;
  constructor(private fetcher: typeof fetch = fetch, private sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), private gapMs = 800, private timeoutMs = 10_000) {}
  private async raw(url: string): Promise<{ status: number; url: string; type: string; text: string } | null> {
    let cur = url;
    for (let hop = 0; hop < 5; hop++) {
      if (!isSafeFetchUrl(cur)) return null;
      const wait = this.last + this.gapMs - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.last = Date.now(); this.requests++;
      let r: Response;
      try {
        r = await this.fetcher(cur, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,text/plain;q=0.8' }, redirect: 'manual', signal: AbortSignal.timeout(this.timeoutMs) });
      } catch { return null; }
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { cur = new URL(r.headers.get('location')!, cur).href; continue; }
      const type = (r.headers.get('content-type') || '').toLowerCase();
      if (!r.ok || (type && !/text\/(html|plain)|xhtml/.test(type))) return { status: r.status, url: cur, type, text: '' };
      const text = (await r.text().catch(() => '')).slice(0, 1_500_000);
      return { status: r.status, url: cur, type, text };
    }
    return null;
  }
  async robotsFor(origin: string): Promise<string | null> {
    if (!this.robots.has(origin)) {
      const r = await this.raw(`${origin}/robots.txt`);
      this.robots.set(origin, r && r.status === 200 && r.text && !/<html/i.test(r.text) ? r.text : null);
    }
    return this.robots.get(origin)!;
  }
  /** The page's HTML and final URL, or null (blocked, failed, not HTML). */
  async page(url: string): Promise<{ url: string; html: string } | null> {
    let u: URL;
    try { u = new URL(url); } catch { return null; }
    if (!robotsAllows(await this.robotsFor(u.origin), u.pathname)) return null;
    const r = await this.raw(u.href);
    if (!r || r.status !== 200 || !r.text) return null;
    return { url: r.url, html: r.text };
  }
}

// ── Finding the website ────────────────────────────────────────────────────
const SUFFIX = /\b(limited|ltd|llp|plc|l\.?l\.?p|cic|company|co|group|holdings|uk|the|and|&)\b\.?/gi;
export const coreName = (name: any) => str(name).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/['’]/g, '').replace(SUFFIX, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** Likely domains from the company name: "Mesh Wiring Systems Ltd" → meshwiringsystems.co.uk, meshwiring.co.uk, … */
export function guessDomains(name: any): string[] {
  const words = coreName(name).split(' ').filter(Boolean);
  if (!words.length) return [];
  const stems = new Set<string>([words.join(''), words.join('-')]);
  if (words.length > 2) stems.add(words.slice(0, 2).join(''));
  if (words.length > 1 && words[0].length >= 5) stems.add(words[0]);
  const out: string[] = [];
  for (const s of stems) if (s.length >= 3) for (const tld of ['co.uk', 'com', 'uk']) out.push(`${s}.${tld}`);
  return out.slice(0, 9);
}

export type Verify = { ok: boolean; confidence: 'confirmed' | 'likely' | null; why: string };
/** Does this site belong to the company? Name on the page plus its company number, postcode or town. */
export function verifySite(text: string, c: any): Verify {
  const t = ' ' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  const name = coreName(c.company_name);
  if (!name || !t.includes(` ${name} `)) return { ok: false, confidence: null, why: 'company name not on the site' };
  const num = normCompanyNumber(c.company_number || '');
  const flat = text.replace(/\s+/g, '');
  if (num && (flat.includes(num) || (num.startsWith('0') && new RegExp(`\\b${num.replace(/^0+/, '')}\\b`).test(text) && /compan(y|ies)\s*(reg|no|number)/i.test(text))))
    return { ok: true, confidence: 'confirmed', why: `company number ${num} on the site` };
  const pc = normPostcode(c.postcode || '');
  if (pc && text.toUpperCase().replace(/\s+/g, '').includes(pc)) return { ok: true, confidence: 'confirmed', why: `postcode ${c.postcode} on the site` };
  const town = str(c.city).toLowerCase();
  if (town && t.includes(` ${town.replace(/[^a-z0-9]+/g, ' ')} `)) return { ok: true, confidence: 'likely', why: `name and ${c.city} on the site` };
  return { ok: false, confidence: null, why: 'name found but no company number, postcode or town' };
}

// ── Picking the best values ─────────────────────────────────────────────────
export type Found = { value: string; source: string; source_url: string; alternatives?: string[]; personal?: boolean; note?: string };

export function pickEmail(hits: Hit[], siteHost: string): Found | null {
  const seen = new Map<string, { hit: Hit; score: number; n: number }>();
  for (const h of hits) {
    const e = str(h.value).toLowerCase().replace(/^mailto:/, '').replace(/[.,;:]+$/, '');
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) || JUNK_EMAIL.test(e)) continue;
    const [local, dom] = e.split('@');
    const ownDomain = siteHost && (dom === siteHost || dom.endsWith('.' + siteHost) || siteHost.endsWith('.' + dom));
    if (!ownDomain && !FREE_MAIL.includes(dom)) continue; // web designer, plugin vendor, another company
    const generic = GENERIC_LOCAL.some((g) => local === g || local.startsWith(g + '.') || local.startsWith(g + '-'));
    const score = (ownDomain ? 4 : 0) + (generic ? 3 : 0) + (h.how === 'mailto' || h.how === 'schema' ? 1 : 0) + (local === 'info' || local.startsWith('enquir') || local === 'sales' ? 1 : 0);
    const cur = seen.get(e);
    if (!cur || score > cur.score) seen.set(e, { hit: h, score, n: (cur?.n || 0) + 1 }); else cur.n++;
  }
  const list = [...seen.entries()].sort((a, b) => b[1].score - a[1].score || b[1].n - a[1].n);
  if (!list.length) return null;
  const [email, best] = list[0];
  const local = email.split('@')[0];
  const personal = !GENERIC_LOCAL.some((g) => local === g || local.startsWith(g + '.') || local.startsWith(g + '-'));
  return { value: email, source: 'Company website', source_url: best.hit.url, alternatives: list.slice(1, 4).map(([e]) => e), personal };
}

export function pickPhone(hits: Hit[]): Found | null {
  const seen = new Map<string, { hit: Hit; score: number; n: number }>();
  for (const h of hits) {
    const d = phoneDigits(h.value);
    if (!validUkPhone(d)) continue;
    const score = (h.how === 'tel' || h.how === 'schema' ? 2 : 0) + (/^0[12]/.test(d) ? 1 : 0); // landline first
    const cur = seen.get(d);
    if (!cur) seen.set(d, { hit: h, score, n: 1 }); else { cur.n++; if (score > cur.score) { cur.score = score; cur.hit = h; } }
  }
  const list = [...seen.entries()].sort((a, b) => (b[1].score + b[1].n) - (a[1].score + a[1].n));
  if (!list.length) return null;
  return { value: formatPhone(list[0][0]), source: 'Company website', source_url: list[0][1].hit.url, alternatives: list.slice(1, 4).map(([d]) => formatPhone(d)) };
}

function pickSocial(hits: Hit[], c: any): Found | null {
  if (!hits.length) return null;
  const counts = new Map<string, { hit: Hit; n: number }>();
  for (const h of hits) { const k = socialKey(h.value); const cur = counts.get(k); if (cur) cur.n++; else counts.set(k, { hit: h, n: 1 }); }
  // Prefer a page whose path looks like the company name.
  const name = coreName(c.company_name).replace(/\s+/g, '');
  const list = [...counts.values()].sort((a, b) => (Number(socialKey(b.hit.value).replace(/[^a-z0-9]/g, '').includes(name.slice(0, 6))) - Number(socialKey(a.hit.value).replace(/[^a-z0-9]/g, '').includes(name.slice(0, 6)))) || b.n - a.n);
  return { value: list[0].hit.value, source: 'Company website', source_url: list[0].hit.url };
}

// ── Checking one prospect ───────────────────────────────────────────────────
export type SearchResult = { website?: string; facebook_url?: string; linkedin_url?: string; phone?: string; email?: string; sources?: string[] };
export type CheckDeps = {
  reader: WebReader;
  ch?: { get(path: string): Promise<any> } | null;
  /** AI web search for the official website and public social pages (no scraping of those sites). */
  search?: ((c: any) => Promise<SearchResult | null>) | null;
};
export type FieldResult = { field: Field; label: string; stored: string; found: string; state: 'same' | 'missing' | 'different' | 'not_found'; source?: string; source_url?: string; alternatives?: string[]; personal?: boolean; note?: string };

/** Compare stored and found values; `ignored` maps field → normalised found value the person chose to keep. */
export function compareContacts(c: any, found: Partial<Record<Field, Found | null>>, ignored: Record<string, string> = {}): FieldResult[] {
  return FIELDS.map(({ field, label }) => {
    const stored = str(c?.[field]);
    const f = found[field] || null;
    const base: FieldResult = { field, label, stored, found: f?.value || '', state: 'not_found' };
    if (!f?.value) return base;
    const extra = { source: f.source, source_url: f.source_url, alternatives: f.alternatives?.length ? f.alternatives : undefined, personal: f.personal || undefined, note: f.note };
    const kept = ignored[field] && ignored[field] === normValue(field, f.value);
    if (!stored) return kept ? { ...base, ...extra, state: 'same', note: 'kept the PSA value (empty)' } : { ...base, ...extra, state: 'missing' };
    const same = normValue(field, stored) === normValue(field, f.value)
      || (f.alternatives || []).some((a) => normValue(field, a) === normValue(field, stored)); // stored one is also on the site
    if (same) return { ...base, ...extra, state: 'same' };
    if (kept) return { ...base, ...extra, state: 'same', note: 'kept the PSA value' };
    return { ...base, ...extra, state: 'different' };
  });
}

export const hasDifferences = (fields: FieldResult[]) => fields.some((f) => f.state === 'missing' || f.state === 'different');

export async function checkProspect(c: any, deps: CheckDeps) {
  const notes: string[] = [];
  const out: any = { client_id: c.id, company_name: c.company_name, company_number: c.company_number || '', checked_at: new Date().toISOString() };

  // Companies House: still trading? Registered office. (No phone, email or website there.)
  const num = normCompanyNumber(c.company_number || '');
  if (deps.ch && num) {
    try {
      const p = await deps.ch.get(`/company/${encodeURIComponent(num)}`);
      if (p) {
        out.ch_status = p.company_status || '';
        out.ch_name = p.company_name || '';
        const a = p.registered_office_address || {};
        out.ch_office = [a.address_line_1, a.address_line_2, a.locality, a.postal_code].filter(Boolean).join(', ');
        if (p.company_status && p.company_status !== 'active') notes.push(`Companies House says ${p.company_status}`);
        if (a.postal_code && c.postcode && normPostcode(a.postal_code) !== normPostcode(c.postcode)) notes.push(`Registered office is now ${a.postal_code}`);
      } else notes.push(`Companies House has no company ${num}`);
    } catch (e) { notes.push(`Companies House lookup failed (${(e as Error).message})`); }
  }

  // The website: stored, guessed from the name, or found by web search; each checked against the company.
  const ctx = { ...c, company_name: out.ch_name || c.company_name };
  let site: { url: string; pages: PageFacts[]; verify: Verify; how: string } | null = null;
  const readSite = async (start: string, how: string, mustVerify: boolean) => {
    const url = /^https?:\/\//i.test(start) ? start : `https://${start.replace(/^\/+/, '')}`;
    let home = await deps.reader.page(url);
    if (!home && url.startsWith('https://')) home = await deps.reader.page('http://' + url.slice(8));
    if (!home) return null;
    const first = extractPage(home.html, home.url);
    const pages = [first];
    for (const link of first.links.slice(0, 3)) {
      const p = await deps.reader.page(link);
      if (p && hostOf(p.url) === hostOf(home.url)) pages.push(extractPage(p.html, p.url));
    }
    const verify = verifySite(pages.map((p) => p.text).join(' '), ctx);
    if (mustVerify && !verify.ok) return null;
    return { url: new URL(home.url).origin, pages, verify, how };
  };
  const searched = async (): Promise<SearchResult | null> => {
    if (!deps.search) return null;
    if (str(c.website) && str(c.facebook_url) && str(c.linkedin_url)) return null; // nothing a search would add
    try { return await deps.search(ctx); } catch (e) { notes.push(`Web search failed (${(e as Error).message})`); return null; }
  };
  let search: SearchResult | null | undefined;
  if (str(c.website)) {
    site = await readSite(str(c.website), 'stored', false);
    if (!site) notes.push(`The PSA's website ${c.website} didn't load`);
  }
  if (!site) for (const d of guessDomains(ctx.company_name)) {
    if (d && hostOf(d) === hostOf(c.website)) continue;
    site = await readSite(d, 'guessed from the name', true);
    if (site) break;
  }
  if (!site) {
    search = await searched();
    if (search?.website && hostOf(search.website) && !/facebook|linkedin|yell|companieshouse|company-information|endole|bizdb|checkatrade|192\.com/.test(hostOf(search.website))) {
      site = await readSite(search.website, 'web search', true);
      if (!site) notes.push(`Web search suggested ${hostOf(search.website)} but it doesn't show the company's details`);
    }
  }

  const found: Partial<Record<Field, Found | null>> = {};
  if (site) {
    const all = (k: 'emails' | 'phones' | 'facebook_url' | 'linkedin_url') => site!.pages.flatMap((p) => p[k]);
    const how = site.how === 'stored' ? '' : ` (${site.how}; ${site.verify.why})`;
    found.website = { value: site.url, source: 'Company website', source_url: site.url, note: how.trim() ? how.trim().replace(/^\(|\)$/g, '') : undefined };
    found.email = pickEmail(all('emails'), hostOf(site.url));
    found.phone = pickPhone(all('phones'));
    found.facebook_url = pickSocial(all('facebook_url'), ctx);
    found.linkedin_url = pickSocial(all('linkedin_url'), ctx);
    out.website_confidence = site.how === 'stored' ? (site.verify.ok ? site.verify.confidence : 'unverified') : site.verify.confidence;
    out.pages_read = site.pages.length;
  }
  // Social pages the site doesn't link to: from the web search (their URLs only, never their content).
  if (!found.facebook_url || !found.linkedin_url) {
    if (search === undefined) search = await searched();
    for (const k of ['facebook_url', 'linkedin_url'] as const) {
      const v = search?.[k];
      if (!found[k] && v && SOCIAL[k].test(v)) found[k] = { value: v.match(SOCIAL[k])![0], source: 'Web search', source_url: v, note: 'from a web search, not linked from their website: check it is theirs' };
    }
  }
  if (!site && !str(c.website)) notes.push('No website found');
  out.fields = compareContacts(c, found, c.__ignored || {});
  out.notes = notes;
  out.requests = deps.reader.requests;
  return out;
}

// ── Stored results (entity ContactCheck) ────────────────────────────────────
const fieldIgnoreMap = (row: any): Record<string, string> => (row?.ignored && typeof row.ignored === 'object' ? row.ignored : {});

/** Check one prospect and save the result (one ContactCheck per client). */
export async function runCheck(db: any, c: any, deps: CheckDeps) {
  const [prev] = await db.ContactCheck.filter({ client_id: c.id }).catch(() => []);
  const ignored = fieldIgnoreMap(prev);
  let r: any;
  try { r = await checkProspect({ ...c, __ignored: ignored }, deps); }
  catch (e) { r = { client_id: c.id, company_name: c.company_name, checked_at: new Date().toISOString(), fields: [], notes: [], error: (e as Error).message }; }
  const status = r.error ? 'Error' : hasDifferences(r.fields) ? 'Differences' : r.fields.some((f: FieldResult) => f.state === 'same') ? 'Matches' : 'Nothing found';
  const { requests: _r, ...rest } = r;
  const row = { ...rest, status, ignored };
  if (prev) { await db.ContactCheck.update(prev.id, row); return { ...prev, ...row }; }
  return await db.ContactCheck.create(row);
}

const OPEN = ['Targeted', 'In sequence', 'Engaged', 'Meeting booked', 'Proposal sent'];
/** Open prospects never checked, then those checked longest ago (older than RECHECK_DAYS). */
export async function dueForContactCheck(db: any, now = new Date(), opts: { all?: boolean } = {}) {
  const [clients, checks] = await Promise.all([
    db.Client.filter({ status: 'Prospect', archived: { $ne: true } }, '-created_date', 20000).catch(() => []),
    db.ContactCheck.list('-checked_at', 20000).catch(() => []),
  ]);
  const last = new Map<string, string>(checks.map((k: any) => [k.client_id, k.checked_at]));
  const cutoff = new Date(now.getTime() - RECHECK_DAYS * DAY).toISOString();
  return clients
    .filter((c: any) => isProspect(c) && (!c.sales_stage || OPEN.includes(c.sales_stage)))
    .filter((c: any) => opts.all || !last.has(c.id) || String(last.get(c.id)) < cutoff)
    .sort((a: any, b: any) => String(last.get(a.id) || '').localeCompare(String(last.get(b.id) || '')));
}

/** Only the prospects whose found details differ from, or are missing in, the PSA. */
export async function differences(db: any) {
  const rows = await db.ContactCheck.filter({ status: 'Differences' }, '-checked_at', 5000).catch(() => []);
  const ids = rows.map((r: any) => r.client_id);
  const clients = ids.length ? await db.Client.filter({ id: { $in: ids } }, '-created_date', 5000).catch(() => []) : [];
  const byId = new Map<string, any>(clients.map((c: any) => [c.id, c]));
  return rows.filter((r: any) => byId.has(r.client_id) && isProspect(byId.get(r.client_id))).map((r: any) => {
    const c = byId.get(r.client_id);
    // Re-compare with the record as it is now (it may have been edited since the check).
    const found: any = {};
    for (const f of r.fields || []) if (f.found) found[f.field] = { value: f.found, source: f.source, source_url: f.source_url, alternatives: f.alternatives, personal: f.personal, note: f.note };
    const fields = compareContacts(c, found, fieldIgnoreMap(r)).filter((f) => f.state === 'missing' || f.state === 'different');
    return {
      id: r.id, client_id: r.client_id, company: c.company_name, town: c.city || '', segment: c.segment || '', legal_form: c.legal_form || '',
      corporate: CORPORATE_FORMS.includes(c.legal_form), checked_at: r.checked_at, website_confidence: r.website_confidence || null, notes: r.notes || [], fields,
    };
  }).filter((r: any) => r.fields.length);
}

/** Use the found values for the chosen fields: saves them on the Client with where each came from. */
export async function applyFound(db: any, checkId: string, fields: string[], changedBy = '') {
  const [row] = await db.ContactCheck.filter({ id: checkId });
  if (!row) throw new Error('Contact check not found');
  const [c] = await db.Client.filter({ id: row.client_id });
  if (!c) throw new Error('Client not found');
  const patch: any = {};
  const sources = { ...(c.contact_sources && typeof c.contact_sources === 'object' ? c.contact_sources : {}) };
  for (const f of row.fields || []) {
    if (!fields.includes(f.field) || !f.found) continue;
    patch[f.field] = f.field === 'phone' ? formatPhone(f.found) : f.found;
    sources[f.field] = { value: patch[f.field], previous: str(c[f.field]) || null, source: f.source || '', source_url: f.source_url || '', checked_at: row.checked_at, saved_at: new Date().toISOString(), saved_by: changedBy || null };
  }
  if (!Object.keys(patch).length) return { updated: [] };
  // A new email address gets a fresh start on bounce tracking.
  if (patch.email && c.email_bounced && str(c.email_bounced_address).toLowerCase() !== str(patch.email).toLowerCase()) patch.email_bounced = false;
  patch.contact_sources = sources;
  await db.Client.update(c.id, patch);
  await refreshStatus(db, row, { ...c, ...patch });
  return { updated: Object.keys(patch).filter((k) => k !== 'contact_sources'), client: { ...c, ...patch } };
}

/** Keep the PSA's values for the chosen fields: hidden until the website shows something else. */
export async function keepStored(db: any, checkId: string, fields: string[]) {
  const [row] = await db.ContactCheck.filter({ id: checkId });
  if (!row) throw new Error('Contact check not found');
  const ignored = { ...fieldIgnoreMap(row) };
  for (const f of row.fields || []) if (fields.includes(f.field) && f.found) ignored[f.field] = normValue(f.field, f.found);
  await db.ContactCheck.update(row.id, { ignored });
  const [c] = await db.Client.filter({ id: row.client_id });
  await refreshStatus(db, { ...row, ignored }, c);
  return { kept: fields };
}

async function refreshStatus(db: any, row: any, c: any) {
  const found: any = {};
  for (const f of row.fields || []) if (f.found) found[f.field] = { value: f.found, source: f.source, source_url: f.source_url, alternatives: f.alternatives };
  const fields = compareContacts(c || {}, found, fieldIgnoreMap(row));
  const status = hasDifferences(fields) ? 'Differences' : fields.some((f) => f.state === 'same') ? 'Matches' : 'Nothing found';
  if (status !== row.status) await db.ContactCheck.update(row.id, { status });
}

/** Counts for the tab header. */
export async function contactCheckCounts(db: any) {
  const rows = await db.ContactCheck.list('-checked_at', 20000).catch(() => []);
  const by: Record<string, number> = {};
  for (const r of rows) by[r.status] = (by[r.status] || 0) + 1;
  return { checked: rows.length, differences: by.Differences || 0, matches: by.Matches || 0, nothing: by['Nothing found'] || 0, errors: by.Error || 0, last_checked: rows[0]?.checked_at || null };
}

/** Prompt + schema for the optional AI web search (website and public social page URLs only). */
export const SEARCH_SCHEMA = {
  type: 'object',
  properties: {
    website: { type: 'string', description: "The company's own official website URL, or empty if not sure" },
    facebook_url: { type: 'string', description: "URL of the company's own public Facebook page, or empty" },
    linkedin_url: { type: 'string', description: "URL of the company's own LinkedIn company page, or empty" },
    sources: { type: 'array', items: { type: 'string' } },
  },
};
export const searchPrompt = (c: any) => `Find the official website of this UK company, and the URLs of its own public Facebook page and LinkedIn company page if it has them.
Company: ${c.company_name}${c.company_number ? ` (Companies House ${c.company_number})` : ''}
Location: ${[c.city, c.postcode].filter(Boolean).join(' ')}
Only give URLs you found in search results that clearly belong to this company (same name and location). Do not give directory listings (Yell, Endole, Companies House), and do not open Facebook or LinkedIn pages, only report their URLs. Leave a field empty if unsure.`;
