// PDF for the Executive Security & Performance Report (jsPDF, A4). Built from a SecurityReport's
// frozen data plus the reviewed text; sections whose data has show: false are left out.

import { jsPDF } from 'npm:jspdf@2.5.1';
import { fetchImageAsBase64 } from './invoicePdf.ts';

const PAGE_W = 210, PAGE_H = 297, M = 16, W = PAGE_W - M * 2;
const RAG: Record<string, string> = { green: '#16A34A', amber: '#D97706', red: '#DC2626' };
const RAG_LABEL: Record<string, string> = { green: 'Good', amber: 'Needs attention', red: 'At risk' };
const GREY = '#64748B', INK = '#0F172A', LIGHT = '#F1F5F9';
const PART_LABEL: Record<string, string> = {
  coverage: 'Protection coverage', vulns: 'Critical/high vulnerabilities', patch: 'Patching', sla: 'Service levels (SLA)',
};

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const ragOf = (v: number | null | undefined) => (v == null ? null : v >= 80 ? 'green' : v >= 60 ? 'amber' : 'red');
const monthShort = (p: string) => {
  const [y, m] = p.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
};
/** The standard PDF fonts only cover Latin-1/cp1252; swap anything else for plain text. */
const clean = (s: unknown) => String(s ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/…/g, '...').replace(/[•●]/g, '-').replace(/→/g, '->')
  .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, '');

export async function buildSecurityReportPdf(report: any, company: any, theme: { primary: string; secondary: string; accent: string }) {
  const d = report.data;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const primary = rgb(theme.primary), secondary = rgb(theme.secondary), accent = rgb(theme.accent);
  let y = M;

  const color = (c: [number, number, number] | string) => (typeof c === 'string' ? rgb(c) : c);
  const text = (t: string, x: number, yy: number, o: { size?: number; bold?: boolean; color?: any; align?: 'left' | 'right' | 'center' } = {}) => {
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal').setFontSize(o.size ?? 10).setTextColor(...color(o.color ?? INK));
    doc.text(clean(t), x, yy, o.align ? { align: o.align } : undefined);
  };
  const ensure = (h: number) => { if (y + h > PAGE_H - 18) { doc.addPage(); y = M + 4; } };
  const para = (t: string, o: { size?: number; color?: any; indent?: number; gap?: number } = {}) => {
    const size = o.size ?? 10, lh = size * 0.45, x = M + (o.indent ?? 0);
    doc.setFont('helvetica', 'normal').setFontSize(size);
    for (const block of clean(t).split(/\n+/)) {
      for (const line of doc.splitTextToSize(block, W - (o.indent ?? 0))) {
        ensure(lh + 1);
        text(line, x, y, { size, color: o.color });
        y += lh;
      }
      y += o.gap ?? 2;
    }
  };
  const heading = (t: string) => {
    ensure(22);
    y += 3;
    doc.setFillColor(...primary).rect(M, y - 4.5, 2, 6, 'F');
    text(t, M + 5, y, { size: 14, bold: true, color: secondary });
    y += 8;
  };
  /** Small heading; `keep` = space to keep with it so it isn't left alone at the foot of a page. */
  const sub = (t: string, keep = 10) => { ensure(Math.max(10, keep)); text(t, M, y, { size: 9.5, bold: true, color: GREY }); y += 5; };
  const barsKeep = (n: number) => 8 + Math.min(n, 3) * 6.5;
  const tiles = (items: { label: string; value: string; hint?: string; color?: string }[]) => {
    const per = Math.min(4, items.length || 1), gap = 3, w = (W - gap * (per - 1)) / per, h = 20;
    for (let i = 0; i < items.length; i += per) {
      ensure(h + 3);
      items.slice(i, i + per).forEach((it, j) => {
        const x = M + j * (w + gap);
        doc.setFillColor(...rgb(LIGHT)).roundedRect(x, y, w, h, 2, 2, 'F');
        text(it.label, x + 3, y + 5.5, { size: 8, color: GREY });
        text(it.value, x + 3, y + 13, { size: 15, bold: true, color: it.color ?? INK });
        if (it.hint) text(it.hint, x + 3, y + 17.5, { size: 7, color: GREY });
      });
      y += h + 3;
    }
    y += 1;
  };
  const names = (label: string, list: string[], empty = 'None') => {
    sub(label, 15);
    para(list?.length ? list.join(', ') : empty, { size: 9.5 });
  };
  /** Horizontal bars, values labelled. */
  const bars = (items: { label: string; value: number }[], barColor = primary) => {
    if (!items.length) return;
    const max = Math.max(...items.map((i) => i.value), 1), labelW = 55, barW = W - labelW - 15;
    for (const it of items) {
      ensure(7);
      text(it.label.length > 34 ? it.label.slice(0, 33) + '...' : it.label, M, y + 3.5, { size: 8.5 });
      doc.setFillColor(...rgb(LIGHT)).rect(M + labelW, y, barW, 4.5, 'F');
      doc.setFillColor(...barColor).rect(M + labelW, y, Math.max(0.8, (it.value / max) * barW), 4.5, 'F');
      text(String(it.value), M + labelW + barW + 2, y + 3.5, { size: 8.5, bold: true });
      y += 6.5;
    }
    y += 2;
  };
  /** Month columns for a 0–100 score; blank months shown as "-". */
  const trend = (points: { period: string; score: number | null }[]) => {
    const known = points.filter((p) => p.score != null);
    if (known.length < 2) return;
    sub('Score over the last six months', 45);
    const h = 26, colW = W / points.length, top = y;
    points.forEach((p, i) => {
      const x = M + i * colW + colW * 0.25, w = colW * 0.5;
      if (p.score != null) {
        const bh = (p.score / 100) * h;
        doc.setFillColor(...rgb(RAG[ragOf(p.score)!])).rect(x, top + h - bh, w, bh, 'F');
        text(String(p.score), x + w / 2, top + h - bh - 1.5, { size: 8, bold: true, align: 'center' });
      } else text('-', x + w / 2, top + h - 1, { size: 8, color: GREY, align: 'center' });
      text(monthShort(p.period), x + w / 2, top + h + 4.5, { size: 8, color: GREY, align: 'center' });
    });
    y = top + h + 9;
  };

  // ------------------------------------------------------------ cover
  doc.setFillColor(...primary).rect(0, 0, PAGE_W, 46, 'F');
  const logo = company.company_logo_url ? await fetchImageAsBase64(company.company_logo_url) : null;
  // Measured first, drawn once the title is placed so its top lines up with the heading.
  let lg: { w: number; h: number; boxW: number; boxH: number } | null = null;
  if (logo) {
    try {
      const props = doc.getImageProperties(logo.dataUrl);
      const ratio = props.width / props.height || 1;
      // Fits wide wordmarks and square marks alike: at most 40 x 18 mm.
      let h = 18, w = h * ratio; if (w > 40) { w = 40; h = w / ratio; }
      lg = { w, h, boxW: w + 10, boxH: Math.max(h + 8, 16) };
    } catch { /* logo is optional */ }
  }
  const logoBoxW = lg?.boxW || 0;
  // Logo top left; the title starts to its right. Shrink to fit, then wrap if it still doesn't.
  const tx = M + (logoBoxW ? logoBoxW + 8 : 0);
  const titleW = W - (tx - M);
  const fit = (t: string, max: number, min: number, bold = false) => {
    let size = max;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    while (size > min && doc.setFontSize(size).getTextWidth(clean(t)) > titleW) size -= 0.5;
    return size;
  };
  const title = 'Executive Security & Performance Report';
  const tSize = fit(title, 17, 13, true);
  doc.setFont('helvetica', 'bold').setFontSize(tSize);
  const tLines: string[] = doc.getTextWidth(title) > titleW ? doc.splitTextToSize(title, titleW) : [title];
  let ty = tLines.length > 1 ? 13 : 17;
  if (lg && logo) {
    // Top of the white box level with the top of the heading's capitals (Helvetica cap height 0.718 em).
    const boxY = ty - tSize * 0.3528 * 0.718;
    try {
      doc.setFillColor(255, 255, 255).roundedRect(M, boxY, lg.boxW, lg.boxH, 2, 2, 'F');
      doc.addImage(logo.dataUrl, logo.mime.includes('png') ? 'PNG' : 'JPEG', M + 5, boxY + (lg.boxH - lg.h) / 2, lg.w, lg.h, undefined, 'FAST');
    } catch { /* logo is optional */ }
  }
  for (const l of tLines) { text(l, tx, ty, { size: tSize, bold: true, color: '#FFFFFF' }); ty += tSize * 0.42; }
  const nSize = fit(d.client.name, 13, 9);
  text(doc.setFontSize(nSize).getTextWidth(clean(d.client.name)) > titleW ? doc.splitTextToSize(clean(d.client.name), titleW)[0] : d.client.name, tx, ty + 5, { size: nSize, color: '#FFFFFF' });
  text(d.period_label, tx, ty + 12.5, { size: 11, color: '#FFFFFF' });
  y = 58;

  // Score
  const sc = d.score;
  const r = sc.rating ? rgb(RAG[sc.rating]) : rgb(GREY);
  doc.setDrawColor(...r).setLineWidth(1.6).circle(M + 17, y + 13, 15, 'S');
  if (sc.score != null) {
    text(String(sc.score), M + 17, y + 17, { size: 22, bold: true, color: r, align: 'center' });
    text('out of 100', M + 17, y + 22.5, { size: 6.5, color: GREY, align: 'center' });
  } else text('n/a', M + 17, y + 16, { size: 14, bold: true, color: GREY, align: 'center' });
  const sx = M + 40;
  text('Overall security score', sx, y + 5, { size: 9, color: GREY });
  text(sc.score != null ? RAG_LABEL[sc.rating] : 'Not enough data yet', sx, y + 13, { size: 15, bold: true, color: r });
  const change = sc.change == null ? (sc.score != null ? 'First month scored' : 'A score needs at least two measured areas')
    : sc.change === 0 ? 'No change from last month' : `${sc.change > 0 ? 'Up' : 'Down'} ${Math.abs(sc.change)} from last month (${sc.last_month})`;
  text(change, sx, y + 20, { size: 9, color: GREY });
  y += 36;

  if (report.key_messages?.length) {
    const lines = report.key_messages.map((k: string) => doc.setFontSize(10) && doc.splitTextToSize(clean(k), W - 14));
    const h = 10 + lines.reduce((n: number, l: string[]) => n + l.length * 4.6 + 1.5, 0);
    ensure(h);
    doc.setFillColor(...rgb(LIGHT)).roundedRect(M, y, W, h, 2, 2, 'F');
    doc.setFillColor(...accent).rect(M, y, 1.5, h, 'F');
    text('Key messages', M + 5, y + 6.5, { size: 10, bold: true, color: secondary });
    let ky = y + 12.5;
    for (const l of lines) {
      doc.setFillColor(...primary).circle(M + 6.5, ky - 1.3, 0.9, 'F');
      for (const line of l) { text(line, M + 10, ky, { size: 10 }); ky += 4.6; }
      ky += 1.5;
    }
    y += h + 6;
  }

  if (report.summary_text) { heading('Summary'); para(report.summary_text, { gap: 3 }); }

  if (sc.parts) {
    heading('How the score is made up');
    for (const k of Object.keys(PART_LABEL)) {
      const p = sc.parts[k];
      if (!p) continue;
      ensure(7);
      text(`${PART_LABEL[k] || k} (weight ${p.weight})`, M, y + 3.5, { size: 9.5 });
      if (p.used) {
        const barX = M + 85, barW = W - 85 - 14;
        doc.setFillColor(...rgb(LIGHT)).rect(barX, y, barW, 4.5, 'F');
        doc.setFillColor(...rgb(RAG[ragOf(p.value)!])).rect(barX, y, Math.max(0.8, (p.value / 100) * barW), 4.5, 'F');
        text(`${p.value}%`, barX + barW + 2, y + 3.5, { size: 9, bold: true });
      } else text('Not measured this month', M + 85, y + 3.5, { size: 9, color: GREY });
      y += 7;
    }
    y += 5;
    trend(sc.trend || []);
  }

  // ------------------------------------------------------------ service
  const s = d.service;
  heading('Service performance');
  tiles([
    { label: 'Tickets raised', value: String(s.tickets_raised) },
    { label: 'Tickets resolved', value: String(s.tickets_resolved) },
    { label: 'Resolved within SLA', value: s.sla_pct == null ? '-' : `${s.sla_pct}%`, hint: s.sla_measured ? `${s.sla_met} of ${s.sla_measured}` : 'none with a target', color: s.sla_pct == null ? GREY : RAG[ragOf(s.sla_pct)!] },
    { label: 'Average resolution', value: s.avg_resolution_hours == null ? '-' : `${s.avg_resolution_hours} h`, hint: 'business hours' },
  ]);
  if (s.hours_logged) para(`Engineer time logged this month: ${s.hours_logged} hours.`, { size: 9.5 });
  if (s.top_types?.length) { sub('Tickets by type', barsKeep(s.top_types.length)); bars(s.top_types.map((t: any) => ({ label: t.name, value: t.count }))); }
  if (!s.tickets_raised && !s.tickets_resolved) para('No support tickets were raised or resolved this month.', { size: 9.5, color: GREY });

  // ------------------------------------------------------------ protection
  const p = d.protection;
  if (p?.show) {
    heading('Endpoint protection');
    tiles([
      { label: 'Computers protected', value: p.coverage_pct == null ? '-' : `${p.coverage_pct}%`, hint: `${p.coverage_matched} of ${p.psa_computers} computers`, color: p.coverage_pct == null ? GREY : RAG[ragOf(p.coverage_pct)!] },
      { label: 'Threats detected', value: String(p.detections ?? 0), hint: p.detections_last_month != null ? `${p.detections_last_month} last month` : undefined },
      { label: 'Still active', value: String(p.still_active ?? 0), color: p.still_active ? RAG.red : INK },
      { label: 'Protected endpoints', value: `${p.endpoints_protected}/${p.endpoints_total}` },
    ]);
    names('Computers without protection', p.coverage_gaps, 'None - every computer we manage is protected.');
    if (p.endpoints_stale?.length) names('Not seen for 7 days or more', p.endpoints_stale);
    const cats = Object.entries<number>(p.detections_by_category || {}).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (cats.length) { sub('Threats by type', barsKeep(cats.length)); bars(cats.map(([label, value]) => ({ label, value }))); }
    if (p.notable?.length) {
      sub('Notable incidents');
      for (const n of p.notable) para(`${new Date(n.when).toLocaleDateString('en-GB')} - ${n.device}: ${n.threat || 'threat'} (${n.category || 'unknown'}), ${n.action || n.status}`, { size: 9, indent: 2, gap: 0.5 });
      y += 2;
    }
  }

  // ------------------------------------------------------------ vulnerabilities
  const v = d.vulnerabilities;
  if (v?.show) {
    heading('Vulnerabilities');
    tiles([
      { label: 'Critical', value: String(v.by_severity.critical), color: v.by_severity.critical ? RAG.red : INK },
      { label: 'High', value: String(v.by_severity.high), color: v.by_severity.high ? RAG.amber : INK },
      { label: 'Medium', value: String(v.by_severity.medium) },
      { label: 'Fixed this month', value: String(v.remediated_this_month), hint: v.mean_days_to_remediate != null ? `avg ${v.mean_days_to_remediate} days to fix` : undefined },
    ]);
    if (v.top?.length) {
      sub('Top risks');
      for (const t of v.top) para(`${t.cve} (${t.severity}${t.known_exploited ? ', known to be exploited' : ''}) - ${t.title || ''} - ${t.devices} device(s)`, { size: 9, indent: 2, gap: 0.5 });
      y += 2;
    }
    if (v.accepted?.length) { sub('Accepted risks'); for (const a of v.accepted) para(`${a.cve}: ${a.reason || 'no reason recorded'}`, { size: 9, indent: 2, gap: 0.5 }); }
  }

  // ------------------------------------------------------------ patching
  const pt = d.patching;
  if (pt?.show) {
    heading('Patching and device health');
    tiles([
      { label: 'Up to date on security updates', value: pt.up_to_date_pct == null ? '-' : `${pt.up_to_date_pct}%`, hint: `${pt.devices_total - pt.missing_security.length} of ${pt.devices_total} devices`, color: pt.up_to_date_pct == null ? GREY : RAG[ragOf(pt.up_to_date_pct)!] },
      { label: 'Restart needed', value: String(pt.reboot_required.length) },
      { label: 'Unsupported systems', value: String(pt.unsupported_os.length), color: pt.unsupported_os.length ? RAG.red : INK },
      { label: 'Offline 7+ days', value: String(pt.offline_7d.length) },
    ]);
    names('Missing security updates', pt.missing_security);
    if (pt.reboot_required.length) names('Waiting for a restart to finish updating', pt.reboot_required);
    if (pt.unsupported_os.length) names('Operating system no longer supported', pt.unsupported_os);
  }

  // ------------------------------------------------------------ recommendations
  if (report.recommendations?.length) {
    heading('Recommendations');
    report.recommendations.forEach((rec: any, i: number) => {
      ensure(20);
      text(`${i + 1}. ${rec.title}`, M, y, { size: 10.5, bold: true, color: secondary });
      y += 5;
      para(rec.detail, { size: 9.5, indent: 4, gap: 1 });
      text(`Priority: ${rec.priority}    Effort: ${rec.effort}    Cost: ${rec.cost}`, M + 4, y, { size: 8.5, color: GREY });
      y += 7;
    });
  }

  // ------------------------------------------------------------ footer on every page
  const pages = doc.getNumberOfPages();
  const foot = `${company.company_name || ''}  |  Confidential: prepared for ${d.client.name}  |  ${d.period_label}`;
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...accent).setLineWidth(0.3).line(M, PAGE_H - 12, PAGE_W - M, PAGE_H - 12);
    text(foot, M, PAGE_H - 7.5, { size: 7.5, color: GREY });
    text(`Page ${i} of ${pages}`, PAGE_W - M, PAGE_H - 7.5, { size: 7.5, color: GREY, align: 'right' });
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
