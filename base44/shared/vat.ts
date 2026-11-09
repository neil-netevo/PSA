// VAT for backend functions — same rules as src/lib/vat.js. VAT is only charged when the
// company issuing the document is VAT registered (Settings → Company → VAT) and the
// document is dated on or after the registration date.
import { companyFor, documentDate } from './company.ts';

export type Vat = { on: boolean; rate: number };

export function vatFromCompany(co: any, doc?: any): Vat {
  if (!co?.vat_registered) return { on: false, rate: 0 };
  const from = String(co.company_vat_from || '').slice(0, 10);
  const d = String(documentDate(doc) || new Date().toISOString()).slice(0, 10);
  if (from && d < from) return { on: false, rate: 0 };
  return { on: true, rate: co.vat_rate || 20 };
}

export async function vatFor(base44: any, doc?: any): Promise<Vat> {
  return vatFromCompany(await companyFor(base44, doc), doc);
}

export function lineRate(itemRate: any, vat: Vat): number {
  if (!vat.on) return 0;
  const r = parseFloat(itemRate);
  return Number.isFinite(r) ? r : vat.rate;
}

/** Rate used to gross up a product's prices (its own rate; 0 for non-taxable items). */
export function productRate(p: any): number {
  if (p?.taxable === false) return 0;
  const r = parseFloat(p?.vat_rate);
  return Number.isFinite(r) ? r : 20;
}

/** What a supplier's ex-VAT trade price really costs: unchanged when VAT registered (the VAT
 *  is reclaimed), plus the VAT when not (it can't be reclaimed). */
export function supplierCost(tradeExVat: number, rate: number, vat: Vat): number {
  const n = Number(tradeExVat) || 0;
  return vat.on ? n : Math.round(n * (1 + (Number(rate) || 0) / 100) * 100) / 100;
}
