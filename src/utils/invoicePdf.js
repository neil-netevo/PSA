import { itemPrice, itemQty, fmtQty, itemDiscountPct, discountedLineTotal, invoiceDiscount } from "./invoiceItem";
import html2canvas from 'html2canvas';
import { showsVat } from "@/lib/vat";
import jsPDF from 'jspdf';
import { base44 } from "@/api/base44Client";
import { formatDate } from "@/lib/utils";
import { companyFor } from "@/lib/company";

async function fetchImageAsBase64(url) {
  if (!url) return null;
  try {
    // Our own uploads: load from this site whatever address they were saved under.
    try {
      const u = new URL(url, window.location.origin);
      if (u.pathname.startsWith("/files/")) url = window.location.origin + u.pathname + u.search;
    } catch { /* not a URL; use as is */ }
    // Use a proxy-style fetch with no-cors would give opaque response, so we test with cors mode
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    // CORS blocked or network error — skip logo rather than hang
    return null;
  }
}

export async function generateInvoicePDF(inv, client, logoUrlFallback) {
  // Invoices dated before the cutover were issued by ClickIT; everything else by the current company.
  const company = await companyFor(inv);

  const logoUrl = company.company_logo_url || logoUrlFallback;
  const logoBase64 = logoUrl ? await fetchImageAsBase64(logoUrl) : null;

  const companyName = company.company_name;
  const companyAddress = company.address_lines.join("<br>");
  const companyReg = company.company_reg_number || "";
  const withVat = showsVat(inv);
  const disc = invoiceDiscount(inv);
  const companyVat = withVat && company.vat_registered ? (company.company_vat_number || "") : "";

  const bankName = company.bank_name || "";
  const bankAccountName = company.bank_account_name || "";
  const bankAccountNumber = company.bank_account_number || "";
  const bankSortCode = company.bank_sort_code || "";
  const bankSwift = company.bank_swift_bic || "";
  const bankIban = company.bank_iban || "";
  const paymentLink = company.payment_link || "";
  const disclaimer = company.invoice_disclaimer || "Cleared payment for all hardware is required prior to the placement of any orders.";
  const queriesText = company.invoice_queries_text || `Any queries or questions to be raised within 5 days of invoice - ${company.company_email || ""}\nAll goods remain the property of ${companyName} until payment has been received in full`;

  const bankSection = (bankName || bankAccountName || bankAccountNumber) ? `
    Bank Name: ${bankName}<br>
    Account Name: ${bankAccountName}<br>
    Account Number: ${bankAccountNumber}<br>
    Sort Code: ${bankSortCode}<br>
    ${bankSwift ? `SWIFTBIC: ${bankSwift}<br>` : ""}
    ${bankIban ? `IBAN: ${bankIban}<br>` : ""}
    ${paymentLink ? `<br>Direct Debit / GoCardless: <a href="${paymentLink}">${paymentLink}</a>` : ""}
  ` : "";

  const htmlContent = `
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; padding: 15mm; color: #000; margin: 0; font-size: 20px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { padding: 8px; text-align: left; border-bottom: 1px solid #ddd; font-size: 20px; }
          th { background: #f5f5f5; font-weight: bold; }
          th:nth-child(2), td:nth-child(2),
          th:nth-child(3), td:nth-child(3),
          th:nth-child(4), td:nth-child(4),
          th:nth-child(5), td:nth-child(5) { text-align: right; }
          .total { font-size: 20px; font-weight: bold; }
          .desc-note { font-size: 18px; color: #666; margin-top: 2px; }
          .company-info { font-size: 20px; color: #000; line-height: 1.4; }
          .footer-section { margin-top: 40px; padding-top: 20px; border-top: 2px solid #000; font-size: 18px; line-height: 1.5; color: #000; }
          .invoice-title { color: #1e40af; font-weight: bold; font-size: 28px; }
          .footer-section p { margin: 0 0 8px 0; }
          .footer-section a { color: #2563eb; }
          .totals-section { margin-top: 20px; display: flex; justify-content: flex-end; }
          .totals-column { width: 300px; }
          .totals-row { font-size: 20px; padding: 3px 0; display: flex; justify-content: space-between; }
          .totals-row.total-amt { font-size: 20px; font-weight: bold; border-top: 2px solid #333; padding-top: 5px; margin-top: 3px; }
        </style>
      </head>
      <body>

        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 30px;">
          <div style="flex: 1;">
            ${logoBase64 ? `<img src="${logoBase64}" style="max-height: 120px; max-width: 320px; margin-bottom: 15px;" />` : ""}
            <div class="company-info">
              <strong style="font-size: 22px;">${companyName}</strong><br>
              ${companyAddress ? `${companyAddress}<br>` : ""}
              ${company.company_phone ? `Tel: ${company.company_phone}<br>` : ""}
              ${company.company_email ? `Email: ${company.company_email}<br>` : ""}
              ${company.company_website ? `Web: ${company.company_website}<br>` : ""}
              ${companyReg ? `<br>REG No. ${companyReg}<br>` : ""}
              ${companyVat ? `${companyReg ? "" : "<br>"}VAT No. ${companyVat}` : ""}
            </div>
          </div>
          <div style="text-align: right;">
            <h1 class="invoice-title" style="margin: 0;">INVOICE</h1>
            <h2 class="invoice-title" style="margin: 5px 0;">#${inv.invoice_number}</h2>
            <p style="margin: 8px 0; font-size: 20px;">Date: ${formatDate(inv.invoice_date)}</p>
            <p style="margin: 8px 0; font-size: 20px;">Due: ${formatDate(inv.due_date)}</p>
            ${inv.client_po_ref ? `<p style="margin: 8px 0; font-size: 20px;"><strong>PO Ref:</strong> ${inv.client_po_ref}</p>` : ""}
          </div>
        </div>
        <div style="margin-bottom: 20px; border-top: 2px solid #333; padding-top: 15px;">
          <strong style="font-size: 20px;">Bill To:</strong><br>
          <span style="font-size: 20px;">${client?.company_name || ""}<br>
          ${client?.address_line1 || ""}<br>
          ${client?.city || ""} ${client?.postcode || ""}</span>
        </div>
        <table>
          <tr>
            <th>Description</th>
            <th>Qty</th>
            <th>Price</th>
            ${withVat ? "<th>VAT%</th>" : ""}
            <th>Total</th>
          </tr>
          ${(inv.items || []).map(item => `
            <tr>
              <td>
                ${item.name || item.description || ""}
                ${item.short_description ? `<div class="desc-note">${item.short_description}</div>` : ""}
                ${item.notes && !item.hide_notes_from_pdf ? `<div class="desc-note" style="margin-top:4px;">${item.notes}</div>` : ""}
                ${itemDiscountPct(item) > 0 ? `<div class="desc-note" style="margin-top:4px;color:#b91c1c;">Less ${itemDiscountPct(item)}% discount (−£${(itemPrice(item) * itemQty(item) - discountedLineTotal(item)).toFixed(2)})</div>` : ""}
              </td>
              <td>${fmtQty(itemQty(item))}</td>
              <td>£${itemPrice(item).toFixed(2)}</td>
              ${withVat ? `<td>${item.vat_rate ?? 20}%</td>` : ""}
              <td>£${discountedLineTotal(item).toFixed(2)}</td>
            </tr>
          `).join("")}
        </table>
        <div class="totals-section">
          <div class="totals-column">
            ${disc.amount > 0 ? `<div class="totals-row"><span>Subtotal:</span><span>£${disc.before.toFixed(2)}</span></div>
            <div class="totals-row" style="color:#b91c1c;"><span>Discount${disc.pct > 0 ? ` (${disc.pct}%)` : ""}:</span><span>−£${disc.amount.toFixed(2)}</span></div>
            <div class="totals-row"><span>Net:</span><span>£${(inv.subtotal || 0).toFixed(2)}</span></div>` : `<div class="totals-row"><span>Subtotal:</span><span>£${(inv.subtotal || 0).toFixed(2)}</span></div>`}
            ${withVat ? `<div class="totals-row"><span>VAT:</span><span>£${(inv.vat_amount || 0).toFixed(2)}</span></div>` : ""}
            <div class="totals-row total-amt"><span>Total:</span><span>£${(inv.total || 0).toFixed(2)}</span></div>
            ${inv.amount_paid ? `<div class="totals-row"><span>Paid:</span><span>£${inv.amount_paid.toFixed(2)}</span></div>
            <div class="totals-row"><span>Balance:</span><span>£${((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</span></div>` : ""}
          </div>
        </div>
        ${inv.notes ? `<div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd;"><p><strong>Notes:</strong> ${inv.notes}</p></div>` : ""}
        <div class="footer-section">
          ${disclaimer ? `<p><strong>DISCLAIMER:</strong><br>${disclaimer}</p>` : ""}
          ${bankSection ? `<p><strong>PAYMENT DETAILS:</strong><br>${bankSection}</p>` : ""}
          ${queriesText ? `<p><strong>Queries or Corrections:</strong><br>${queriesText.split("\n").join("<br>")}</p>` : ""}
        </div>
      </body>
    </html>
  `;

  const container = document.createElement('div');
  container.innerHTML = htmlContent;
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  container.style.width = '1200px';
  document.body.appendChild(container);

  const canvas = await html2canvas(container, { scale: 1.5, logging: false, useCORS: true, allowTaint: false, imageTimeout: 5000, backgroundColor: '#ffffff' });
  document.body.removeChild(container);

  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = 210;
  const pageHeight = 297;
  const marginTop = 10;
  const marginSides = 15;
  const marginBottom = 10;
  const usableHeight = pageHeight - marginTop - marginBottom;

  const imgWidth = pageWidth - (marginSides * 2);
  const totalImgHeight = (canvas.height * imgWidth) / canvas.width;
  const totalPages = Math.ceil(totalImgHeight / usableHeight);
  const pxPerMm = canvas.width / imgWidth;

  const isPaid = inv.status === "Paid";

  for (let page = 0; page < totalPages; page++) {
    if (page > 0) pdf.addPage();
    const srcY = page * usableHeight * pxPerMm;
    const sliceHeightPx = Math.min(usableHeight * pxPerMm, canvas.height - srcY);
    const sliceHeightMm = sliceHeightPx / pxPerMm;

    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = sliceHeightPx;
    const ctx = sliceCanvas.getContext('2d');
    ctx.drawImage(canvas, 0, srcY, canvas.width, sliceHeightPx, 0, 0, canvas.width, sliceHeightPx);

    // Pass the canvas element directly to jsPDF (avoids the "L is not a function"
    // crash in jsPDF v4 when handing it a JPEG data-URL string).
    pdf.addImage(sliceCanvas, 'JPEG', marginSides, marginTop, imgWidth, sliceHeightMm);

    // PAID watermark overlay — drawn on the PDF layer (not the canvas)
    if (isPaid) {
      const cx = pageWidth / 2;
      const cy = marginTop + sliceHeightMm / 2;
      pdf.saveGraphicsState();
      pdf.setGState(new pdf.GState({ opacity: 0.12 }));
      pdf.setTextColor(0, 140, 0);
      pdf.setFontSize(90);
      pdf.setFont("helvetica", "bold");
      // Rotate around page centre
      pdf.text("PAID", cx, cy, { align: "center", angle: 45 });
      pdf.restoreGraphicsState();
      // Reset colour for anything that follows
      pdf.setTextColor(0, 0, 0);
    }
  }

  return pdf;
}