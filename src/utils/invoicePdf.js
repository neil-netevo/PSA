import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

export async function generateInvoicePDF(inv, client, logoUrl) {
  const htmlContent = `
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; padding: 10mm 20mm; color: #333; margin: 0; font-size: 16px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { padding: 12px; text-align: left; border-bottom: 1px solid #ddd; font-size: 15px; }
          th { background: #f5f5f5; font-weight: bold; }
          .total { font-size: 24px; font-weight: bold; }
          .desc-note { font-size: 14px; color: #666; margin-top: 4px; }
          .company-info { font-size: 14px; color: #666; line-height: 1.5; }
          .paid-stamp { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-45deg); font-size: 120px; font-weight: bold; color: rgba(0, 128, 0, 0.15); z-index: -1; white-space: nowrap; pointer-events: none; }
          .footer-section { margin-top: 40px; padding-top: 20px; border-top: 2px solid #333; font-size: 14px; line-height: 1.6; color: #333; }
          .footer-section p { margin: 0 0 10px 0; }
          .footer-section a { color: #2563eb; }
          .totals-section { display: flex; justify-content: flex-end; margin-top: 20px; }
          .totals-column { width: 250px; }
          .totals-row { display: flex; justify-content: space-between; font-size: 15px; padding: 5px 0; }
          .totals-row.total-amt { font-size: 22px; font-weight: bold; border-top: 2px solid #333; padding-top: 10px; margin-top: 5px; }
        </style>
      </head>
      <body>
        ${inv.status === "Paid" ? '<div class="paid-stamp">PAID</div>' : ''}
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 30px;">
          <div style="flex: 1;">
            <img src="${logoUrl}" style="height: 80px; margin-bottom: 15px;" />
            <div class="company-info">
              <strong style="font-size: 15px;">ClickIT Group Ltd</strong><br>
              11 Brook Square<br>
              Rugeley<br>
              Staffs WS15 2DU<br><br>
              REG No. 13934056<br>
              VAT No. GB314337722
            </div>
          </div>
          <div style="text-align: right;">
            <h1 style="margin: 0; color: #2563eb; font-size: 36px;">INVOICE</h1>
            <h2 style="margin: 5px 0; color: #2563eb; font-size: 24px;">#${inv.invoice_number}</h2>
            <p style="margin: 8px 0; font-size: 14px;">Date: ${inv.invoice_date}</p>
            <p style="margin: 8px 0; font-size: 14px;">Due: ${inv.due_date || ""}</p>
            ${inv.client_po_ref ? `<p style="margin: 8px 0; font-size: 14px;"><strong>PO Ref:</strong> ${inv.client_po_ref}</p>` : ""}
          </div>
        </div>
        <div style="margin-bottom: 20px; border-top: 2px solid #333; padding-top: 15px;">
          <strong style="font-size: 15px;">Bill To:</strong><br>
          <span style="font-size: 14px;">${client?.company_name || ""}<br>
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
              <td>${item.name || item.description || ""}</td>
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

  const canvas = await html2canvas(container, { scale: 2, logging: false });
  document.body.removeChild(container);

  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = 210;
  const marginTop = 10;
  const marginSides = 15;
  const imgWidth = pageWidth - (marginSides * 2);
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/png');
  pdf.addImage(imgData, 'PNG', marginSides, marginTop, imgWidth, imgHeight);

  return pdf;
}