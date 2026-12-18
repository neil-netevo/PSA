// Invoice line items are stored two ways: { price, qty } (invoice form) and
// { unit_price, quantity } (ticket parts / payments / managed services).
// Read both so every invoice view and PDF shows the real unit price.
export const itemPrice = (item) => {
  const p = Number(item?.price);
  if (Number.isFinite(p) && p !== 0) return p;
  return Number(item?.unit_price) || (Number.isFinite(p) ? p : 0);
};
export const itemQty = (item) => roundQty(item?.qty ?? item?.quantity) || 1;

// Quantities may have up to 2 decimal places (1.5 days of callout).
// roundQty: number rounded to 2 dp. fmtQty: display without trailing zeros (1.5, 2).
export const roundQty = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const fmtQty = (v) => String(roundQty(v));
// Parse a quantity input: "" stays "" while the user is typing, anything else → number to 2 dp.
export const parseQtyInput = (v) => (v === "" || v == null ? "" : roundQty(v));
// Line total = qty × unit price, rounded to pennies.
export const lineTotal = (price, qty) => Math.round((Number(price) || 0) * (Number(qty) || 0) * 100) / 100;

// Line discount (discount_percent) and the line total after it, as the invoice form works it out.
export const itemDiscountPct = (item) => Math.max(0, Math.min(100, Number(item?.discount_percent) || 0));
export const discountedLineTotal = (item) => Math.round(itemPrice(item) * itemQty(item) * (1 - itemDiscountPct(item) / 100) * 100) / 100;
/** Invoice-level discount: { pct, amount, before } where before is the sum of lines (after line discounts). */
export const invoiceDiscount = (inv) => {
  const before = Math.round((inv?.items || []).reduce((s, i) => s + discountedLineTotal(i), 0) * 100) / 100;
  const pct = Number(inv?.invoice_discount_percent) || 0;
  const amount = pct > 0 ? Math.round(before * pct / 100 * 100) / 100 : Math.round((Number(inv?.invoice_discount_amount) || 0) * 100) / 100;
  return { pct, amount: Math.min(amount, before), before };
};
