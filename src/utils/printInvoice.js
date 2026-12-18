import { showsVat } from "@/lib/vat";
import { companyFor, companyHeaderHtml } from "@/lib/company";
import { escapeHtml } from "@/lib/escapeHtml";
import { formatDate } from "@/lib/utils";
import { itemPrice, itemQty, fmtQty, itemDiscountPct, discountedLineTotal, invoiceDiscount } from "@/utils/invoiceItem";

/** Opens the invoice in a new window laid out for printing, and starts the print dialog. */
export async function printInvoice(inv, client) {
  const w = window.open("", "_blank");   // open first so the pop-up isn't blocked
  const co = await companyFor(inv);
  const e = escapeHtml;
  w.document.write(`<html><head><title>Invoice ${inv.invoice_number}</title>
    <style>body{font-family:Arial,sans-serif;padding:40px;color:#333;position:relative}table{width:100%;border-collapse:collapse}th,td{padding:8px;text-align:left;border-bottom:1px solid #ddd}th{background:#f5f5f5}.total{font-size:18px;font-weight:bold}.desc-note{font-size:12px;color:#666;margin-top:4px}.company-info{font-size:12px;color:#666;line-height:1.4}.paid-stamp{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-45deg);font-size:120px;font-weight:bold;color:rgba(0,128,0,0.15);z-index:-1;white-space:nowrap;pointer-events:none}</style>
  </head><body>${inv.status === "Paid" ? '<div class="paid-stamp">PAID</div>' : ''}
    <div style="display:flex;justify-content:space-between;align-items:start;margin-bottom:30px">
      <div style="flex:1">${co.company_logo_url ? `<img src="${e(co.company_logo_url)}" style="height:60px;margin-bottom:10px"/>` : ""}
      <div class="company-info">${companyHeaderHtml(co)}</div></div>
      <div style="text-align:right"><h1 style="margin:0;color:#2563eb">INVOICE</h1><h2 style="margin:5px 0;color:#2563eb">#${inv.invoice_number}</h2><p style="margin:5px 0">Date: ${formatDate(inv.invoice_date)}</p><p style="margin:5px 0">Due: ${formatDate(inv.due_date)}</p>${inv.client_po_ref ? `<p style="margin:5px 0"><strong>PO Ref:</strong> ${inv.client_po_ref}</p>` : ""}</div>
    </div>
    <div style="margin-bottom:20px;border-top:2px solid #333;padding-top:15px"><strong>Bill To:</strong><br>${client?.company_name || ""}<br>${client?.address_line1 || ""}<br>${client?.city || ""} ${client?.postcode || ""}</div>
    <table><tr><th>Description</th><th>Qty</th><th>Price</th>${showsVat(inv) ? "<th>VAT%</th>" : ""}<th>Total</th></tr>
      ${(inv.items || []).map(item => {
        const fullDesc = item.name || item.description || "";
        return `<tr><td>${fullDesc}${item.notes ? `<div class="desc-note">${item.notes}</div>` : ""}${itemDiscountPct(item) > 0 ? `<div class="desc-note" style="color:#b91c1c">Less ${itemDiscountPct(item)}% discount (−£${(itemPrice(item) * itemQty(item) - discountedLineTotal(item)).toFixed(2)})</div>` : ""}</td><td>${fmtQty(itemQty(item))}</td><td>£${itemPrice(item).toFixed(2)}</td>${showsVat(inv) ? `<td>${item.vat_rate ?? 20}%</td>` : ""}<td>£${discountedLineTotal(item).toFixed(2)}</td></tr>`;
      }).join("")}
    </table>
    <div style="text-align:right;margin-top:20px">
      ${(() => { const d = invoiceDiscount(inv); return d.amount > 0 ? `<p>Subtotal: £${d.before.toFixed(2)}</p><p style="color:#b91c1c">Discount${d.pct > 0 ? ` (${d.pct}%)` : ""}: −£${d.amount.toFixed(2)}</p><p>Net: £${(inv.subtotal || 0).toFixed(2)}</p>` : `<p>Subtotal: £${(inv.subtotal || 0).toFixed(2)}</p>`; })()}
      ${showsVat(inv) ? `<p>VAT: £${(inv.vat_amount || 0).toFixed(2)}</p>` : ""}
      <p class="total">Total: £${(inv.total || 0).toFixed(2)}</p>
      ${inv.amount_paid ? `<p>Paid: £${inv.amount_paid.toFixed(2)}</p><p>Balance: £${((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</p>` : ""}
    </div>
    ${inv.notes ? `<div style="margin-top:30px;padding-top:20px;border-top:1px solid #ddd"><p><strong>Notes:</strong> ${inv.notes}</p></div>` : ""}
    <div style="margin-top:40px;padding-top:20px;border-top:2px solid #333;font-size:11px;line-height:1.6;color:#333">
      <p style="margin:0 0 10px 0"><strong>DISCLAIMER:</strong><br>${co.invoice_disclaimer || "Cleared payment for all hardware is required prior to the placement of any orders."}</p>
      ${(co.bank_name || co.bank_account_number || co.payment_link) ? `<p style="margin:0 0 10px 0"><strong>PAYMENT DETAILS:</strong><br>
      ${co.bank_name ? `Bank Name: ${e(co.bank_name)}<br>` : ""}
      ${co.bank_account_name ? `Account Name: ${e(co.bank_account_name)}<br>` : ""}
      ${co.bank_account_number ? `Account Number: ${e(co.bank_account_number)}<br>` : ""}
      ${co.bank_sort_code ? `Sort Code: ${e(co.bank_sort_code)}<br>` : ""}
      ${co.bank_swift_bic ? `SWIFTBIC: ${e(co.bank_swift_bic)}<br>` : ""}
      ${co.bank_iban ? `IBAN: ${e(co.bank_iban)}<br>` : ""}
      ${co.bank_account_name ? `<br>Cheques made payable to ${e(co.bank_account_name)}<br>` : ""}
      ${co.payment_link ? `or by Direct Debit using GoCardless service click on the link below to setup<br>
      <a href="${e(co.payment_link)}" style="color:#2563eb">${e(co.payment_link)}</a><br>
      You will then set up a direct debit agreement whereby we invoice via GoCardless then if you are happy with the invoice you agree to pay.` : ""}</p>` : ""}
      <p style="margin:0 0 10px 0"><strong>Queries or Corrections:</strong><br>
      ${co.invoice_queries_text || `Any queries or questions to be raised within 5 days of invoice - ${e(co.company_email)}<br>
      All goods remain the property of ${e(co.company_name)} until payment has been received in full`}</p>
    </div>
  </body></html>`);
  w.document.close(); w.print();
}
