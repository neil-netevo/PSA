import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

async function fetchImageAsBase64(url) {
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return url; // fallback to original URL
  }
}

export async function generateInvoicePDF(inv, client, logoUrl) {
  const logoBase64 = await fetchImageAsBase64(logoUrl);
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
          .paid-stamp { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-45deg); font-size: 120px; font-weight: bold; z-index: -1; white-space: nowrap; pointer-events: none; }
          .paid-stamp.active { color: rgba(34, 197, 94, 0.2); }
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
            <img src="${logoBase64}" style="height: 120px; margin-bottom: 15px;" />
            <div class="company-info">
              <strong style="font-size: 20px;">ClickIT Group Ltd</strong><br>
              11 Brook Square<br>
              Rugeley<br>
              Staffs WS15 2DU<br><br>
              REG No. 13934056<br>
              VAT No. GB314337722
            </div>
          </div>
          <div style="text-align: right;">
            <h1 class="invoice-title" style="margin: 0;">INVOICE</h1>
            <h2 class="invoice-title" style="margin: 5px 0;">#${inv.invoice_number}</h2>
            <p style="margin: 8px 0; font-size: 20px;">Date: ${inv.invoice_date}</p>
            <p style="margin: 8px 0; font-size: 20px;">Due: ${inv.due_date || ""}</p>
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
            <th>VAT%</th>
            <th>Total</th>
          </tr>
          ${(inv.items || []).map(item => `
            <tr>
              <td>
                ${item.name || item.description || ""}
                ${item.short_description ? `<div class="desc-note">${item.short_description}</div>` : ""}
                ${item.notes && !item.hide_notes_from_pdf ? `<div class="desc-note" style="margin-top:4px;">${item.notes}</div>` : ""}
              </td>
              <td>${item.qty || 1}</td>
              <td>£${(item.price || 0).toFixed(2)}</td>
              <td>${item.vat_rate || 20}%</td>
              <td>£${((item.price || 0) * (item.qty || 1)).toFixed(2)}</td>
            </tr>
          `).join("")}
        </table>
        <div class="totals-section">
          <div class="totals-column">
            <div class="totals-row"><span>Subtotal:</span><span>£${(inv.subtotal || 0).toFixed(2)}</span></div>
            <div class="totals-row"><span>VAT:</span><span>£${(inv.vat_amount || 0).toFixed(2)}</span></div>
            <div class="totals-row total-amt"><span>Total:</span><span>£${(inv.total || 0).toFixed(2)}</span></div>
            ${inv.amount_paid ? `<div class="totals-row"><span>Paid:</span><span>£${inv.amount_paid.toFixed(2)}</span></div>
            <div class="totals-row"><span>Balance:</span><span>£${((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</span></div>` : ""}
          </div>
        </div>
        ${inv.notes ? `<div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd;"><p><strong>Notes:</strong> ${inv.notes}</p></div>` : ""}
        <div class="footer-section">
          <p><strong>DISCLAIMER:</strong><br>Cleared payment for all hardware is required prior to the placement of any orders.</p>
          <p><strong>PAYMENT DETAILS:</strong><br>
          Bank Name: Barclays Bank<br>
          Account Name: Click IT Group Ltd<br>
          Account Number: 23904121<br>
          Sort Code: 20-84-13<br>
          SWIFTBIC: BUKBGB22<br>
          IBAN: GB48 BUKB 2084 1323 9041 21<br><br>
          Cheques made payable to Click IT Group Ltd<br>
          or by Direct Debit using GoCardless service click on the link below to setup<br>
          <a href="https://pay.gocardless.com/AL000052Y2Q9E7">https://pay.gocardless.com/AL000052Y2Q9E7</a><br>
          You will then set up a direct debit agreement whereby we invoice via GoCardless then if you are happy with the invoice you agree to pay.</p>
          <p><strong>Queries or Corrections:</strong><br>
          Any queries or questions to be raised within 5 days of invoice - contact@clickitgroup.co.uk<br>
          All goods remain the property of Click IT Group Ltd until payment has been received in full</p>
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

  const canvas = await html2canvas(container, { scale: 2, logging: false, useCORS: true });
  document.body.removeChild(container);

  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = 210;
  const pageHeight = 297;
  const marginTop = 10;
  const marginSides = 15;
  const marginBottom = 10;
  const usableHeight = pageHeight - marginTop - marginBottom;

  const imgWidth = pageWidth - (marginSides * 2);
  // Total rendered height in mm
  const totalImgHeight = (canvas.height * imgWidth) / canvas.width;

  // Number of A4 pages needed
  const totalPages = Math.ceil(totalImgHeight / usableHeight);

  // Scale factor: canvas pixels per mm
  const pxPerMm = canvas.width / imgWidth;

  for (let page = 0; page < totalPages; page++) {
    if (page > 0) pdf.addPage();

    // Source Y offset in canvas pixels
    const srcY = page * usableHeight * pxPerMm;
    // Height of this slice in canvas pixels (may be less on last page)
    const sliceHeightPx = Math.min(usableHeight * pxPerMm, canvas.height - srcY);
    // Height of this slice in mm
    const sliceHeightMm = sliceHeightPx / pxPerMm;

    // Draw slice to a temporary canvas
    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = sliceHeightPx;
    const ctx = sliceCanvas.getContext('2d');
    ctx.drawImage(canvas, 0, srcY, canvas.width, sliceHeightPx, 0, 0, canvas.width, sliceHeightPx);

    const sliceData = sliceCanvas.toDataURL('image/png');
    pdf.addImage(sliceData, 'PNG', marginSides, marginTop, imgWidth, sliceHeightMm);
  }

  return pdf;
}