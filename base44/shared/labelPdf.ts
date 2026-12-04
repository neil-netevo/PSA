// Ticket label as a PDF sized exactly for DYMO 30334 (2.25 x 1.25 in = 162 x 90 pt).
import { jsPDF } from 'npm:jspdf@2.5.1';
import { code128B } from './code128.ts';

export const LABEL_W = 162;
export const LABEL_H = 90;

export interface TicketLabel {
  ticketNumber: string;
  clientName?: string;
  phone?: string;
  title?: string;
  priority?: string;
}

// Shorten text to fit a width, adding "…" when cut
function fit(doc: jsPDF, text: string, maxW: number): string {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  if (doc.getTextWidth(t) <= maxW) return t;
  while (t.length > 1 && doc.getTextWidth(t + '…') > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

// One page per label: copies are separate pages, so every printer driver prints them all
export function buildTicketLabelPdf(l: TicketLabel, copies = 1): Uint8Array {
  const doc = new jsPDF({ unit: 'pt', format: [LABEL_W, LABEL_H], orientation: 'landscape' });
  const n = Math.max(1, Math.min(20, Math.floor(copies) || 1));
  for (let i = 0; i < n; i++) {
    if (i > 0) doc.addPage([LABEL_W, LABEL_H], 'landscape');
    drawTicketLabel(doc, l);
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

function drawTicketLabel(doc: jsPDF, l: TicketLabel) {
  const M = 5;                       // side margin
  const W = LABEL_W - M * 2;
  doc.setTextColor(0, 0, 0);

  // Barcode across the top
  const code = String(l.ticketNumber || '').trim();
  if (code) {
    const modules = code128B(code);
    const total = modules.reduce((a, b) => a + b, 0) + 20; // + quiet zones
    const mw = Math.min(1.6, W / total);
    let x = M + (W - (total - 20) * mw) / 2;
    doc.setFillColor(0, 0, 0);
    modules.forEach((w, i) => { if (i % 2 === 0) doc.rect(x, 4, w * mw, 17, 'F'); x += w * mw; });
  }

  doc.setLineWidth(0.6);
  doc.line(M, 24, LABEL_W - M, 24);

  // Ticket number
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text(fit(doc, code.toUpperCase() || 'N/A', W), LABEL_W / 2, 41, { align: 'center' });
  doc.line(M, 46, LABEL_W - M, 46);

  // Client, phone + priority, title (up to 2 lines)
  let y = 55;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(fit(doc, l.clientName || 'Walk-in', W), M, y);
  y += 9.5;
  doc.setFontSize(8.5);
  const pri = String(l.priority || '').trim();
  if (pri) {
    doc.setFont('helvetica', 'bold');
    doc.text(fit(doc, pri, 50), LABEL_W - M, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
  }
  if (l.phone) doc.text(fit(doc, l.phone, pri ? W - 55 : W), M, y);
  if (l.phone || pri) y += 9;

  const title = String(l.title || '').replace(/\s+/g, ' ').trim();
  if (title) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const lines: string[] = doc.splitTextToSize(title, W);
    const room = Math.max(1, Math.floor((LABEL_H - 3 - y) / 8) + 1);
    const shown = lines.slice(0, room);
    if (lines.length > room) shown[room - 1] = fit(doc, shown[room - 1] + ' ' + lines.slice(room).join(' '), W);
    shown.forEach((line, i) => doc.text(line, M, y + i * 8));
  }
}
