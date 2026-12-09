import { scoreBand } from './prospects.ts';

// Shared marketing helpers: consent rules, audience matching, preference-link signing.
// Used by sendCampaignEmail, campaignAudience, campaignPreferences, campaignTrack and resendEvents.

/** Customer-facing base URL: PUBLIC_APP_URL, else the first PUBLIC_HOSTS entry (the portal), else APP_URL. */
export function publicBase(): string {
  const env = (k: string) => (Deno.env.get(k) || '').trim().replace(/\/$/, '');
  const host = (Deno.env.get('PUBLIC_HOSTS') || '').split(',').map((s) => s.trim()).filter(Boolean)[0];
  return env('PUBLIC_APP_URL') || (host ? `https://${host}` : env('APP_URL'));
}

// Email security scanners (e.g. Microsoft Safe Links) follow every link within a minute or two of
// delivery; people don't. Clicks that soon are recorded as `scanner` and not counted.
export const SCANNER_CLICK_MS = 2 * 60_000;
export const isScannerClick = (e: any, sentAt?: string | number | null): boolean =>
  !!e && e.type === 'click' && (e.scanner === true || (sentAt != null && Date.parse(e.at) - (typeof sentAt === 'number' ? sentAt : Date.parse(sentAt)) < SCANNER_CLICK_MS));

export function clientName(c: any): string {
  return c?.company_name || `${c?.first_name || ''} ${c?.last_name || ''}`.trim() || c?.email || '';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Basis = 'opt_in' | 'business' | 'existing_business' | 'soft_opt_in';
export type Block = 'no_email' | 'unsubscribed' | 'bounced' | 'no_consent' | 'sole_trader_no_opt_in' | 'partnership_no_opt_in' | 'legal_form_unknown';

/** Corporate subscribers under PECR: may be sent B2B marketing until they opt out. */
export const CORPORATE_FORMS = ['Ltd', 'LLP', 'PLC', 'Charity', 'Other corporate body'];
/** Individual subscribers under PECR: treated like consumers (opt-in or soft opt-in only). */
export const INDIVIDUAL_FORMS = ['Sole trader', 'Partnership'];

/** Plain-English reason for every consent outcome. */
export const CONSENT_LABELS: Record<Basis | Block, string> = {
  opt_in: 'Opted in',
  business: 'Corporate subscriber, no opt-out',
  existing_business: 'Existing business client (legal form not set), no opt-out',
  soft_opt_in: 'Soft opt-in (bought from or quoted by us)',
  no_email: 'No valid email',
  unsubscribed: 'Unsubscribed',
  bounced: 'Email bounced',
  no_consent: 'Home customer without opt-in',
  sole_trader_no_opt_in: 'Sole trader without opt-in',
  partnership_no_opt_in: 'Partnership without opt-in',
  legal_form_unknown: 'Legal form unknown',
};

export type Consent = { ok: boolean; allowed: boolean; basis?: Basis; reason?: Block; label: string };
const yes = (basis: Basis): Consent => ({ ok: true, allowed: true, basis, label: CONSENT_LABELS[basis] });
const no = (reason: Block): Consent => ({ ok: false, allowed: false, reason, label: CONSENT_LABELS[reason] });

/**
 * May we send this client a marketing email? (UK PECR.) The one place this is decided: audiences,
 * the send pipeline, sequence enrolment and the client's Marketing panel all use it.
 * Service emails (tickets, invoices, quotes) don't come through here.
 *  1. Suppressed (bounced, unsubscribed, spam complaint) → no, always.
 *  2. Explicit opt-in → yes.
 *  3. Business, legal form Ltd / LLP / PLC / Charity / other corporate body → yes until they opt out.
 *  4. Business, Sole trader / Partnership (individual subscribers) → opt-in only, or soft opt-in when
 *     the audience allows it and they have bought from or been quoted by us (ticket, invoice or quote).
 *  5. Business, Other / Unknown legal form → existing clients: yes until they opt out (as before);
 *     prospects: no until the legal form is set.
 *  6. Home customers → opt-in, or soft opt-in when allowed and they're a past customer.
 * `ok` and `allowed` are the same; `reason`/`basis` are codes, `label` the wording to show.
 */
export function emailConsent(c: any, opts: { softOptIn?: boolean; isCustomer?: boolean } = {}): Consent {
  const email = String(c?.email || '').trim();
  if (!EMAIL_RE.test(email)) return no('no_email');
  // A bounce flag only counts for the address that bounced: a new address can be tried.
  if (c.email_bounced && (!c.email_bounced_address || String(c.email_bounced_address).toLowerCase() === email.toLowerCase())) return no('bounced');
  if (c.marketing_email_opt_out) return no('unsubscribed'); // unsubscribe link, reply or spam complaint
  if (c.email_opt_in || c.newsletter_opt_in) return yes('opt_in');
  const soft = !!(opts.softOptIn && opts.isCustomer);
  if (c.client_category === 'Business' || c.client_category === 'Both') {
    const form = c.legal_form || 'Unknown';
    if (CORPORATE_FORMS.includes(form)) return yes('business');
    if (INDIVIDUAL_FORMS.includes(form)) return soft ? yes('soft_opt_in') : no(form === 'Sole trader' ? 'sole_trader_no_opt_in' : 'partnership_no_opt_in');
    if (c.status !== 'Prospect') return yes('existing_business');
    return soft ? yes('soft_opt_in') : no('legal_form_unknown');
  }
  if (soft) return yes('soft_opt_in');
  return no('no_consent');
}

/** "312 match, 41 skipped: 29 legal form unknown, 9 sole trader without opt-in, 3 unsubscribed" */
export function consentSummary(total: number, reasons: Record<string, number>): string {
  const skipped = Object.values(reasons).reduce((a, b) => a + b, 0);
  const label = (k: string) => { const l = (CONSENT_LABELS as any)[k] || k; return l.charAt(0).toLowerCase() + l.slice(1); };
  const parts = Object.entries(reasons).sort((a, b) => b[1] - a[1] || label(a[0]).localeCompare(label(b[0]))).map(([k, n]) => `${n} ${label(k)}`);
  return `${total.toLocaleString('en-GB')} match${skipped ? `, ${skipped.toLocaleString('en-GB')} skipped: ${parts.join(', ')}` : ', none skipped'}`;
}

/** Client ids that have bought from or been quoted by us (ticket, invoice, or a quote that was sent). */
export async function pastCustomerIds(sr: any, ids?: string[]): Promise<Set<string>> {
  const q = ids ? { client_id: { $in: ids } } : {};
  const all = async (e: any) => ids ? e.filter(q, '-created_date', 20000).catch(() => []) : listAll(e);
  const [t, inv, quotes] = await Promise.all([all(sr.entities.Ticket), all(sr.entities.Invoice), all(sr.entities.Quote)]);
  const out = new Set<string>();
  for (const r of [...t, ...inv]) if (r.client_id) out.add(r.client_id);
  for (const r of quotes) if (r.client_id && r.status && r.status !== 'draft') out.add(r.client_id);
  return out;
}

// ── Audience rules ──────────────────────────────────────────────────────────
export type AudienceRules = {
  client_types?: string[];          // Client.client_type
  categories?: string[];            // Client.client_category
  statuses?: string[];              // Client.status (default Active)
  tags_any?: string[];              // client has at least one of these tags
  postcode_prefixes?: string[];     // "DN", "S10" …
  asset_os_contains?: string;       // e.g. "Windows 10"
  asset_types?: string[];           // has an active asset of one of these types
  last_ticket?: { mode: 'within' | 'not_within' | 'never'; months?: number } | null;
  contract?: 'active' | 'none' | null;
  include_soft_opt_in?: boolean;
  // Prospect / sales fields
  segments?: string[];              // Client.segment
  score_bands?: string[];           // Hot / Warm / Cold (from lead_score)
  lead_score_min?: number | null;   // lead_score greater than or equal to
  lead_score_max?: number | null;   // lead_score less than or equal to
  legal_forms?: string[];           // Client.legal_form (empty counts as Unknown)
  sales_stages?: string[];          // Client.sales_stage
  lead_sources?: string[];          // Client.lead_source
  distance_max?: number | null;     // distance_miles less than or equal to (clients with no distance are left out)
};

async function listAll(entity: any, query?: any): Promise<any[]> {
  const PAGE = 5000; let skip = 0; let all: any[] = [];
  while (true) {
    const batch = query ? await entity.filter(query, '-created_date', PAGE, skip) : await entity.list('-created_date', PAGE, skip);
    all = all.concat(batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
  }
  return all;
}

const lc = (s: any) => String(s ?? '').toLowerCase();
const num = (v: any) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** The prospect/sales rules for one client. Exported for tests. */
export function salesRulesMatch(c: any, rules: AudienceRules = {}): boolean {
  if (rules.segments?.length && !rules.segments.includes(c.segment)) return false;
  if (rules.legal_forms?.length && !rules.legal_forms.includes(c.legal_form || 'Unknown')) return false;
  if (rules.sales_stages?.length && !rules.sales_stages.includes(c.sales_stage)) return false;
  if (rules.lead_sources?.length && !rules.lead_sources.includes(c.lead_source)) return false;
  if (rules.score_bands?.length && !rules.score_bands.includes(scoreBand(c.lead_score) as string)) return false;
  const min = num(rules.lead_score_min), max = num(rules.lead_score_max), dist = num(rules.distance_max);
  const score = num(c.lead_score), miles = num(c.distance_miles);
  if (min !== null && (score === null || score < min)) return false;
  if (max !== null && (score === null || score > max)) return false;
  if (dist !== null && (miles === null || miles > dist)) return false;
  return true;
}

/** Evaluate rules against PSA data. Returns every matching client with its email consent. */
export async function resolveAudience(sr: any, rules: AudienceRules = {}) {
  const needAssets = !!(rules.asset_os_contains || rules.asset_types?.length);
  const needTickets = !!rules.last_ticket?.mode;
  const [clients, assets, tickets, contracts, customers] = await Promise.all([
    listAll(sr.entities.Client, { archived: { $ne: true } }),
    needAssets ? listAll(sr.entities.Asset) : [],
    needTickets ? listAll(sr.entities.Ticket) : [],
    rules.contract ? listAll(sr.entities.Contract) : [],
    rules.include_soft_opt_in ? pastCustomerIds(sr) : new Set<string>(),
  ]);

  const lastTicket = new Map<string, number>();
  for (const t of tickets) {
    if (!t.client_id) continue;
    const at = Date.parse(t.created_date || '') || 0;
    if (at > (lastTicket.get(t.client_id) || 0)) lastTicket.set(t.client_id, at);
  }
  const activeContract = new Set(contracts.filter((c: any) => c.status === 'Active').map((c: any) => c.client_id));
  const assetMatch = new Set<string>();
  if (needAssets) {
    const os = lc(rules.asset_os_contains).trim();
    for (const a of assets) {
      if (!a.client_id || ['Retired', 'Lost/Stolen', 'Donor'].includes(a.status)) continue;
      if (os && !lc(`${a.os || ''} ${a.os_version || ''}`).includes(os)) continue;
      if (rules.asset_types?.length && !rules.asset_types.includes(a.asset_type)) continue;
      assetMatch.add(a.client_id);
    }
  }
  const statuses = rules.statuses?.length ? rules.statuses : ['Active'];
  const prefixes = (rules.postcode_prefixes || []).map((p) => p.replace(/\s+/g, '').toUpperCase()).filter(Boolean);
  const tags = (rules.tags_any || []).map(lc).filter(Boolean);
  const now = Date.now();
  const monthMs = 30.44 * 86400000;

  const members: any[] = [];
  for (const c of clients) {
    if (c.client_type === 'Internal') continue;
    if (!statuses.includes(c.status || 'Active')) continue;
    if (rules.client_types?.length && !rules.client_types.includes(c.client_type)) continue;
    if (rules.categories?.length && !rules.categories.includes(c.client_category)) continue;
    if (tags.length && !(c.tags || []).some((t: string) => tags.includes(lc(t)))) continue;
    if (prefixes.length) {
      const pc = String(c.postcode || '').replace(/\s+/g, '').toUpperCase();
      if (!prefixes.some((p) => pc.startsWith(p))) continue;
    }
    if (!salesRulesMatch(c, rules)) continue;
    if (needAssets && !assetMatch.has(c.id)) continue;
    if (rules.contract === 'active' && !activeContract.has(c.id)) continue;
    if (rules.contract === 'none' && activeContract.has(c.id)) continue;
    const lt = lastTicket.get(c.id);
    if (rules.last_ticket?.mode === 'never' && lt) continue;
    if (rules.last_ticket?.mode === 'within' && (!lt || now - lt > (rules.last_ticket.months || 12) * monthMs)) continue;
    if (rules.last_ticket?.mode === 'not_within' && (!lt || now - lt <= (rules.last_ticket.months || 12) * monthMs)) continue;
    const consent = emailConsent(c, { softOptIn: rules.include_soft_opt_in, isCustomer: customers.has(c.id) });
    members.push({
      id: c.id, name: clientName(c), email: c.email || '', client_type: c.client_type || '', category: c.client_category || '',
      status: c.status || '', sales_stage: c.sales_stage || null, lead_score: c.lead_score ?? null, postcode: c.postcode || '',
      can_email: consent.ok, basis: consent.basis || null, reason: consent.reason || null, consent_label: consent.label,
    });
  }
  members.sort((a, b) => a.name.localeCompare(b.name));
  return members;
}

// ── Signed preference links (unsubscribe / opt-in) ─────────────────────────
async function hmacKey() {
  const secret = Deno.env.get('SESSION_SECRET') || Deno.env.get('VAULT_ENCRYPTION_KEY') || '';
  if (!secret) throw new Error('SESSION_SECRET not set');
  return crypto.subtle.importKey('raw', new TextEncoder().encode('campaign-pref:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function signClient(clientId: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(), new TextEncoder().encode(clientId));
  return btoa(String.fromCharCode(...new Uint8Array(sig).slice(0, 18))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function verifyClient(clientId: string, sig: string): Promise<boolean> {
  if (!clientId || !sig) return false;
  const want = await signClient(clientId);
  if (want.length !== sig.length) return false;
  let d = 0;
  for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return d === 0;
}

export async function preferenceLink(clientId: string, action: 'unsub' | 'optin', token?: string): Promise<string> {
  const p = new URLSearchParams({ c: clientId, s: await signClient(clientId), a: action });
  if (token) p.set('t', token);
  return `${publicBase()}/functions/campaignPreferences?${p}`;
}

export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Withdraw marketing consent for a client and any other client records sharing the address. */
export async function withdrawConsent(sr: any, client: any, source: string, extra: Record<string, any> = {}) {
  const now = new Date().toISOString();
  const email = String(client.email || '').trim();
  const same = email ? await sr.entities.Client.filter({ email }).catch(() => []) : [];
  const targets = [client, ...same.filter((c: any) => c.id !== client.id)];
  for (const c of targets) {
    await sr.entities.Client.update(c.id, { marketing_email_opt_out: true, marketing_opt_out_at: now, email_opt_in: false, newsletter_opt_in: false });
  }
  await sr.entities.ConsentRecord.create({ client_id: client.id, email, channel: 'email', status: 'withdrawn', source, recorded_at: now, ...extra });
}

export async function giveConsent(sr: any, client: any, source: string, extra: Record<string, any> = {}) {
  const now = new Date().toISOString();
  await sr.entities.Client.update(client.id, { email_opt_in: true, marketing_email_opt_out: false, email_bounced: false });
  await sr.entities.ConsentRecord.create({ client_id: client.id, email: client.email || '', channel: 'email', status: 'given', source, recorded_at: now, ...extra });
}

// ── Phase 2: content helpers ────────────────────────────────────────────────

/** Uploaded files get the staff host (behind Cloudflare Access); customers need the portal host. */
export function publicFileUrls(html: string): string {
  const staff = (Deno.env.get('APP_URL') || '').replace(/\/$/, '');
  const pub = publicBase();
  if (!staff || !pub || staff === pub) return html;
  return String(html || '').split(`${staff}/files/public/`).join(`${pub}/files/public/`);
}

export const articleUrl = (slug: string) => `${publicBase()}/portal/article/${slug}`;

export function slugify(s: string): string {
  return String(s || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'post';
}

/** Plain-English description of an audience, for prompts. */
export function describeRules(r: AudienceRules = {}): string {
  const p: string[] = [];
  if (r.categories?.length) p.push(`${r.categories.join(' or ')} clients`);
  if (r.client_types?.length) p.push(`client type ${r.client_types.join(' or ')}`);
  if (r.asset_os_contains) p.push(`with a device running ${r.asset_os_contains}`);
  if (r.asset_types?.length) p.push(`owning a ${r.asset_types.join(' or ')}`);
  if (r.contract === 'active') p.push('on an active support contract');
  if (r.contract === 'none') p.push('without a support contract');
  if (r.last_ticket?.mode === 'within') p.push(`who contacted us in the last ${r.last_ticket.months} months`);
  if (r.last_ticket?.mode === 'not_within') p.push(`not heard from in ${r.last_ticket.months}+ months`);
  if (r.last_ticket?.mode === 'never') p.push('who have never had a repair or support ticket');
  if (r.postcode_prefixes?.length) p.push(`in postcode areas ${r.postcode_prefixes.join(', ')}`);
  if (r.tags_any?.length) p.push(`tagged ${r.tags_any.join(', ')}`);
  if (r.statuses?.includes('Prospect')) p.push(r.statuses.length === 1 ? 'prospects (not yet customers)' : `status ${r.statuses.join(' or ')}`);
  if (r.segments?.length) p.push(`in ${r.segments.join(' or ')}`);
  if (r.legal_forms?.length) p.push(`legal form ${r.legal_forms.join(' or ')}`);
  if (r.sales_stages?.length) p.push(`sales stage ${r.sales_stages.join(' or ')}`);
  if (r.lead_sources?.length) p.push(`lead source ${r.lead_sources.join(' or ')}`);
  if (r.score_bands?.length) p.push(`${r.score_bands.join('/')} leads`);
  if (num(r.lead_score_min) !== null) p.push(`lead score ${r.lead_score_min}+`);
  if (num(r.lead_score_max) !== null) p.push(`lead score up to ${r.lead_score_max}`);
  if (num(r.distance_max) !== null) p.push(`within ${r.distance_max} miles of Hixon`);
  return p.length ? p.join(', ') : 'all active clients';
}

/** Very small HTML sanitiser for content shown on the public portal. */
export function cleanHtml(html: string): string {
  return String(html || '')
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|link|meta)[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
}

/** Text colour that reads on a given button background: white on dark colours, near-black on light ones. */
function buttonTextColour(bg: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(bg.trim());
  if (!m) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (1.05) / (lum + 0.05) >= (lum + 0.05) / 0.05 ? '#ffffff' : '#111827';
}

/**
 * Email buttons that keep their colours in every client. A styled <a> alone loses its background in
 * Outlook and gets recoloured by Gmail/Outlook.com link styles, so the colour sits on a table cell
 * (bgcolor + background-color) and the label's colour is repeated on an inner span.
 */
export function emailButtons(buttons: { label: string; url: string; color?: string }[]): string {
  const attr = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cells = buttons.filter((b) => b.label && b.url).map((b) => {
    const bg = /^#[0-9a-f]{6}$/i.test(String(b.color || '').trim()) ? String(b.color).trim() : '#1d4ed8';
    const fg = buttonTextColour(bg);
    return `<table role="presentation" border="0" cellspacing="0" cellpadding="0" style="display:inline-table;margin:6px 4px;border-collapse:separate"><tr>`
      + `<td align="center" bgcolor="${bg}" style="background-color:${bg};border-radius:6px;mso-padding-alt:12px 24px">`
      + `<a href="${attr(b.url)}" target="_blank" style="display:inline-block;padding:12px 24px;background-color:${bg};border:1px solid ${bg};border-radius:6px;`
      + `font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;font-weight:bold;color:${fg};text-decoration:none">`
      + `<span style="color:${fg};text-decoration:none">${attr(b.label)}</span></a></td></tr></table>`;
  });
  return cells.length ? `<div style="text-align:center;margin:24px 0">${cells.join('')}</div>` : '';
}
