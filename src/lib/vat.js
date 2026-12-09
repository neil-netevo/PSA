// VAT, in one place. Netevo isn't VAT registered, so by default nothing adds VAT and
// no "VAT" wording is shown. Turn it on in Settings → Company → VAT (with the rate and
// the date registration starts) and every invoice, quote, product and receipt dated from
// then on charges it again. Documents from before the brand cutover use the previous
// company's VAT settings (ClickIT was registered), so old documents reprint unchanged.
//
//   const vat = useVat(doc)      → { on, rate }   (React; doc optional = "a new document")
//   vatFor(doc)                  → { on, rate }   (synchronous; profiles load at app start)
//   lineRate(item.vat_rate, vat) → the rate for one line (0 when VAT is off)
//   gross(net, rate) / net(gross, rate)
//   incVat(vat) → " (inc. VAT)" or ""   exVat(vat) → " (ex. VAT)" or ""

import { useEffect, useState } from "react";
import { companyFor, companyForSync, documentDate } from "@/lib/company";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function fromCompany(co, doc) {
  if (!co?.vat_registered) return { on: false, rate: 0 };
  const from = String(co.company_vat_from || "").slice(0, 10);
  const d = String(documentDate(doc) || new Date().toISOString()).slice(0, 10);
  if (from && d < from) return { on: false, rate: 0 };
  return { on: true, rate: co.vat_rate || 20 };
}

export function vatFor(doc) {
  return fromCompany(companyForSync(doc), doc);
}

export async function vatForAsync(doc) {
  return fromCompany(await companyFor(doc), doc);
}

export function useVat(doc) {
  const key = `${doc?.issuing_company || ""}|${documentDate(doc) || ""}`;
  const [vat, setVat] = useState(() => vatFor(doc));
  useEffect(() => {
    let live = true;
    vatForAsync(doc).then((v) => { if (live) setVat((p) => (p.on === v.on && p.rate === v.rate ? p : v)); }).catch(() => {});
    return () => { live = false; };
  }, [key]);
  return vat;
}

/** VAT rate for one line: the line's own rate when VAT is on (e.g. 0% items), else 0. */
export function lineRate(itemRate, vat) {
  if (!vat?.on) return 0;
  const r = parseFloat(itemRate);
  return Number.isFinite(r) ? r : vat.rate;
}

export const gross = (netValue, rate) => round2((Number(netValue) || 0) * (1 + (Number(rate) || 0) / 100));
export const net = (grossValue, rate) => round2((Number(grossValue) || 0) / (1 + (Number(rate) || 0) / 100));

export const incVat = (vat) => (vat?.on ? " (inc. VAT)" : "");
export const exVat = (vat) => (vat?.on ? " (ex. VAT)" : "");

/** The VAT rate for a quote (0 when VAT doesn't apply to it). */
export const quoteRate = (quote, vat) => (vat?.on ? (quote?.vat_rate ?? vat.rate) : 0);

/** Gross (customer-facing) amount for a quote line or section: the stored inc-VAT figure when
 *  VAT applies, otherwise the plain ex-VAT amount. */
export function quoteGross(exAmount, storedInc, vat, quote) {
  const ex = Number(exAmount) || 0;
  if (!vat?.on) return ex;
  return Number(storedInc) || ex * (1 + quoteRate(quote, vat) / 100);
}

/** Whether a saved invoice/receipt should show VAT columns: VAT applied to its date, or it
 *  was actually charged (older documents keep showing what they charged). */
export function showsVat(doc) {
  return vatFor(doc).on || Number(doc?.vat_amount) > 0;
}

/** What a supplier's ex-VAT trade price really costs: unchanged when VAT registered (the VAT
 *  is reclaimed), plus the VAT when not. Same rule as base44/shared/vat.ts. */
export function supplierCost(tradeExVat, rate, vat) {
  const n = Number(tradeExVat) || 0;
  return vat?.on ? n : Math.round(n * (1 + (Number(rate) || 0) / 100) * 100) / 100;
}
