/**
 * Label printing utility for Dymo Labelwriter 450 (4x6 labels - 30252)
 * Generates HTML content optimized for thermal printing
 */

export async function generateTicketLabel(ticket, client, barcodeUrl) {
  const ticketNum = (ticket.ticket_number || 'N/A').toUpperCase();
  const clientName = (client?.company_name || 'Walk-in').substring(0, 22);
  const status = (ticket.status || '').substring(0, 12);
  const priority = ticket.priority ? ticket.priority.substring(0, 1).toUpperCase() : '';
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        @media print {
          * { margin: 0; padding: 0; }
          body { width: 2.25in; height: 1.25in; padding: 0.06in; box-sizing: border-box; }
        }
        body { 
          width: 2.25in; 
          height: 1.25in; 
          padding: 0.06in; 
          box-sizing: border-box;
          font-family: Arial, Helvetica, sans-serif; 
          display: flex; 
          flex-direction: column; 
          justify-content: flex-start;
        }
        .ticket-num { 
          font-size: 14px; 
          font-weight: 900;
          letter-spacing: -0.5px;
          line-height: 1;
          margin: 0;
          padding: 0 0 0.02in 0;
        }
        .barcode-section { 
          text-align: center; 
          flex-grow: 1;
          display: flex;
          flex-direction: column;
          justify-content: center;
          margin: 0.02in 0;
        }
        .barcode-section img { 
          height: 0.25in; 
          max-width: 98%;
        }
        .meta-row { 
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin: 0;
          padding: 0 0.02in;
          font-size: 7px;
          line-height: 1;
        }
        .client-info {
          flex: 1;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-weight: 600;
        }
        .priority-badge {
          background: #333;
          color: white;
          font-weight: bold;
          padding: 0 0.04in;
          border-radius: 1px;
          font-size: 6px;
          min-width: 0.15in;
          text-align: center;
        }
      </style>
    </head>
    <body>
      <div class="ticket-num">${ticketNum}</div>
      
      <div class="barcode-section">
        ${barcodeUrl ? `<img src="${barcodeUrl}" alt="barcode">` : ''}
      </div>
      
      <div class="meta-row">
        <div class="client-info">${clientName}</div>
        ${priority ? `<div class="priority-badge">${priority}</div>` : ''}
      </div>
      <div class="meta-row">
        <div style="font-size:6px;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${status}</div>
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

export function generateTicketReceiptHtml(ticket, client, asset) {
  const ticketNum = ticket.ticket_number || "N/A";
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) + " " + now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const dueStr = ticket.due_date ? new Date(ticket.due_date).toLocaleDateString("en-GB") : "N/A";
  const clientName = client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : "Walk-in";
  const clientPhone = client?.mobile || client?.phone || "";
  const clientAddr = [client?.address_line1, client?.city, client?.postcode].filter(Boolean).join(", ");
  const accessories = ticket.custom_fields?.accessories_info || {};
  const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(ticketNum)}`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; width: 72mm; margin: 0 auto; padding: 0; color: #000; }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .ticket-num { font-size: 26px; font-weight: bold; margin: 6px 0 2px; }
    .company { font-size: 13px; font-weight: bold; margin: 2px 0; }
    .divider { border: none; border-top: 1px solid #000; margin: 6px 0; }
    .divider-dash { border: none; border-top: 1px dashed #000; margin: 6px 0; }
    .section-title { font-size: 13px; font-weight: bold; margin: 6px 0 4px; }
    .field { margin: 2px 0; font-size: 11px; }
    .label { font-weight: bold; }
    .footer-note { font-size: 9px; color: #555; margin: 6px 0; font-style: italic; }
  </style>
  </head><body>
    <div class="center">
      <div class="ticket-num">#${ticketNum}</div>
      <div class="company">Click IT Group Ltd</div>
      <div style="font-size:10px">+44 1 889 579 990</div>
      <div style="font-size:10px">11 Brook Square, Rugeley, WS15 2DU</div>
      <div style="font-size:10px">${dateStr}</div>
    </div>

    <hr class="divider"/>

    ${client ? `<div style="margin:4px 0;font-size:11px">
      <div class="bold">${clientName}</div>
      ${clientAddr ? `<div>${clientAddr}</div>` : ""}
      ${clientPhone ? `<div>${clientPhone}</div>` : ""}
      ${client.email ? `<div>${client.email}</div>` : ""}
    </div>
    <hr class="divider-dash"/>` : ""}

    <div class="section-title">Ticket Summary</div>

    <div class="field bold">${ticket.title || ""}</div>
    <div class="field">Due Date: ${dueStr}</div>
    <div class="field">Status: ${ticket.status || ""}</div>
    <div class="field">Ticket Type: ${ticket.ticket_type || ""}</div>
    <div class="field">Priority: ${ticket.priority || ""}</div>

    ${ticket.assigned_to ? `<hr class="divider-dash"/>
    <div class="field">Technician: ${ticket.assigned_to}</div>` : ""}

    ${asset ? `<div class="field">Equipment Type: ${asset.asset_type || ""}</div>
    ${asset.manufacturer ? `<div class="field">Manufacturer: ${asset.manufacturer}</div>` : ""}
    ${asset.model ? `<div class="field">Model: ${asset.model}</div>` : ""}
    ${asset.serial_number ? `<div class="field">Serial No: ${asset.serial_number}</div>` : ""}
    ${asset.os ? `<div class="field">OS: ${asset.os}</div>` : ""}` : ""}

    ${(accessories.bags?.length || accessories.accessories?.length || accessories.custom_items?.length) ? `<hr class="divider-dash"/>
    <div class="field"><span class="label">Bag:</span> ${(accessories.bags || []).join(", ") || "None"}</div>
    <div class="field"><span class="label">Accessories:</span> ${(accessories.accessories || []).join(", ") || "None"}</div>
    ${(accessories.custom_items || []).length ? `<div class="field"><span class="label">Other:</span> ${accessories.custom_items.join(", ")}</div>` : ""}
    ${accessories.notes ? `<div class="field"><span class="label">Notes:</span> ${accessories.notes}</div>` : ""}` : ""}

    ${ticket.description ? `<hr class="divider-dash"/>
    <div class="field" style="white-space:pre-wrap">${ticket.description}</div>` : ""}

    <hr class="divider"/>
    <div class="footer-note center">These are Click IT standard ticket terms. Please retain this receipt.</div>

    <div class="center" style="margin-top:8px">
      <img src="${barcodeUrl}" style="max-width:100%;height:45px" alt="${ticketNum}" />
      <div style="font-size:9px;margin-top:2px;font-weight:bold">${ticketNum}</div>
    </div>
  </body></html>`;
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
  // Use saved print settings for labels (paper size, printer hint, copies)
  const { printWithSettings } = await import("./printWithSettings.js");
  await printWithSettings(labelHtml, "labels");
}