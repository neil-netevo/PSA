// PDF for a ClientDocument (jsPDF, A4): a branded cover band, an optional rating, a summary,
// figure tiles and headed sections of text and items. Used for client-facing reports such as
// the Network Tools monitoring report. Content shape:
//   { title, subtitle, period_label, rating: { level, label, note }, summary,
//     stats: [{ label, value }], sections: [{ heading, text, items: [{ title, detail, tag }] }], closing }

import { jsPDF } from 'npm:jspdf@2.5.1';
import { fetchImageAsBase64 } from './invoicePdf.ts';

const PAGE_W = 210, PAGE_H = 297, M = 16, W = PAGE_W - M * 2;
const GREY = '#64748B', INK = '#0F172A', LIGHT = '#F1F5F9';
export const LEVEL_COLOUR: Record<string, string> = { good: '#16A34A', fair: '#D97706', poor: '#EA580C', critical: '#DC2626' };
const TAG_COLOUR: Record<string, string> = {
  urgent: '#DC2626', high: '#DC2626', now: '#DC2626', 'act now': '#DC2626',
  medium: '#D97706', soon: '#D97706', recommended: '#D97706',
  low: '#2563EB', later: '#2563EB', optional: '#2563EB', 'no action needed': '#16A34A', done: '#16A34A', fixed: '#16A34A',
};

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
/** The standard PDF fonts only cover Latin-1/cp1252; swap anything else for plain text. */
const clean = (s: unknown) => String(s ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/…/g, '...').replace(/[•●]/g, '-').replace(/→/g, '->').replace(/≥/g, '>=').replace(/≤/g, '<=')
  .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');

export async function buildClientDocPdf(c: any, company: any, theme: { primary: string; secondary: string; accent: string }, clientName: string) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const primary = rgb(theme.primary), secondary = rgb(theme.secondary), accent = rgb(theme.accent);
  let y = M;
  const color = (x: [number, number, number] | string) => (typeof x === 'string' ? rgb(x) : x);
  const text = (t: string, x: number, yy: number, o: { size?: number; bold?: boolean; color?: any; align?: 'left' | 'right' | 'center' } = {}) => {
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal').setFontSize(o.size ?? 10).setTextColor(...color(o.color ?? INK));
    doc.text(clean(t), x, yy, o.align ? { align: o.align } : undefined);
  };
  const ensure = (h: number) => { if (y + h > PAGE_H - 18) { doc.addPage(); y = M + 4; } };
  const lines = (t: string, size: number, width: number, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size);
    return clean(t).split(/\n+/).flatMap((p) => doc.splitTextToSize(p, width) as string[]);
  };
  const para = (t: string, o: { size?: number; color?: any; indent?: number; gap?: number; bold?: boolean } = {}) => {
    if (!String(t ?? '').trim()) return;
    const size = o.size ?? 10, lh = size * 0.45, x = M + (o.indent ?? 0);
    for (const block of clean(t).split(/\n+/)) {
      for (const line of lines(block, size, W - (o.indent ?? 0), o.bold)) {
        ensure(lh + 1);
        text(line, x, y, { size, color: o.color, bold: o.bold });
        y += lh;
      }
      y += o.gap ?? 2;
    }
  };
  const heading = (t: string) => {
    ensure(24);
    y += 3;
    doc.setFillColor(...primary).rect(M, y - 4.5, 2, 6, 'F');
    text(t, M + 5, y, { size: 14, bold: true, color: secondary });
    y += 8;
  };

  // ------------------------------------------------------------ cover band
  doc.setFillColor(...primary).rect(0, 0, PAGE_W, 46, 'F');
  const logo = company.company_logo_url ? await fetchImageAsBase64(company.company_logo_url) : null;
  let lg: { w: number; h: number; boxW: number; boxH: number } | null = null;
  if (logo) {
    try {
      const props = doc.getImageProperties(logo.dataUrl);
      const ratio = props.width / props.height || 1;
      let h = 18, w = h * ratio; if (w > 40) { w = 40; h = w / ratio; }
      lg = { w, h, boxW: w + 10, boxH: Math.max(h + 8, 16) };
    } catch { /* logo is optional */ }
  }
  const tx = M + (lg ? lg.boxW + 8 : 0), titleW = W - (tx - M);
  const title = c.title || 'Report';
  let tSize = 18;
  doc.setFont('helvetica', 'bold');
  while (tSize > 13 && doc.setFontSize(tSize).getTextWidth(clean(title)) > titleW) tSize -= 0.5;
  const tLines = lines(title, tSize, titleW, true).slice(0, 2);
  let ty = tLines.length > 1 ? 13 : 17;
  if (lg && logo) {
    const boxY = ty - tSize * 0.3528 * 0.718;
    try {
      doc.setFillColor(255, 255, 255).roundedRect(M, boxY, lg.boxW, lg.boxH, 2, 2, 'F');
      doc.addImage(logo.dataUrl, logo.mime.includes('png') ? 'PNG' : 'JPEG', M + 5, boxY + (lg.boxH - lg.h) / 2, lg.w, lg.h, undefined, 'FAST');
    } catch { /* logo is optional */ }
  }
  for (const l of tLines) { text(l, tx, ty, { size: tSize, bold: true, color: '#FFFFFF' }); ty += tSize * 0.42; }
  const sub = c.subtitle || clientName;
  if (sub) text(lines(sub, 12, titleW)[0] || '', tx, ty + 5, { size: 12, color: '#FFFFFF' });
  if (c.period_label) text(c.period_label, tx, ty + 12, { size: 10, color: '#FFFFFF' });
  y = 56;

  // ------------------------------------------------------------ rating
  const lvl = c.rating?.level;
  if (lvl && LEVEL_COLOUR[lvl]) {
    const col = rgb(LEVEL_COLOUR[lvl]);
    const note = lines(c.rating.note || '', 9.5, W - 14);
    const h = 13 + note.length * 4.3;
    doc.setFillColor(...rgb(LIGHT)).roundedRect(M, y, W, h, 2, 2, 'F');
    doc.setFillColor(...col).roundedRect(M, y, 3, h, 1, 1, 'F');
    text('Overall network health', M + 8, y + 6, { size: 8.5, color: GREY });
    text(c.rating.label || lvl, M + 50, y + 6.3, { size: 12, bold: true, color: col });
    note.forEach((l, i) => text(l, M + 8, y + 12 + i * 4.3, { size: 9.5 }));
    y += h + 6;
  }

  // ------------------------------------------------------------ summary
  if (c.summary) { heading('Summary'); para(c.summary, { size: 10.5, gap: 3 }); }

  // ------------------------------------------------------------ figures
  const stats = (c.stats || []).filter((s: any) => s?.label);
  if (stats.length) {
    y += 2;
    const per = Math.min(4, stats.length), gap = 3, w = (W - gap * (per - 1)) / per, h = 18;
    for (let i = 0; i < stats.length; i += per) {
      ensure(h + 3);
      stats.slice(i, i + per).forEach((s: any, j: number) => {
        const x = M + j * (w + gap);
        doc.setFillColor(...rgb(LIGHT)).roundedRect(x, y, w, h, 2, 2, 'F');
        text(lines(s.label, 8, w - 6)[0] || '', x + 3, y + 5.5, { size: 8, color: GREY });
        let vs = 14; doc.setFont('helvetica', 'bold');
        while (vs > 9 && doc.setFontSize(vs).getTextWidth(clean(s.value)) > w - 6) vs -= 0.5;
        text(String(s.value ?? ''), x + 3, y + 13.5, { size: vs, bold: true });
      });
      y += h + 3;
    }
    y += 2;
  }

  // ------------------------------------------------------------ sections
  for (const s of c.sections || []) {
    if (!s?.heading && !s?.text && !(s?.items || []).length) continue;
    if (s.heading) heading(s.heading);
    if (s.text) para(s.text, { gap: 3 });
    for (const it of s.items || []) {
      const tag = String(it.tag || '').trim();
      const titleLines = lines(it.title || '', 10.5, W - 10 - (tag ? 32 : 0), true);
      const detail = lines(it.detail || '', 9.5, W - 10);
      ensure(titleLines.length * 4.8 + Math.min(detail.length, 3) * 4.3 + 4);
      const top = y;
      titleLines.forEach((l, i) => text(l, M + 6, y + i * 4.8, { size: 10.5, bold: true }));
      if (tag) {
        const tc = rgb(TAG_COLOUR[tag.toLowerCase()] || GREY);
        doc.setFont('helvetica', 'bold').setFontSize(7.5);
        const tw = doc.getTextWidth(clean(tag.toUpperCase())) + 5;
        doc.setDrawColor(...tc).setLineWidth(0.3).roundedRect(PAGE_W - M - tw, y - 3.6, tw, 5, 1, 1, 'S');
        text(tag.toUpperCase(), PAGE_W - M - tw / 2, y, { size: 7.5, bold: true, color: tc, align: 'center' });
      }
      y += titleLines.length * 4.8;
      for (const l of detail) { ensure(5); text(l, M + 6, y, { size: 9.5, color: '#334155' }); y += 4.3; }
      doc.setFillColor(...accent).rect(M + 1.5, top - 3.5, 1, Math.max(4, y - top + 1.5), 'F');
      y += 4;
    }
  }

  if (c.closing) { y += 2; para(c.closing, { size: 10, gap: 3 }); }

  // ------------------------------------------------------------ footer on every page
  const pages = doc.getNumberOfPages();
  const foot = [company.company_name, clientName ? `Prepared for ${clientName}` : '', c.period_label].filter(Boolean).join('  |  ');
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...accent).setLineWidth(0.3).line(M, PAGE_H - 12, PAGE_W - M, PAGE_H - 12);
    text(lines(foot, 7.5, W - 25)[0] || '', M, PAGE_H - 7.5, { size: 7.5, color: GREY });
    text(`Page ${i} of ${pages}`, PAGE_W - M, PAGE_H - 7.5, { size: 7.5, color: GREY, align: 'right' });
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
