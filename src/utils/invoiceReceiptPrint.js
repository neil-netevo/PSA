/**
 * Generates and prints a payment receipt for a paid/partial invoice.
 * Uses the "receipts" print job key from print settings.
 */
import { printWithSettings } from "@/utils/printWithSettings";

export async function printInvoiceReceipt(invoice, client) {
  const payments = invoice.payments || [];
  const totalPaid = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const balance = Math.max(0, (invoice.total || 0) - totalPaid);

  const formatDate = (d) => {
    if (!d) return "—";
    const dt = new Date(d);
    return dt.toLocaleDateString("en-GB");
  };

  const formatCurrency = (n) => `£${(parseFloat(n) || 0).toFixed(2)}`;

  const paymentRows = payments.map(p => `
    <tr>
      <td>${formatDate(p.payment_date)}</td>
      <td>${p.payment_type || "—"}</td>
      <td>${p.reference || "—"}</td>
      <td class="amount ${parseFloat(p.amount) < 0 ? "refund" : ""}">${parseFloat(p.amount) < 0 ? "-" : ""}${formatCurrency(Math.abs(parseFloat(p.amount) || 0))}</td>
    </tr>
  `).join("");

  const itemRows = (invoice.items || []).map(item => `
    <tr>
      <td>${item.description || item.name || "—"}</td>
      <td class="amount">${item.qty || 1}</td>
      <td class="amount">${formatCurrency(item.price || item.unit_price || 0)}</td>
      <td class="amount">${formatCurrency((item.price || item.unit_price || 0) * (item.qty || 1))}</td>
    </tr>
  `).join("");

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Receipt - ${invoice.invoice_number}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 12px; color: #111; background: #fff; padding: 10mm; }
    .header { text-align: center; margin-bottom: 12px; }
    .header h1 { font-size: 18px; font-weight: bold; margin-bottom: 2px; }
    .header p { font-size: 11px; color: #555; }
    .title { text-align: center; font-size: 14px; font-weight: bold; margin: 10px 0 4px; letter-spacing: 1px; text-transform: uppercase; }
    .meta { margin: 8px 0; }
    .meta table { width: 100%; }
    .meta td { padding: 2px 0; font-size: 11px; }
    .meta td:last-child { text-align: right; font-weight: 600; }
    hr { border: none; border-top: 1px dashed #bbb; margin: 8px 0; }
    table.items { width: 100%; border-collapse: collapse; margin: 8px 0; }
    table.items th { font-size: 10px; text-align: left; border-bottom: 1px solid #ccc; padding: 3px 2px; color: #555; text-transform: uppercase; }
    table.items th.amount, table.items td.amount { text-align: right; }
    table.items td { padding: 4px 2px; font-size: 11px; border-bottom: 1px solid #eee; }
    table.items td.refund { color: #dc2626; }
    .totals { margin-top: 8px; }
    .totals table { width: 100%; }
    .totals td { padding: 2px 0; font-size: 12px; }
    .totals td:last-child { text-align: right; font-weight: 600; }
    .totals .total-row td { font-size: 14px; font-weight: bold; border-top: 1px solid #111; padding-top: 4px; }
    .totals .paid-row td { color: #16a34a; }
    .totals .balance-row td { color: ${balance > 0.005 ? "#dc2626" : "#16a34a"}; }
    .footer { text-align: center; margin-top: 16px; font-size: 10px; color: #888; }
    .status-badge { display: inline-block; padding: 2px 10px; border-radius: 99px; font-size: 11px; font-weight: bold;
      background: ${invoice.status === "Paid" ? "#dcfce7" : "#fef9c3"}; color: ${invoice.status === "Paid" ? "#166534" : "#854d0e"}; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>ClickIT Services</h1>
    <p>Payment Receipt</p>
  </div>
  <hr>
  <div class="title">Receipt</div>
  <div class="meta">
    <table>
      <tr><td>Invoice #</td><td>${invoice.invoice_number || invoice.id?.slice(0, 6)}</td></tr>
      <tr><td>Date</td><td>${formatDate(invoice.invoice_date)}</td></tr>
      ${client ? `<tr><td>Client</td><td>${client.company_name || ""}</td></tr>` : ""}
      ${invoice.client_po_ref ? `<tr><td>PO Reference</td><td>${invoice.client_po_ref}</td></tr>` : ""}
      <tr><td>Status</td><td><span class="status-badge">${invoice.status}</span></td></tr>
    </table>
  </div>

  ${itemRows ? `<hr>
  <div style="font-size:10px;font-weight:bold;text-transform:uppercase;color:#555;margin-bottom:4px;">Items</div>
  <table class="items">
    <thead><tr>
      <th>Description</th>
      <th class="amount">Qty</th>
      <th class="amount">Price</th>
      <th class="amount">Total</th>
    </tr></thead>
    <tbody>${itemRows}</tbody>
  </table>` : ""}

  <hr>
  <div class="totals">
    <table>
      <tr><td>Subtotal</td><td>${formatCurrency(invoice.subtotal || 0)}</td></tr>
      <tr><td>VAT</td><td>${formatCurrency(invoice.vat_amount || 0)}</td></tr>
      <tr class="total-row"><td>Total</td><td>${formatCurrency(invoice.total || 0)}</td></tr>
    </table>
  </div>

  ${payments.length > 0 ? `<hr>
  <div style="font-size:10px;font-weight:bold;text-transform:uppercase;color:#555;margin-bottom:4px;">Payments Received</div>
  <table class="items">
    <thead><tr>
      <th>Date</th>
      <th>Method</th>
      <th>Reference</th>
      <th class="amount">Amount</th>
    </tr></thead>
    <tbody>${paymentRows}</tbody>
  </table>
  <div class="totals" style="margin-top:6px">
    <table>
      <tr class="paid-row"><td>Total Paid</td><td>${formatCurrency(totalPaid)}</td></tr>
      <tr class="balance-row"><td>Balance Due</td><td>${formatCurrency(balance)}</td></tr>
    </table>
  </div>` : ""}

  <hr>
  <div class="footer">Thank you for your business.</div>
</body>
</html>`;

  await printWithSettings(html, "receipts");
}