// Company details for backend functions (emails, SMS, PDFs, reports).
// Same rules as src/lib/company.js: Settings → Company for everything new; the
// "company_legacy" profile (ClickIT Group Ltd) for documents dated before the cutover.

export const DEFAULT_CUTOVER = '2026-11-01';

export const CURRENT_DEFAULTS: Record<string, string> = {
  company_name: 'Netevo',
  company_trading_name: 'Netevo',
  company_tagline: 'IT Support. Simply done.',
  company_phone: '07508 396656',
  company_email: 'contact@netevo.co.uk',
  company_support_email: 'support@netevo.co.uk',
  company_sales_email: 'contact@netevo.co.uk',
  company_website: 'www.netevo.co.uk',
};

export const LEGACY_DEFAULTS: Record<string, string> = {
  company_name: 'Click IT Group Ltd',
  company_trading_name: 'ClickIT',
  company_address: '11 Brook Square\nRugeley\nStaffs',
  company_postcode: 'WS15 2DU',
  company_phone: '01889 579990',
  company_email: 'contact@clickitgroup.co.uk',
  company_support_email: 'support@clickitgroup.co.uk',
  company_sales_email: 'sales@clickitservice.co.uk',
  company_website: 'www.clickitgroup.co.uk',
  company_reg_number: '13934056',
  company_vat_number: 'GB314337722',
  company_vat_registered: 'true',
  company_vat_rate: '20',
  company_logo_url: 'https://portal.netevo.co.uk/files/public/legacyclickitlogo/clickit-logo.png',
  bank_name: 'Barclays Bank',
  bank_account_name: 'Click IT Group Ltd',
  bank_account_number: '23904121',
  bank_sort_code: '20-84-13',
  bank_swift_bic: 'BUKBGB22',
  bank_iban: 'GB48 BUKB 2084 1323 9041 21',
  payment_link: 'https://pay.gocardless.com/AL000052Y2Q9E7',
};

export type Company = Record<string, any> & {
  company_name: string; company_trading_name: string; company_support_email: string;
  company_sales_email: string; address_lines: string[]; address_one_line: string; website_url: string;
};

const nonEmpty = (rows: any[]) => {
  const m: Record<string, any> = {};
  for (const r of rows || []) if (r?.key && r.value !== undefined && r.value !== null && String(r.value).trim() !== '') m[r.key] = r.value;
  return m;
};

function finish(p: Record<string, any>): Company {
  const co: any = { ...p };
  co.company_trading_name = co.company_trading_name || co.company_name;
  // VAT: only charged when the company is VAT registered (Settings → Company → VAT).
  co.vat_registered = String(co.company_vat_registered || '').toLowerCase() === 'true';
  co.vat_rate = co.vat_registered ? (parseFloat(co.company_vat_rate) || 20) : 0;
  co.company_support_email = co.company_support_email || co.company_email;
  co.company_sales_email = co.company_sales_email || co.company_email;
  const lines = String(co.company_address || '').split('\n').map((s: string) => s.trim()).filter(Boolean);
  if (co.company_postcode && !lines.join(' ').includes(co.company_postcode)) lines.push(co.company_postcode);
  co.address_lines = lines;
  co.address_one_line = lines.join(', ');
  co.website_url = co.company_website ? (/^https?:/i.test(co.company_website) ? co.company_website : `https://${co.company_website}`) : '';
  return co;
}

export async function loadCompanyProfiles(base44: any) {
  const sr = base44.asServiceRole ?? base44;
  const [cur, leg] = await Promise.all([
    sr.entities.AppSetting.filter({ category: 'company' }).catch(() => []),
    sr.entities.AppSetting.filter({ category: 'company_legacy' }).catch(() => []),
  ]);
  const c = nonEmpty(cur);
  return {
    current: finish({ ...CURRENT_DEFAULTS, ...c }),
    legacy: finish({ ...LEGACY_DEFAULTS, ...nonEmpty(leg) }),
    cutover: String(c.brand_cutover_date || DEFAULT_CUTOVER).slice(0, 10),
  };
}

export function documentDate(doc: any): string | null {
  if (!doc) return null;
  return doc.invoice_date || doc.quote_date || doc.issue_date || doc.sale_date || doc.created_date || null;
}

/**
 * Which company issued a document: its "Issued by" if set, else by date (ClickIT before the
 * cutover). Pass 'clickit' or 'netevo' to choose one directly (e.g. for a statement).
 */
export function companyKey(doc: any, cutover: string): 'clickit' | 'netevo' {
  if (doc === 'clickit' || doc === 'netevo') return doc;
  if (doc?.issuing_company === 'clickit' || doc?.issuing_company === 'netevo') return doc.issuing_company;
  const d = documentDate(doc);
  return d && String(d).slice(0, 10) < cutover ? 'clickit' : 'netevo';
}

export function pickCompany(p: Awaited<ReturnType<typeof loadCompanyProfiles>>, doc?: any): Company {
  return companyKey(doc, p.cutover) === 'clickit' ? p.legacy : p.current;
}

/** Company details for a document, or the current company when doc is omitted. */
export async function companyFor(base44: any, doc?: any): Promise<Company> {
  return pickCompany(await loadCompanyProfiles(base44), doc);
}

/** "Name · address · phone" for email footers. */
export function companyLine(co: Company): string {
  return [co.company_name, co.address_one_line, co.company_phone].filter(Boolean).join(' · ');
}

export function companyFrom(co: Company, email?: string | null): string {
  const addr = email || Deno.env.get('RESEND_FROM_EMAIL') || co.company_email;
  // RESEND_FROM_EMAIL may already be "Name <addr>".
  if (/<.+>/.test(addr)) return addr.replace(/^[^<]*</, `${co.company_trading_name} <`);
  return `${co.company_trading_name} <${addr}>`;
}
