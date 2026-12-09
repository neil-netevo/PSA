// Company details for documents, emails and screens.
//
// Everything new uses Settings → Company (AppSetting, category "company").
// Documents dated before the brand cutover (default 1 Nov 2026) were issued by
// ClickIT Group Ltd, so reprints of those use the frozen "company_legacy" profile.
// Never hard-code company details elsewhere — use these helpers.

import { base44 } from "@/api/base44Client";
import { escapeHtml } from "@/lib/escapeHtml";
import { useEffect, useState } from "react";

export const DEFAULT_CUTOVER = "2026-11-01";

/** Used only where a Settings field is empty. */
export const CURRENT_DEFAULTS = {
  company_name: "Netevo",
  company_trading_name: "Netevo",
  company_tagline: "IT Support. Simply done.",
  company_phone: "07508 396656",
  company_email: "contact@netevo.co.uk",
  company_support_email: "support@netevo.co.uk",
  company_sales_email: "contact@netevo.co.uk",
  company_website: "www.netevo.co.uk",
  company_logo_url: "",
};

/** ClickIT Group Ltd, as printed on documents before the cutover. */
export const LEGACY_DEFAULTS = {
  company_name: "Click IT Group Ltd",
  company_trading_name: "ClickIT",
  company_address: "11 Brook Square\nRugeley\nStaffs",
  company_postcode: "WS15 2DU",
  company_phone: "01889 579990",
  company_email: "contact@clickitgroup.co.uk",
  company_support_email: "support@clickitgroup.co.uk",
  company_sales_email: "sales@clickitservice.co.uk",
  company_website: "www.clickitgroup.co.uk",
  company_reg_number: "13934056",
  company_vat_number: "GB314337722",
  company_vat_registered: "true",
  company_vat_rate: "20",
  company_logo_url: "https://portal.netevo.co.uk/files/public/legacyclickitlogo/clickit-logo.png",
  bank_name: "Barclays Bank",
  bank_account_name: "Click IT Group Ltd",
  bank_account_number: "23904121",
  bank_sort_code: "20-84-13",
  bank_swift_bic: "BUKBGB22",
  bank_iban: "GB48 BUKB 2084 1323 9041 21",
  payment_link: "https://pay.gocardless.com/AL000052Y2Q9E7",
};

const nonEmpty = (rows) => {
  const m = {};
  for (const r of rows || []) if (r?.key && r.value !== undefined && r.value !== null && String(r.value).trim() !== "") m[r.key] = r.value;
  return m;
};

function finish(p) {
  const co = { ...p };
  co.company_trading_name = co.company_trading_name || co.company_name;
  // VAT: only charged when the company is VAT registered (Settings → Company → VAT).
  co.vat_registered = String(co.company_vat_registered || '').toLowerCase() === 'true';
  co.vat_rate = co.vat_registered ? (parseFloat(co.company_vat_rate) || 20) : 0;
  co.company_support_email = co.company_support_email || co.company_email;
  co.company_sales_email = co.company_sales_email || co.company_email;
  // One-line address, with the postcode added if it isn't already in the address.
  const lines = String(co.company_address || "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (co.company_postcode && !lines.join(" ").includes(co.company_postcode)) lines.push(co.company_postcode);
  co.address_lines = lines;
  co.address_one_line = lines.join(", ");
  co.website_url = co.company_website ? (/^https?:/i.test(co.company_website) ? co.company_website : `https://${co.company_website}`) : "";
  return co;
}

let profilesPromise = null;

async function fetchProfiles() {
  // The backend function works for signed-in staff and for public pages alike.
  try {
    const res = await base44.functions.invoke("getCompanyProfiles", {});
    const d = res?.data ?? res;
    if (d?.current) return { current: finish(d.current), legacy: finish(d.legacy || LEGACY_DEFAULTS), cutover: d.cutover || DEFAULT_CUTOVER };
  } catch { /* fall back to reading the settings directly */ }
  const [cur, leg] = await Promise.all([
    base44.entities.AppSetting.filter({ category: "company" }).catch(() => []),
    base44.entities.AppSetting.filter({ category: "company_legacy" }).catch(() => []),
  ]);
  const c = nonEmpty(cur);
  return {
    current: finish({ ...CURRENT_DEFAULTS, ...c }),
    legacy: finish({ ...LEGACY_DEFAULTS, ...nonEmpty(leg) }),
    cutover: String(c.brand_cutover_date || DEFAULT_CUTOVER).slice(0, 10),
  };
}

/** Loads both profiles once per page load (call clearCompanyCache() after saving settings). */
let loaded = null;

export function loadCompanyProfiles() {
  if (!profilesPromise) {
    profilesPromise = fetchProfiles()
      .then((p) => { loaded = p; return p; })
      .catch((e) => { profilesPromise = null; throw e; });
  }
  return profilesPromise;
}

/**
 * For code that can't wait (synchronous HTML builders). The app loads the profiles when it
 * starts (AppLayout), so this is normally the real data; until then it returns the defaults.
 */
export function companyForSync(doc) {
  const p = loaded || {
    current: finish(CURRENT_DEFAULTS), legacy: finish(LEGACY_DEFAULTS), cutover: DEFAULT_CUTOVER,
  };
  return pickCompany(p, doc);
}

export function clearCompanyCache() { profilesPromise = null; loadCompanyProfiles().catch(() => {}); }

/** The date a document was issued: invoice/quote date, else when it was created. */
export function documentDate(doc) {
  if (!doc) return null;
  return doc.invoice_date || doc.quote_date || doc.issue_date || doc.sale_date || doc.created_date || null;
}

/**
 * Which company issued a document: its "Issued by" if set, else by date (ClickIT before the
 * cutover). Pass "clickit" or "netevo" to choose one directly (e.g. for a statement).
 */
export function companyKey(doc, cutover = (loaded?.cutover || DEFAULT_CUTOVER)) {
  if (doc === "clickit" || doc === "netevo") return doc;
  if (doc?.issuing_company === "clickit" || doc?.issuing_company === "netevo") return doc.issuing_company;
  const d = documentDate(doc);
  return d && String(d).slice(0, 10) < cutover ? "clickit" : "netevo";
}

export const COMPANY_LABELS = { clickit: "ClickIT", netevo: "Netevo" };

export function pickCompany(profiles, doc) {
  return companyKey(doc, profiles.cutover) === "clickit" ? profiles.legacy : profiles.current;
}

/** Company details for a document (or the current company when no document is given). */
export async function companyFor(doc) {
  return pickCompany(await loadCompanyProfiles(), doc);
}

export async function currentCompany() {
  return (await loadCompanyProfiles()).current;
}

/** Header block for printed documents: name, address, phone/email, reg and VAT. */
export function companyHeaderHtml(co, { regVat = true } = {}) {
  const e = escapeHtml;
  return [
    `<strong>${e(co.company_name)}</strong>`,
    ...co.address_lines.map(e),
    [co.company_phone, co.company_email].filter(Boolean).map(e).join(" · "),
    co.company_website ? e(co.company_website) : "",
    regVat && co.company_reg_number ? `REG No. ${e(co.company_reg_number)}` : "",
    regVat && co.vat_registered && co.company_vat_number ? `VAT No. ${e(co.company_vat_number)}` : "",
  ].filter(Boolean).join("<br>");
}

/** "Name · address · phone" for small print lines. */
export function companyLine(co) {
  return [co.company_name, co.address_one_line, co.company_phone].filter(Boolean).join(" · ");
}

const BLANK = finish({});

/** React hook: company details for a document (or the current company). */
export function useCompany(doc) {
  const key = typeof doc === "string" ? doc : `${doc?.issuing_company || ""}|${documentDate(doc) || ""}`;
  const [co, setCo] = useState(BLANK);
  useEffect(() => {
    let live = true;
    companyFor(doc).then((c) => { if (live) setCo(c); }).catch(() => {});
    return () => { live = false; };
  }, [key]);
  return co;
}
