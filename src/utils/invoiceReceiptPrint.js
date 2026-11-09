/**
 * Generates and prints a payment receipt for a paid/partial invoice.
 * Matches the thermal receipt style used by EPOS.
 */
import { printWithSettings } from "@/utils/printWithSettings";
import { showsVat } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { companyFor } from "@/lib/company";

async function loadCompanySettings() {
  try {
    const settings = await base44.entities.AppSetting.filter({ category: "company" });
    const map = {};
    settings.forEach(s => { map[s.key] = s.value; });
    return map;
  } catch {
    return {};
  }
}

export async function printInvoiceReceipt(invoice, client) {
  const co = await companyFor(invoice);

  const companyName = co.company_name || "";
  const companyPhone = co.company_phone || "";
  const companyAddress = (co.company_address || "").replace(/\n/g, ", ");
  const withVat = showsVat(invoice);
  const companyTaxId = withVat && co.vat_registered ? (co.company_vat_number || "") : "";

  const payments = invoice.payments || [];
  const totalPaid = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const balance = Math.max(0, (invoice.total || 0) - totalPaid);

  const formatDate = (d) => {
    if (!d) return "—";
    return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  };

  const invoiceDate = invoice.invoice_date ? new Date(invoice.invoice_date) : new Date();
  const dateStr = invoiceDate.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  // Receipt number — use invoice number as the receipt identifier
  const receiptNum = invoice.invoice_number || invoice.id?.slice(0, 8) || "";

  // Payment method — use last payment's type, or "Mixed" for multiple
  const uniqueTypes = [...new Set(payments.map(p => p.payment_type).filter(Boolean))];
  const paymentMethod = uniqueTypes.length === 0 ? "" : uniqueTypes.length === 1 ? uniqueTypes[0] : "Mixed";

  const itemRows = (invoice.items || []).map(item => {
    const qty = item.quantity || item.qty || 1;
    const price = item.unit_price || item.price || 0;
    const lineTotal = price * qty;
    return `<tr>
      <td style="padding:4px 0;vertical-align:top;font-size:11px">
        ${item.description || item.name || "—"}
        <div style="font-size:10px;color:#555;margin-top:1px">${qty} × £${Number(price).toFixed(2)}</div>
      </td>
      <td style="padding:4px 0;text-align:right;vertical-align:top;font-size:11px;white-space:nowrap">£${lineTotal.toFixed(2)}</td>
    </tr>`;
  }).join("");

  const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(receiptNum)}`;

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; width: 72mm; margin: 0 auto; padding: 0; color: #000; }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .divider { border: none; border-top: 1px solid #000; margin: 6px 0; }
    .divider-dash { border: none; border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; }
    .col-head { font-size: 10px; font-weight: bold; border-bottom: 1px solid #000; padding-bottom: 3px; }
    .summary-row { display: flex; justify-content: flex-end; gap: 8px; font-size: 11px; margin: 1px 0; }
    .summary-label { text-align: right; min-width: 110px; }
    .summary-val { text-align: right; min-width: 55px; }
    .pay-total { font-size: 13px; font-weight: bold; }
    .approved { font-size: 14px; font-weight: bold; letter-spacing: 1px; margin: 10px 0 6px; }
  </style>
  </head><body>
    <div class="center">
      <div style="font-size:16px;font-weight:bold;letter-spacing:2px;margin:6px 0 4px">RECEIPT</div>
      <div style="font-size:13px;font-weight:bold;margin:2px 0">${companyName}</div>
      ${companyPhone ? `<div style="font-size:10px;margin:2px 0">${companyPhone}</div>` : ""}
      ${companyAddress ? `<div style="font-size:10px">${companyAddress}</div>` : ""}
      ${companyTaxId ? `<div style="font-size:10px">VAT: ${companyTaxId}</div>` : ""}
    </div>

    <hr class="divider" style="margin:8px 0"/>

    <div class="center bold" style="font-size:12px;margin:4px 0">SALE</div>

    <div class="center" style="margin:4px 0">
      <div style="font-size:11px">Receipt Number: ${receiptNum}</div>
      ${invoice.source_id && invoice.source_id !== receiptNum ? `<div style="font-size:10px;color:#555">Invoice: ${invoice.invoice_number || ""}</div>` : ""}
      <div style="font-size:11px">Date: ${dateStr}</div>
    </div>

    <hr class="divider-dash"/>

    ${client && client.company_name ? `<div style="margin:4px 0;font-size:11px">
      <div class="bold">${client.company_name}</div>
      ${client.email ? `<div>${client.email}</div>` : ""}
      ${[client.address_line1, client.city, client.postcode].filter(Boolean).join(", ") ? `<div>${[client.address_line1, client.city, client.postcode].filter(Boolean).join(", ")}</div>` : ""}
    </div>
    <hr class="divider-dash"/>` : ""}

    ${itemRows ? `<table>
      <thead>
        <tr>
          <th class="col-head" style="text-align:left">Description</th>
          <th class="col-head" style="text-align:right;width:60px">Total</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>
    <hr class="divider-dash"/>` : ""}

    <div class="summary-row"><span class="summary-label">Subtotal:</span><span class="summary-val">£${Number(invoice.subtotal || 0).toFixed(2)}</span></div>
    ${withVat ? `<div class="summary-row"><span class="summary-label">VAT:</span><span class="summary-val">£${Number(invoice.vat_amount || 0).toFixed(2)}</span></div>` : ""}
    <div class="summary-row" style="font-weight:bold"><span class="summary-label">Total:</span><span class="summary-val">£${Number(invoice.total || 0).toFixed(2)}</span></div>

    <hr class="divider-dash"/>

    ${paymentMethod ? `<div class="summary-row"><span class="summary-label">Payment Method:</span><span class="summary-val">${paymentMethod}</span></div>` : ""}
    <div class="summary-row pay-total"><span class="summary-label">Amount Paid:</span><span class="summary-val">£${Number(totalPaid).toFixed(2)}</span></div>
    ${balance > 0.005 ? `<div class="summary-row" style="color:#dc2626"><span class="summary-label">Balance Due:</span><span class="summary-val">£${Number(balance).toFixed(2)}</span></div>` : ""}

    <hr class="divider"/>

    <div class="center approved">APPROVED - THANK YOU</div>

    <div class="center" style="margin-top:8px">
      <img src="${barcodeUrl}" style="max-width:100%;height:40px" alt="${receiptNum}" />
      <div style="font-size:9px;margin-top:2px">${receiptNum}</div>
    </div>
  </body></html>`;

  await printWithSettings(html, "receipts");
}