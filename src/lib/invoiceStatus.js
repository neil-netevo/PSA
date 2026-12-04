/** Invoice status rules for "what is still owed". Same rules as base44/shared/invoiceStatus.ts.
 *  Statuses are compared loosely because stored data spells them several ways
 *  ("Write-Off", "Write-off", "Writeoff", "Written off", "Canceled"). */

export const invoiceStatusKey = (status) => String(status || "").toLowerCase().replace(/[^a-z]/g, "");

export const isPaidStatus = (status) => invoiceStatusKey(status) === "paid";
export const isCancelledStatus = (status) => ["cancelled", "canceled"].includes(invoiceStatusKey(status));
export const isWriteOffStatus = (status) => ["writeoff", "writtenoff"].includes(invoiceStatusKey(status));
export const isDraftStatus = (status) => invoiceStatusKey(status) === "draft";

/** Cancelled or written off: the invoice no longer counts at all. */
export const isVoidInvoice = (inv) => isCancelledStatus(inv?.status) || isWriteOffStatus(inv?.status);

/** Paid, cancelled or written off: nothing can be outstanding on it. */
export const isClosedInvoice = (inv) => isPaidStatus(inv?.status) || isVoidInvoice(inv);

/** Amount still owed on an invoice, in pounds; 0 for paid, cancelled and written-off invoices. */
export const invoiceOutstanding = (inv) => {
  if (!inv || isClosedInvoice(inv)) return 0;
  const owed = Math.round(((Number(inv.total) || 0) - (Number(inv.amount_paid) || 0)) * 100) / 100;
  return owed > 0 ? owed : 0;
};
