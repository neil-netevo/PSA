import { companyForSync } from "@/lib/company";
import { vatFor, lineRate } from "@/lib/vat";
import { escapeHtml } from "@/lib/escapeHtml";
import { base44 } from "@/api/base44Client";
/**
 * Label printing utility for Dymo Labelwriter 450 (4x6 labels - 30252)
 * Generates HTML content optimized for thermal printing
 */

export async function generateTicketLabel(ticket, client, barcodeUrl) {
  const ticketNum = (ticket.ticket_number || 'N/A').toUpperCase();
  const clientName = (client?.company_name || 'Walk-in').substring(0, 28);
  const clientPhone = (client?.mobile || client?.phone || '').substring(0, 20);
  const title = (ticket.title || '').substring(0, 60);
  const priority = ticket.priority || '';
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        @media print {
          * { margin: 0; padding: 0; }
          body { width: 2.25in; height: 1.25in; padding: 0.04in; box-sizing: border-box; }
        }
        body { 
          width: 2.25in; 
          height: 1.25in; 
          padding: 0.04in; 
          box-sizing: border-box;
          font-family: Arial, Helvetica, sans-serif; 
          display: flex; 
          flex-direction: column;
          line-height: 1;
        }
        .barcode-top {
          text-align: center;
          margin-bottom: 0.02in;
          flex-shrink: 0;
        }
        .barcode-top img {
          height: 0.24in;
          width: 2.17in;
          max-width: 100%;
        }
        .divider {
          border: none;
          border-top: 0.6px solid #000;
          margin: 0.008in 0;
          padding: 0;
          flex-shrink: 0;
        }
        .ticket-ref {
          font-size: 20pt;
          font-weight: bold;
          text-align: center;
          margin: 0;
          padding: 0.01in 0;
          flex-shrink: 0;
          line-height: 1;
        }
        .info-line {
          margin: 0;
          padding: 0;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          font-size: 10pt;
          flex-shrink: 0;
          line-height: 1.1;
        }
        .phone {
          font-size: 9pt;
        }
        .title {
          font-weight: 600;
          font-size: 8pt;
          white-space: normal;
          overflow: visible;
          text-overflow: clip;
          word-wrap: break-word;
          word-break: break-word;
          line-height: 1.05;
        }
        .priority {
          font-size: 9pt;
          margin-top: 0.005in;
          flex-shrink: 0;
        }
      </style>
    </head>
    <body>
      <div class="barcode-top">
        ${barcodeUrl ? `<img src="${barcodeUrl}" alt="barcode">` : ''}
      </div>
      
      <hr class="divider">
      
      <div class="ticket-ref">${ticketNum}</div>
      
      <hr class="divider">
      
      <div class="info-line">${clientName}</div>
      ${clientPhone ? `<div class="info-line phone">${clientPhone}</div>` : ''}
      <div class="info-line title">${title}</div>
      ${priority ? `<div class="priority">${priority}</div>` : ''}
    </body>
    </html>
  `;
  return html;
}

export async function generateProductLabel(product, barcodeUrl) {
  const vat = vatFor();
  const priceIncVat = (product.sell_price || 0) * (1 + (lineRate(product.vat_rate, vat) / 100));
  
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
      ${vat.on ? '<div class="vat-note">inc. VAT</div>' : ''}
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
  const co = companyForSync(ticket);
  const ticketNum = ticket.ticket_number || "N/A";
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) + " " + now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const dueStr = ticket.due_date ? new Date(ticket.due_date).toLocaleDateString("en-GB") : "N/A";
  const clientName = client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : "Walk-in";
  const clientPhone = client?.mobile || client?.phone || "";
  const clientAddr = [client?.address_line1, client?.city, client?.postcode].filter(Boolean).join(", ");
  const accData = ticket.custom_fields?.accessories || {};
  const BAG_LABELS = { laptop_bag: "Laptop Bag", backpack: "Backpack", plastic_bag: "Plastic Bag", other_bag: "Other Bag" };
  const ACC_LABELS = { charger: "Charger", mouse: "Mouse", keyboard: "Keyboard", cables: "Cables", power_supply: "Power Supply", stylus: "Stylus / Pen" };
  const bagLabel = accData.bag ? (BAG_LABELS[accData.bag] || accData.bag) : "";
  const accLabels = (accData.accessories || []).map(a => ACC_LABELS[a] || a);
  const hasItemsLeft = bagLabel || accLabels.length > 0 || accData.notes;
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
      <div class="company">${escapeHtml(co.company_name)}</div>
      ${co.company_phone ? `<div style="font-size:10px">${escapeHtml(co.company_phone)}</div>` : ""}
      ${co.address_one_line ? `<div style="font-size:10px">${escapeHtml(co.address_one_line)}</div>` : ""}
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

    ${hasItemsLeft ? `<hr class="divider-dash"/>
    <div class="section-title">Items Left With Device</div>
    ${bagLabel ? `<div class="field"><span class="label">Bag:</span> ${bagLabel}</div>` : ""}
    ${accLabels.length ? `<div class="field"><span class="label">Accessories:</span> ${accLabels.join(", ")}</div>` : ""}
    ${accData.notes ? `<div class="field"><span class="label">Notes:</span> ${accData.notes}</div>` : ""}` : ""}

    ${ticket.description ? `<hr class="divider-dash"/>
    <div class="field" style="white-space:pre-wrap">${ticket.description}</div>` : ""}

    <hr class="divider"/>
    <div class="footer-note center">These are ${escapeHtml(co.company_trading_name)} standard ticket terms. Please retain this receipt.</div>

    <div class="center" style="margin-top:8px">
      <img src="${barcodeUrl}" style="max-width:100%;height:45px" alt="${ticketNum}" />
      <div style="font-size:9px;margin-top:2px;font-weight:bold">${ticketNum}</div>
    </div>
  </body></html>`;
}

export async function generateAssetLabel(asset, client) {
  const assetTag = (asset.asset_tag || asset.id?.slice(-6).toUpperCase() || 'N/A').toUpperCase();
  const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(assetTag)}`;
  const clientName = client?.company_name || '—';
  const status = asset.status || 'Active';
  const statusColors = {
    Active: '#16a34a', Inactive: '#64748b', 'In Repair': '#ca8a04',
    Retired: '#64748b', 'Lost/Stolen': '#dc2626', Donor: '#7c3aed',
  };
  const statusColor = statusColors[status] || '#475569';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        @media print {
          * { margin: 0; padding: 0; }
          body { width: 4in; height: 3in; padding: 0.12in; box-sizing: border-box; }
        }
        body {
          width: 4in;
          height: 3in;
          padding: 0.12in;
          box-sizing: border-box;
          font-family: Arial, Helvetica, sans-serif;
          display: flex;
          flex-direction: column;
          line-height: 1.15;
          color: #000;
        }
        .company {
          text-align: center;
          font-size: 9pt;
          font-weight: bold;
          letter-spacing: 0.5px;
          text-transform: uppercase;
          border-bottom: 1px solid #000;
          padding-bottom: 0.04in;
          margin-bottom: 0.06in;
        }
        .ref-label {
          text-align: center;
          font-size: 7pt;
          color: #555;
          letter-spacing: 1px;
          text-transform: uppercase;
        }
        .ref-no {
          text-align: center;
          font-size: 22pt;
          font-weight: bold;
          letter-spacing: 1px;
          margin: 0.01in 0 0.04in;
        }
        .barcode {
          text-align: center;
          margin: 0.02in 0;
        }
        .barcode img {
          height: 0.55in;
          max-width: 100%;
        }
        .barcode-text {
          text-align: center;
          font-size: 8pt;
          font-weight: bold;
          letter-spacing: 1px;
          margin-top: 0.02in;
        }
        .divider {
          border: none;
          border-top: 0.6px solid #000;
          margin: 0.06in 0;
        }
        .details {
          font-size: 9pt;
          flex: 1;
        }
        .details .row {
          display: flex;
          margin: 0.01in 0;
        }
        .details .lbl {
          font-weight: bold;
          width: 0.85in;
          flex-shrink: 0;
        }
        .details .val {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .status-bar {
          text-align: center;
          margin-top: 0.06in;
        }
        .status-badge {
          display: inline-block;
          font-size: 11pt;
          font-weight: bold;
          color: #fff;
          background: ${statusColor};
          padding: 0.03in 0.25in;
          border-radius: 3px;
          letter-spacing: 0.5px;
        }
      </style>
    </head>
    <body>
      <div class="ref-label">Asset Ref No</div>
      <div class="ref-no">${assetTag}</div>

      <div class="barcode">
        <img src="${barcodeUrl}" alt="barcode">
      </div>

      <hr class="divider">

      <div class="details">
        <div class="row"><span class="lbl">Name:</span><span class="val">${(asset.name || '—').substring(0, 38)}</span></div>
        <div class="row"><span class="lbl">Type:</span><span class="val">${asset.asset_type || '—'}</span></div>
        ${asset.manufacturer ? `<div class="row"><span class="lbl">Mfr:</span><span class="val">${(asset.manufacturer + (asset.model ? ' ' + asset.model : '')).substring(0, 38)}</span></div>` : ''}
        ${asset.serial_number ? `<div class="row"><span class="lbl">Serial:</span><span class="val">${asset.serial_number.substring(0, 30)}</span></div>` : ''}
        <div class="row"><span class="lbl">Client:</span><span class="val">${clientName.substring(0, 32)}</span></div>
      </div>

      <div class="status-bar">
        <span class="status-badge">${status}</span>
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

export async function printLabel(labelHtml, copies) {
  // Use saved print settings for labels (paper size, printer hint, copies)
  const { printWithSettings, getPrintSettings } = await import("./printWithSettings.js");
  if (copies) {
    const cfg = await getPrintSettings("labels");
    await printWithSettings(labelHtml, "labels", { ...cfg, copies });
  } else {
    await printWithSettings(labelHtml, "labels");
  }
}
/**
 * Print a ticket label. When Settings → Printing → Labels has a "Print directly to"
 * printer, the server builds the label PDF and sends it straight to that printer —
 * no browser print window. Otherwise (or if that fails and the user agrees) it falls
 * back to the browser print window.
 * Returns true when the label was sent directly.
 */
export async function printTicketLabel(ticket, client, { quiet = false, copies } = {}) {
  const { getPrintSettings } = await import("./printWithSettings.js");
  const cfg = await getPrintSettings("labels");
  if (cfg.direct_printer_uri && ticket?.id) {
    try {
      const res = await base44.functions.invoke("labelPrint", { action: "ticket", ticket_id: ticket.id, copies: copies || cfg.copies || 1 });
      if (res.data?.success) return true;
      throw new Error(res.data?.error || "No reply from the label printer");
    } catch (e) {
      const msg = e?.response?.data?.error || e.message;
      if (quiet || !window.confirm(`Couldn't print the label directly:\n${msg}\n\nPrint it through the browser instead?`)) {
        if (quiet) throw new Error(msg);
        return false;
      }
    }
  }
  const barcodeUrl = await generateBarcodeUrl(ticket.ticket_number || "N/A");
  const html = await generateTicketLabel(ticket, client, barcodeUrl);
  await printLabel(html, copies);
  return false;
}
