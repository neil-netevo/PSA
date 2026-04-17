/**
 * Label printing utility for Dymo Labelwriter 450 (4x6 labels - 30252)
 * Generates HTML content optimized for thermal printing
 */

export async function generateTicketLabel(ticket, client, barcodeUrl) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        @media print {
          * { margin: 0; padding: 0; }
          body { width: 4in; height: 6in; padding: 0.15in; box-sizing: border-box; }
        }
        body { 
          width: 4in; 
          height: 6in; 
          padding: 0.15in; 
          box-sizing: border-box;
          font-family: Arial, sans-serif; 
          display: flex; 
          flex-direction: column; 
          justify-content: space-between;
          font-size: 11px;
        }
        .header { text-align: center; margin-bottom: 0.1in; }
        .ticket-ref { 
          font-size: 16px; 
          font-weight: bold; 
          letter-spacing: 1px;
          margin-bottom: 0.05in;
        }
        .barcode-container { 
          text-align: center; 
          margin: 0.1in 0;
        }
        .barcode-container img { 
          height: 0.4in; 
          max-width: 100%;
        }
        .barcode-text { 
          font-size: 9px; 
          letter-spacing: 1px;
          font-weight: bold;
        }
        .details { 
          line-height: 1.3;
          margin: 0.1in 0;
        }
        .client-name { 
          font-weight: bold; 
          font-size: 12px;
          margin-bottom: 0.05in;
        }
        .title { 
          font-weight: bold; 
          font-size: 10px;
          margin-bottom: 0.05in;
          word-wrap: break-word;
        }
        .date { 
          font-size: 9px; 
          margin-top: 0.1in;
          border-top: 1px solid #000;
          padding-top: 0.05in;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="ticket-ref">${ticket.ticket_number || 'N/A'}</div>
      </div>
      
      <div class="barcode-container">
        ${barcodeUrl ? `<img src="${barcodeUrl}" alt="barcode">` : '<div style="border: 1px solid #ccc; height: 0.4in; display: flex; align-items: center; justify-content: center;">No barcode</div>'}
        <div class="barcode-text">${(ticket.ticket_number || '').toUpperCase()}</div>
      </div>
      
      <div class="details">
        <div class="client-name">${client?.company_name || 'N/A'}</div>
        <div class="title">${ticket.title || 'N/A'}</div>
        <div class="date">${ticket.invoice_date ? new Date(ticket.invoice_date).toLocaleDateString('en-GB') : ''}</div>
      </div>
    </body>
    </html>
  `;
  return html;
}

export async function generateProductLabel(product, barcodeUrl) {
  const priceIncVat = (product.sell_price || 0) * (1 + ((product.vat_rate || 20) / 100));
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        @media print {
          * { margin: 0; padding: 0; }
          body { width: 4in; height: 6in; padding: 0.15in; box-sizing: border-box; }
        }
        body { 
          width: 4in; 
          height: 6in; 
          padding: 0.15in; 
          box-sizing: border-box;
          font-family: Arial, sans-serif; 
          display: flex; 
          flex-direction: column; 
          justify-content: space-between;
          font-size: 11px;
        }
        .header { text-align: center; margin-bottom: 0.1in; }
        .product-ref { 
          font-size: 14px; 
          font-weight: bold; 
          letter-spacing: 1px;
          margin-bottom: 0.05in;
        }
        .barcode-container { 
          text-align: center; 
          margin: 0.1in 0;
        }
        .barcode-container img { 
          height: 0.5in; 
          max-width: 100%;
        }
        .barcode-text { 
          font-size: 10px; 
          letter-spacing: 1px;
          font-weight: bold;
          margin-top: 0.05in;
        }
        .product-name { 
          font-weight: bold; 
          font-size: 12px;
          margin: 0.1in 0;
          word-wrap: break-word;
          line-height: 1.2;
        }
        .price { 
          font-size: 14px; 
          font-weight: bold; 
          margin-top: 0.15in;
          text-align: center;
          border-top: 1px solid #000;
          padding-top: 0.05in;
        }
        .vat-note { 
          font-size: 8px; 
          text-align: center;
          margin-top: 0.05in;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="product-ref">${product.product_id || product.sku || 'N/A'}</div>
      </div>
      
      <div class="barcode-container">
        ${barcodeUrl ? `<img src="${barcodeUrl}" alt="barcode">` : '<div style="border: 1px solid #ccc; height: 0.5in; display: flex; align-items: center; justify-content: center;">No barcode</div>'}
        <div class="barcode-text">${(product.product_id || product.sku || '').toUpperCase()}</div>
      </div>
      
      <div class="product-name">${product.name || 'N/A'}</div>
      
      <div class="price">£${priceIncVat.toFixed(2)}</div>
      <div class="vat-note">inc. VAT</div>
    </body>
    </html>
  `;
  return html;
}

export async function generateClientLabel(client) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        @media print {
          * { margin: 0; padding: 0; }
          body { width: 4in; height: 6in; padding: 0.2in; box-sizing: border-box; }
        }
        body { 
          width: 4in; 
          height: 6in; 
          padding: 0.2in; 
          box-sizing: border-box;
          font-family: Arial, sans-serif; 
          display: flex; 
          flex-direction: column; 
          justify-content: center;
          font-size: 12px;
          line-height: 1.4;
        }
        .company-name { 
          font-size: 16px; 
          font-weight: bold; 
          margin-bottom: 0.15in;
        }
        .address { 
          font-size: 11px;
        }
      </style>
    </head>
    <body>
      <div class="company-name">${client?.company_name || 'N/A'}</div>
      <div class="address">
        ${client?.address_line1 || ''}<br>
        ${client?.address_line2 ? `${client.address_line2}<br>` : ''}
        ${client?.city || ''} ${client?.postcode || ''}<br>
        ${client?.country || ''}
      </div>
    </body>
    </html>
  `;
  return html;
}

export async function generateBarcodeUrl(text) {
  // Using JsBarcode API via CDN - generates barcode image
  // Returns data URL for barcode
  try {
    const response = await fetch(`https://api.code128.io/?text=${encodeURIComponent(text)}&scale=2&format=png`);
    if (response.ok) {
      return response.url;
    }
  } catch (e) {
    console.error('Barcode generation failed:', e);
  }
  return null;
}

export async function printLabel(labelHtml) {
  const printWindow = window.open('', '', 'height=600,width=800');
  printWindow.document.write(labelHtml);
  printWindow.document.close();
  printWindow.focus();
  
  // Auto-print after content loads
  setTimeout(() => {
    printWindow.print();
  }, 250);
}