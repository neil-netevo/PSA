import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

export async function generateInvoicePDF(inv, client, logoUrl) {
  const htmlContent = `
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; padding: 10mm 15mm; color: #333; margin: 0; }
          table { width: 100%; border-collapse: collapse; }
          th, td { padding: 8px; text-align: left; border-bottom: 1px solid #ddd; }
          th { background: #f5f5f5; }
          .total { font-size: 18px; font-weight: bold; }
          .desc-note { font-size: 12px; color: #666; margin-top: 4px; }
          .company-info { font-size: 12px; color: #666; line-height: 1.4; }
          .paid-stamp { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-45deg); font-size: 120px; font-weight: bold; color: rgba(0, 128, 0, 0.15); z-index: -1; white-space: nowrap; pointer-events: none; }
          .footer-section { margin-top: 40px; padding-top: 20px; border-top: 2px solid #333; font-size: 11px; line-height: 1.6; color: #333; }
          .footer-section p { margin: 0 0 10px 0; }
          .footer-section a { color: #2563eb; }
        </style>
      </head>
      <body>
        ${inv.status === "Paid" ? '<div class="paid-stamp">PAID</div>' : ''}
        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 30px;">
          <div style="flex: 1;">
            <img src="${logoUrl}" style="height: 60px; margin-bottom: 10px;" />
            <div class="company-info">
              <strong>ClickIT Group Ltd</strong><br>
              11 Brook Square<br>
              Rugeley<br>
              Staffs WS15 2DU<br><br>
              REG No. 13934056<br>
              VAT No. GB314337722
            </div>
          </div>
          <div style="text-align: right;">
            <h1 style="margin: 0; color: #2563eb;">INVOICE</h1>
            <h2 style="margin: 5px 0; color: #2563eb;">#${inv.invoice_number}</h2>
            <p style="margin: 5px 0;">Date: ${inv.invoice_date}</p>
            <p style="margin: 5px 0;">Due: ${inv.due_date || ""}</p>
            ${inv.client_po_ref ? `<p style="margin: 5px 0;"><strong>PO Ref:</strong> ${inv.client_po_ref}</p>` : ""}
          </div>
        </div>
        <div style="margin-bottom: 20px; border-top: 2px solid #333; padding-top: 15px;">
          <strong>Bill To:</strong><br>
          ${client?.company_name || ""}<br>
          ${client?.address_line1 || ""}<br>
          ${client?.city || ""} ${client?.postcode || ""}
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
        <div style="text-align: right; margin-top: 20px;">
          <p>Subtotal: £${(inv.subtotal || 0).toFixed(2)}</p>
          <p>VAT: £${(inv.vat_amount || 0).toFixed(2)}</p>
          <p class="total">Total: £${(inv.total || 0).toFixed(2)}</p>
          ${inv.amount_paid ? `<p>Paid: £${inv.amount_paid.toFixed(2)}</p><p>Balance: £${((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</p>` : ""}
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