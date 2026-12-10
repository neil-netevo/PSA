// Prospect sequence emails (campaign type "Prospect sequence"): written as personal notes from Neil,
// so no "IT News" subject prefix and no promo block, a prospect footer instead of the customer one,
// and merge fields for the greeting, company, town, distance and the readiness check link.
import { prettyName } from './leadFinder.ts';

export const PROSPECT_TYPE = 'Prospect sequence';
export const isProspectTemplate = (t: any) => t?.campaign_type === PROSPECT_TYPE;

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SHOUTY = /^[^a-z]*$/;

/** Names that arrived in capitals (Companies House, imports) read as shouting in an email. */
const tidy = (s: string) => { const t = String(s || '').trim(); return t && SHOUTY.test(t) ? prettyName(t).replace(/\b(CO|AND)\b/g, (w) => w[0] + w.slice(1).toLowerCase()) : t; };
const titleTown = (s: string) => String(s || '').trim().toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase())
  .replace(/\b(On|Upon|Under|In|By|The|Le)\b(?!$)/g, (w) => w.toLowerCase());

/** Rough drive time from Hixon: straight-line miles × 2.5 minutes, to the nearest 5. Blank beyond 12 miles. */
export function nearbyLine(miles: any): string {
  const m = Number(miles);
  if (miles === null || miles === undefined || miles === '' || !Number.isFinite(m) || m > 12) return '';
  const mins = Math.max(10, Math.round((m * 2.5) / 5) * 5);
  return `I'm about ${mins} minutes away in Hixon.`;
}

export function ceCheckLink(base: string) {
  return `${String(base || 'https://portal.netevo.co.uk').replace(/\/$/, '')}/cyber-essentials-check`;
}

/** Merge fields for a prospect email. `opening_line` is Spec 7's approved personal line (blank until approved). */
export function prospectVars(client: any, base: string): Record<string, string> {
  const first = String(client?.first_name || '').trim();
  return {
    greeting: first ? `Hi ${tidy(first)}` : 'Hello',
    company: tidy(client?.company_name) || 'your firm',
    town: titleTown(client?.city) || 'Staffordshire',
    nearby_line: nearbyLine(client?.distance_miles),
    // Only a line Neil approved; a draft (or none) leaves it blank and its empty paragraph is dropped.
    opening_line: client?.opening_line_status === 'approved' ? String(client?.opening_line || '').trim() : '',
    ce_check_link: ceCheckLink(base),
  };
}

export const SAMPLE_PROSPECT = { first_name: 'Sam', company_name: 'EXAMPLE ACCOUNTANTS LTD', city: 'STONE', distance_miles: 4 };

/** Paragraphs left empty by a blank merge field (an opening line not yet written) are dropped. */
export const dropEmptyParagraphs = (html: string) => String(html || '').replace(/<p\b[^>]*>(\s|&nbsp;|<br\s*\/?>)*<\/p>\s*/gi, '');

/** Sign-off, Netevo's details, and why they're getting it (PECR: business contact, with a way out). */
export function prospectFooter(OUR: any, signatureHtml: string, unsubLink: string) {
  const name = OUR?.company_trading_name || OUR?.company_name || 'Netevo';
  const legal = OUR?.company_name && OUR.company_name !== name ? `${name} is a trading name of ${OUR.company_name}. ` : '';
  const reg = OUR?.company_reg_number ? `Registered in England and Wales, company number ${OUR.company_reg_number}. ` : '';
  const addr = OUR?.address_one_line ? `${OUR.address_one_line}.` : 'Hixon, Stafford.';
  return `<div style="margin-top:28px">${signatureHtml}</div>`
    + `<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0 12px">`
    + `<p style="font-size:12px;color:#6b7280;line-height:1.5">${esc(legal + reg)}${esc(name)}, ${esc(addr)}</p>`
    + `<p style="font-size:12px;color:#6b7280;line-height:1.5">I'm writing to you at work because your firm looks like one we could help. `
    + `If you'd rather not hear from us, <a href="${unsubLink}" style="color:#6b7280">click here</a> and I won't email again.</p>`;
}
