import { jsPDF } from 'npm:jspdf@2.5.1';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';

/**
 * Fetches a remote image and returns a base64 data URL (Deno-compatible).
 */
export async function fetchImageAsBase64(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const mime = res.headers.get('content-type') || 'image/png';
    const b64 = encodeBase64(bytes);
    return { dataUrl: `data:${mime};base64,${b64}`, mime };
  } catch { return null; }
}

/**
 * Strips embedded HTML tags and unescapes common entities so footer/disclaimer
 * text stored as rich HTML renders as clean plain text in the PDF.
 */
function stripHtml(input) {
  if (!input) return '';
  return String(input)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds an invoice PDF (base64) that matches the in-app InvoiceDetail PDF:
 * logo, company header, line items with sub-descriptions, totals, notes,
 * and a footer containing the disclaimer, full payment details and queries text.
 *
 * Shared by sendInvoiceEmail and processRecurringSchedules so every emailed
 * invoice looks identical to the one generated in the invoice detail view.
 */
export async function buildInvoicePdfBase64(inv, client, company = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;
  let y = 18;

  // Pass the result of companyFor(base44, invoice) from shared/company.ts.
  const companyName = company.company_name || '';
  const companyAddress = company.address_one_line ?? String(company.company_address || '').replace(/\n/g, ', ');
  // VAT shows only when this invoice charged it, or the issuing company was VAT registered.
  const withVat = !!company.vat_registered || Number(inv.vat_amount) > 0;
  const regLine = [
    company.company_reg_number ? `REG No. ${company.company_reg_number}` : '',
    withVat && company.vat_registered && company.company_vat_number ? `VAT No. ${company.company_vat_number}` : '',
  ].filter(Boolean).join(' | ');

  const contactLine = [company.company_phone, company.company_email, company.company_website]
    .filter(Boolean).join('  |  ');

  // ── Logo (kept in proportion, max 45 x 20 mm) ──
  let logoH = 0;
  const logo = company.company_logo_url ? await fetchImageAsBase64(company.company_logo_url) : null;
  if (logo) {
    try {
      const fmt = logo.mime.includes('png') ? 'PNG' : 'JPEG';
      const props = doc.getImageProperties(logo.dataUrl);
      const ratio = props.width / props.height || 1;
      let h = 20, w = h * ratio;
      if (w > 45) { w = 45; h = w / ratio; }
      doc.addImage(logo.dataUrl, fmt, margin, y - 6, w, h);
      logoH = h;
    } catch (_) {}
  }

  // ── Company block (left), under the logo ──
  let cy = y - 6 + (logoH ? logoH + 5 : 4);
  doc.setFontSize(11).setFont(undefined, 'bold').setTextColor(0, 0, 0);
  doc.text(companyName, margin, cy); cy += 5;
  doc.setFont(undefined, 'normal').setFontSize(8).setTextColor(80, 80, 80);
  if (companyAddress) { doc.text(companyAddress, margin, cy); cy += 4; }
  if (contactLine) { doc.text(contactLine, margin, cy); cy += 4; }
  if (regLine) { doc.text(regLine, margin, cy); cy += 4; }

  // ── Invoice title block (right) ──
  doc.setFontSize(22).setFont(undefined, 'bold').setTextColor(30, 64, 175);
  doc.text('INVOICE', pageW - margin, y, { align: 'right' });
  doc.setFontSize(13).setTextColor(0, 0, 0);
  doc.text(`#${inv.invoice_number || ''}`, pageW - margin, y + 7, { align: 'right' });
  doc.setFontSize(9).setFont(undefined, 'normal').setTextColor(80, 80, 80);
  doc.text(`Date: ${inv.invoice_date || ''}`, pageW - margin, y + 13, { align: 'right' });
  doc.text(`Due: ${inv.due_date || ''}`, pageW - margin, y + 18, { align: 'right' });
  if (inv.client_po_ref) doc.text(`PO Ref: ${inv.client_po_ref}`, pageW - margin, y + 23, { align: 'right' });

  y = Math.max(y + 36, cy + 3);
  doc.setDrawColor(50, 50, 50).setLineWidth(0.5).line(margin, y, pageW - margin, y);
  y += 6;

  // ── Bill To ──
  doc.setFont(undefined, 'bold').setFontSize(10).setTextColor(0, 0, 0);
  doc.text('Bill To:', margin, y);
  doc.setFont(undefined, 'normal').setFontSize(10);
  doc.text(client?.company_name || client?.first_name || 'Customer', margin, y + 5);
  if (client?.address_line1) doc.text(client.address_line1, margin, y + 10);
  const cityLine = [client?.city, client?.postcode].filter(Boolean).join(' ');
  if (cityLine) doc.text(cityLine, margin, y + 15);

  y += 22;

  // ── Line items table ──
  doc.setFillColor(245, 245, 245).rect(margin, y, contentW, 7, 'F');
  doc.setFont(undefined, 'bold').setFontSize(9).setTextColor(0, 0, 0);
  doc.text('Description', margin + 2, y + 5);
  doc.text('Qty', 128, y + 5, { align: 'right' });
  doc.text('Unit Price', 152, y + 5, { align: 'right' });
  if (withVat) doc.text('VAT%', 170, y + 5, { align: 'right' });
  doc.text('Total', pageW - margin - 2, y + 5, { align: 'right' });
  y += 9;

  doc.setFont(undefined, 'normal').setFontSize(9);
  let linesSum = 0;
  for (const item of (inv.items || [])) {
    // Items are stored as {price, qty} or {unit_price, quantity}; read both.
    const qty = Math.round((Number(item.qty ?? item.quantity) || 0) * 100) / 100 || 1; // up to 2 dp, e.g. 1.5
    const p = Number(item.price);
    const price = (Number.isFinite(p) && p !== 0) ? p : (Number(item.unit_price) || (Number.isFinite(p) ? p : 0));
    const discPct = Math.max(0, Math.min(100, Number(item.discount_percent) || 0));
    const lineTotal = Math.round(price * qty * (1 - discPct / 100) * 100) / 100;
    linesSum += lineTotal;

    const desc = String(item.description || item.name || '');
    const descLines = doc.splitTextToSize(desc, 103);
    let textY = y + 4;
    doc.text(descLines, margin + 2, textY);
    let nextY = textY + descLines.length * 4;

    if (item.short_description) {
      doc.setFontSize(7).setTextColor(120, 120, 120);
      const sd = doc.splitTextToSize(item.short_description, 103);
      doc.text(sd, margin + 2, nextY);
      nextY += sd.length * 3.4;
      doc.setFontSize(9).setTextColor(0, 0, 0);
    }
    if (item.notes && !item.hide_notes_from_pdf) {
      doc.setFontSize(7).setTextColor(120, 120, 120);
      // Notes are rich text from the editor; print the words, not the HTML.
      const plain = String(item.notes).replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{2,}/g, '\n').trim();
      const nd = plain ? doc.splitTextToSize(plain, 103) : [];
      doc.text(nd, margin + 2, nextY);
      nextY += nd.length * 3.4;
      doc.setFontSize(9).setTextColor(0, 0, 0);
    }
    if (discPct > 0) {
      doc.setFontSize(7).setTextColor(185, 28, 28);
      doc.text(`Less ${discPct}% discount (-£${(Math.round(price * qty * 100) / 100 - lineTotal).toFixed(2)})`, margin + 2, nextY);
      nextY += 3.4;
      doc.setFontSize(9).setTextColor(0, 0, 0);
    }

    doc.text(String(qty), 128, y + 4, { align: 'right' });
    doc.text(`£${Number(price).toFixed(2)}`, 152, y + 4, { align: 'right' });
    if (withVat) doc.text(`${item.vat_rate ?? 20}%`, 170, y + 4, { align: 'right' });
    doc.text(`£${lineTotal.toFixed(2)}`, pageW - margin - 2, y + 4, { align: 'right' });
    doc.setDrawColor(220, 220, 220).line(margin, nextY - 1, pageW - margin, nextY - 1);

    const rowH = Math.max(8, nextY - y);
    y += rowH;
    if (y > 245) { doc.addPage(); y = 20; }
  }

  // ── Totals ──
  y += 3;
  const totalsX = 142;
  doc.setFont(undefined, 'normal').setFontSize(10).setTextColor(0, 0, 0);
  // Invoice-level discount (percent or fixed £), taken off the lines after any line discounts.
  const before = Math.round(linesSum * 100) / 100;
  const invPct = Number(inv.invoice_discount_percent) || 0;
  const invDisc = Math.min(before, invPct > 0 ? Math.round(before * invPct / 100 * 100) / 100 : Math.round((Number(inv.invoice_discount_amount) || 0) * 100) / 100);
  if (invDisc > 0) {
    doc.text('Subtotal:', totalsX, y);
    doc.text(`£${before.toFixed(2)}`, pageW - margin - 2, y, { align: 'right' });
    y += 6;
    doc.setTextColor(185, 28, 28).text(`Discount${invPct > 0 ? ` (${invPct}%)` : ''}:`, totalsX, y);
    doc.text(`-£${invDisc.toFixed(2)}`, pageW - margin - 2, y, { align: 'right' });
    doc.setTextColor(0, 0, 0);
    y += 6;
    doc.text('Net:', totalsX, y);
  } else doc.text('Subtotal:', totalsX, y);
  doc.text(`£${(inv.subtotal || 0).toFixed(2)}`, pageW - margin - 2, y, { align: 'right' });
  y += 6;
  if (withVat) {
    doc.text('VAT:', totalsX, y);
    doc.text(`£${(inv.vat_amount || 0).toFixed(2)}`, pageW - margin - 2, y, { align: 'right' });
    y += 3;
  } else y -= 3;
  doc.setDrawColor(50, 50, 50).line(totalsX, y, pageW - margin, y);
  y += 5;
  doc.setFont(undefined, 'bold').text('Total:', totalsX, y);
  doc.text(`£${(inv.total || 0).toFixed(2)}`, pageW - margin - 2, y, { align: 'right' });
  if (inv.amount_paid) {
    y += 6;
    doc.setFont(undefined, 'normal').text('Paid:', totalsX, y);
    doc.text(`£${Number(inv.amount_paid).toFixed(2)}`, pageW - margin - 2, y, { align: 'right' });
    y += 5;
    doc.text('Balance:', totalsX, y);
    doc.text(`£${((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}`, pageW - margin - 2, y, { align: 'right' });
  }

  // ── Notes ──
  if (inv.notes) {
    y += 9;
    doc.setFont(undefined, 'bold').setFontSize(9).text('Notes:', margin, y);
    doc.setFont(undefined, 'normal');
    const nLines = doc.splitTextToSize(inv.notes, contentW);
    doc.text(nLines, margin, y + 5);
    y += 5 + nLines.length * 4;
  }

  // ── Legacy disclaimer image ──
  if (company._disclaimer_img) {
    const { dataUrl, mime } = company._disclaimer_img;
    const imgFormat = mime.includes('png') ? 'PNG' : 'JPEG';
    try { doc.addImage(dataUrl, imgFormat, margin, y + 4, 80, 18); y += 24; } catch (_) {}
  }

  // ── Footer: disclaimer + payment details + queries ──
  // Strip any embedded HTML (e.g. </p>, <br>) from stored settings so the
  // footer/disclaimer renders as clean plain text.
  const disclaimer = stripHtml(company.invoice_disclaimer) ||
    'Cleared payment for all hardware is required prior to the placement of any orders.';
  const queriesText = stripHtml(company.invoice_queries_text) ||
    `Any queries or questions to be raised within 5 days of invoice - ${stripHtml(company.company_email) || ''}\nAll goods remain the property of ${companyName} until payment has been received in full`;

  const bankName = stripHtml(company.bank_name);
  const bankAccountName = stripHtml(company.bank_account_name);
  const bankAccountNumber = stripHtml(company.bank_account_number);
  const bankSortCode = stripHtml(company.bank_sort_code);
  const bankSwift = stripHtml(company.bank_swift_bic);
  const bankIban = stripHtml(company.bank_iban);
  const paymentLink = stripHtml(company.payment_link);

  // Ensure footer starts on a fresh page if not enough room
  if (y > pageH - 55) { doc.addPage(); y = 20; }

  y += 4;
  doc.setDrawColor(50, 50, 50).setLineWidth(0.5).line(margin, y, pageW - margin, y);
  y += 6;

  doc.setFontSize(8).setFont(undefined, 'bold').setTextColor(0, 0, 0);
  doc.text('DISCLAIMER:', margin, y);
  doc.setFont(undefined, 'normal').setTextColor(60, 60, 60);
  const dLines = doc.splitTextToSize(disclaimer, contentW);
  doc.text(dLines, margin, y + 4);
  y += 4 + dLines.length * 3.6 + 3;

  doc.setFont(undefined, 'bold').setTextColor(0, 0, 0).text('PAYMENT DETAILS:', margin, y);
  doc.setFont(undefined, 'normal').setTextColor(60, 60, 60);
  const payParts = [
    bankName && `Bank: ${bankName}`,
    bankAccountName && `Account: ${bankAccountName}`,
    bankAccountNumber && `Acc No: ${bankAccountNumber}`,
    bankSortCode && `Sort: ${bankSortCode}`,
  ].filter(Boolean).join('  |  ');
  if (payParts) {
    const pLines = doc.splitTextToSize(payParts, contentW);
    doc.text(pLines, margin, y + 4);
    y += 4 + pLines.length * 3.6;
  }
  if (bankSwift) { doc.text(`SWIFTBIC: ${bankSwift}`, margin, y + 1); y += 3.6; }
  if (bankIban) { doc.text(`IBAN: ${bankIban}`, margin, y + 1); y += 3.6; }
  if (paymentLink) {
    doc.setTextColor(30, 64, 175);
    doc.textWithLink(`Direct Debit / GoCardless: ${paymentLink}`, margin, y + 1, { url: paymentLink });
    y += 3.6;
  }

  y += 3;
  doc.setFont(undefined, 'bold').setTextColor(0, 0, 0).text('Queries or Corrections:', margin, y);
  doc.setFont(undefined, 'normal').setTextColor(60, 60, 60);
  const qLines = doc.splitTextToSize(queriesText, contentW);
  doc.text(qLines, margin, y + 4);

  const pdfArrayBuffer = doc.output('arraybuffer');
  return encodeBase64(new Uint8Array(pdfArrayBuffer));
}