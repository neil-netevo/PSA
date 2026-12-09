// Service promotions: a short "how we can help" paragraph added to marketing campaign emails,
// just above the signature. They take turns: each client gets the one they've seen least
// recently, so the same reader doesn't see the same offer twice in a row. A promo can be for
// everyone, business clients only or home clients only. Managed on Campaigns → Promotions.
import { emailButtons, publicFileUrls } from './campaign.ts';
import { clientKind } from './sendTimes.ts';

/**
 * Takes off an old-style sign-off at the end ("Kind regards, The Netevo Team"): the email
 * signature now signs every campaign email.
 */
export function stripSignOff(html: string): string {
  let s = String(html || '').replace(/\s+$/, '');
  for (let i = 0; i < 2; i++) {
    const m = s.match(/<p\b[^>]*>((?:(?!<p\b)[\s\S])*?)<\/p>$/i);
    if (!m) break;
    const text = m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
    // "Kind regards, / The Netevo Team" (optionally a phone or web line after), or any short
    // greeting ending in a comma followed by "The … Team".
    if (!/^[^\n.?]{0,45},?\s*\n\s*(?:the\s+)?(?:\{\{\s*our_company\s*\}\}|[^\n]{1,40}?)\s*team\b[^\n]*(?:\n[^\n]{0,120})?$/i.test(text)) break;
    s = s.slice(0, m.index).replace(/\s+$/, '');
  }
  return s;
}

const esc = (s: string) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The promo as an email block, with its picture beside the text, as a banner on top, or behind
 * the text. Side pictures stack above the text on phones; Outlook on Windows gets fixed columns,
 * and for a background picture it shows the dark fallback colour (the text stays readable).
 */
export function promoHtml(p: any, fill: (s: string) => string = (s) => s): string {
  if (!p) return '';
  const layout = p.image_url && ['side', 'top', 'background'].includes(p.image_layout) ? p.image_layout : 'none';
  const img = esc(publicFileUrls(p.image_url || ''));
  const alt = esc(p.image_alt || p.headline || p.name || '');
  const dark = layout === 'background';
  const ink = dark ? '#ffffff' : '#1f2937';
  const head = p.headline ? `<p style="margin:0 0 8px;font-size:18px;line-height:1.3;font-weight:700;color:${dark ? '#ffffff' : '#0F1A2A'}">${esc(fill(p.headline))}</p>` : '';
  const btn = p.button_label && p.button_url
    ? emailButtons([{ label: fill(p.button_label), url: fill(p.button_url), color: dark ? '#ffffff' : '#3E70B7' }]).replace('margin:24px 0', 'margin:14px 0 2px;text-align:left')
    : '';
  const text = `${head}<div style="color:${ink}">${fill(p.body_html)}</div>${btn}`;
  const font = `font-family:'Segoe UI',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:${ink}`;

  if (layout === 'background') {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0;border-collapse:separate">`
      + `<tr><td background="${img}" bgcolor="#1E3A6E" valign="middle" style="background-color:#1E3A6E;background-image:url('${img}');background-size:cover;background-position:center;border-radius:10px">`
      + `<div style="background-color:rgba(15,26,42,0.62);border-radius:10px;padding:28px 24px;${font}">${text}</div>`
      + `</td></tr></table>`;
  }
  const panel = `margin:28px 0 0;background:#F1F5FB;border-left:4px solid #3E70B7;border-radius:8px;${font}`;
  if (layout === 'top') {
    return `<div style="${panel};border-left:none;overflow:hidden">`
      + `<img src="${img}" alt="${alt}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:8px 8px 0 0">`
      + `<div style="padding:18px 20px">${text}</div></div>`;
  }
  if (layout === 'side') {
    const right = p.image_side !== 'left';
    const pic = `<!--[if mso]><td width="200" valign="top" style="width:200px"><![endif]-->`
      + `<div style="display:inline-block;vertical-align:top;width:100%;max-width:200px;padding:16px ${right ? '16px 16px 0' : '0 16px 16px'}">`
      + `<img src="${img}" alt="${alt}" width="200" style="display:block;width:100%;max-width:200px;height:auto;border:0;border-radius:8px"></div>`
      + `<!--[if mso]></td><![endif]-->`;
    const words = `<!--[if mso]><td width="340" valign="top" style="width:340px"><![endif]-->`
      + `<div style="display:inline-block;vertical-align:top;width:100%;max-width:340px;padding:16px 18px">${text}</div>`
      + `<!--[if mso]></td><![endif]-->`;
    // In the HTML the picture comes first so it sits on top when the columns stack on a phone.
    const cols = right
      ? `<div dir="rtl" style="font-size:0;text-align:left">${pic.replace('<div style="', '<div dir="ltr" style="')}${words.replace('<div style="', '<div dir="ltr" style="font-size:15px;')}</div>`
      : `<div style="font-size:0;text-align:left">${pic}${words.replace('<div style="', '<div style="font-size:15px;')}</div>`;
    return `<div style="${panel};padding:0">`
      + `<!--[if mso]><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${right ? ' dir="rtl"' : ''}><tr><![endif]-->`
      + cols + `<!--[if mso]></tr></table><![endif]--></div>`;
  }
  return `<div style="${panel};padding:18px 20px">${text}</div>`;
}

/** Promos this client may see, in the order they'd be picked. */
async function candidates(sr: any, client: any | null) {
  const all = await sr.entities.CampaignPromo.filter({ is_active: true }, 'sort_order', 200).catch(() => []);
  const kind = client ? clientKind(client) : null;
  return all.filter((p: any) => p.body_html && (!p.audience || p.audience === 'all' || !kind || p.audience === kind));
}

/**
 * The promo for this client: one they haven't been shown yet, else the one shown to them
 * longest ago. Ties go to the promo used least overall, then the list order. With no client
 * (a test send), the one used least recently overall.
 */
export async function pickPromo(sr: any, client: any | null): Promise<any | null> {
  const list = await candidates(sr, client);
  if (!list.length) return null;
  const overall = (a: any, b: any) => (a.last_used_at || '').localeCompare(b.last_used_at || '') || (a.use_count || 0) - (b.use_count || 0) || (a.sort_order || 0) - (b.sort_order || 0);
  if (!client) return [...list].sort(overall)[0];
  const seen = new Map<string, string>();   // promo → when this client last saw it
  const prior = await sr.entities.CampaignSend.filter({ client_id: client.id, promo_id: { $in: list.map((p: any) => p.id) } }, '-created_date', 200).catch(() => []);
  for (const s of prior) if (s.promo_id && !seen.has(s.promo_id)) seen.set(s.promo_id, s.created_date || s.sent_at || '');
  return [...list].sort((a, b) => (seen.get(a.id) || '').localeCompare(seen.get(b.id) || '') || overall(a, b))[0];
}

/** Count it as shown. */
export async function markPromoUsed(sr: any, promo: any) {
  if (!promo?.id) return;
  await sr.entities.CampaignPromo.update(promo.id, { use_count: (promo.use_count || 0) + 1, last_used_at: new Date().toISOString() }).catch(() => {});
}
