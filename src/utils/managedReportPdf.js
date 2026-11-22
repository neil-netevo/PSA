import { jsPDF } from "jspdf";

const healthColor = (score) => {
  if (score >= 80) return [6, 95, 70];
  if (score >= 60) return [146, 64, 14];
  return [153, 27, 27];
};

const priorityColor = (p) => ({
  Critical: [220, 38, 38],
  High: [234, 88, 12],
  Medium: [37, 99, 235],
  Low: [22, 163, 74],
})[p] || [100, 100, 100];

function addWrappedText(doc, text, x, y, maxWidth, lineHeight = 5) {
  const lines = doc.splitTextToSize(String(text || ""), maxWidth);
  doc.text(lines, x, y);
  return y + lines.length * lineHeight;
}

function addSectionHeader(doc, title, y) {
  doc.setFillColor(30, 58, 95);
  doc.rect(0, y, 210, 8, "F");
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.text(title.toUpperCase(), 8, y + 5.5);
  doc.setFont("helvetica", "normal");
  return y + 12;
}

function checkPageBreak(doc, y, needed = 20) {
  if (y + needed > 280) {
    doc.addPage();
    return 15;
  }
  return y;
}

export function generateManagedReportPdf(report, edits) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const margin = 12;
  const pageWidth = 210;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  // ── COVER HEADER ──────────────────────────────────────────────
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 42, "F");

  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.text("Managed Services Review", margin, 16);

  doc.setFontSize(11);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(148, 163, 184);
  doc.text(report.client.name, margin, 24);
  doc.setFontSize(8);
  doc.text(`Generated ${report.report_date}  ·  Period: ${report.period}`, margin, 30);
  if (report.client.address) doc.text(report.client.address, margin, 36);

  // Health score circle
  if (report.ai_review?.overall_health_score != null) {
    const score = report.ai_review.overall_health_score;
    const [r, g, b] = healthColor(score);
    doc.setFillColor(r, g, b);
    doc.circle(187, 20, 12, "F");
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.text(String(score), 187, 22, { align: "center" });
    doc.setFontSize(6);
    doc.text("HEALTH", 187, 27, { align: "center" });
    doc.setFont("helvetica", "normal");
  }

  y = 50;

  // ── EXECUTIVE SUMMARY ────────────────────────────────────────
  const summary = edits?.executive_summary ?? report.ai_review?.executive_summary;
  if (summary) {
    y = addSectionHeader(doc, "Executive Summary", y);
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    y = addWrappedText(doc, summary, margin, y, contentWidth, 5);
    y += 6;
  }

  // ── CONTRACTS ────────────────────────────────────────────────
  if (report.contracts?.length > 0) {
    y = checkPageBreak(doc, y, 30);
    y = addSectionHeader(doc, "Contract & Services", y);
    report.contracts.forEach(c => {
      y = checkPageBreak(doc, y, 14);
      doc.setFontSize(9);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(30, 41, 59);
      doc.text(c.title || "Contract", margin, y);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(37, 99, 235);
      doc.text(`£${(c.value || 0).toFixed(2)}`, pageWidth - margin, y, { align: "right" });
      y += 5;
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`${c.billing_cycle || ""} · Expires: ${c.end_date || "N/A"}`, margin, y);
      y += 7;
    });
    y += 2;
  }

  // ── FINANCIALS ───────────────────────────────────────────────
  y = checkPageBreak(doc, y, 35);
  y = addSectionHeader(doc, "Financial Summary (Last 12 Months)", y);

  const fMetrics = [
    { label: "Total Billed", value: `£${(report.financials?.total_billed_12m || 0).toFixed(2)}`, color: [30, 41, 59] },
    { label: "Total Paid", value: `£${(report.financials?.total_paid_12m || 0).toFixed(2)}`, color: [22, 163, 74] },
    { label: "Outstanding", value: `£${(report.financials?.outstanding || 0).toFixed(2)}`, color: report.financials?.outstanding > 0 ? [220, 38, 38] : [22, 163, 74] },
  ];
  const colW = contentWidth / 3;
  fMetrics.forEach((m, i) => {
    const x = margin + i * colW;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(x, y, colW - 2, 18, 2, 2, "F");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(m.label, x + 4, y + 6);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...m.color);
    doc.text(m.value, x + 4, y + 14);
    doc.setFont("helvetica", "normal");
  });
  y += 22;

  if (report.financials?.overdue_count > 0) {
    doc.setFillColor(254, 226, 226);
    doc.roundedRect(margin, y, contentWidth, 8, 2, 2, "F");
    doc.setFontSize(8);
    doc.setTextColor(153, 27, 27);
    doc.text(`⚠ ${report.financials.overdue_count} overdue invoice(s) — please contact us to arrange payment.`, margin + 3, y + 5.5);
    y += 12;
  }
  y += 2;

  // ── SUPPORT ──────────────────────────────────────────────────
  y = checkPageBreak(doc, y, 35);
  y = addSectionHeader(doc, "Support Activity (Last 30 Days)", y);
  const sMetrics = [
    { label: "Open Tickets", value: String(report.support?.open_tickets ?? 0), color: report.support?.open_tickets > 0 ? [234, 88, 12] : [22, 163, 74] },
    { label: "Raised (30d)", value: String(report.support?.tickets_last_30d ?? 0), color: [30, 41, 59] },
    { label: "Resolved (30d)", value: String(report.support?.resolved_last_30d ?? 0), color: [22, 163, 74] },
  ];
  sMetrics.forEach((m, i) => {
    const x = margin + i * colW;
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(x, y, colW - 2, 18, 2, 2, "F");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(m.label, x + 4, y + 6);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...m.color);
    doc.text(m.value, x + 4, y + 14);
    doc.setFont("helvetica", "normal");
  });
  y += 22;
  if (report.support?.critical_open > 0) {
    doc.setFillColor(254, 226, 226);
    doc.roundedRect(margin, y, contentWidth, 8, 2, 2, "F");
    doc.setFontSize(8);
    doc.setTextColor(153, 27, 27);
    doc.text(`🔴 ${report.support.critical_open} CRITICAL ticket(s) open — please contact us immediately.`, margin + 3, y + 5.5);
    y += 12;
  }
  y += 2;

  // ── SECURITY ─────────────────────────────────────────────────
  if (report.security) {
    y = checkPageBreak(doc, y, 35);
    y = addSectionHeader(doc, "Security Overview (ThreatDown)", y);
    if (report.security.active_infection) {
      doc.setFillColor(254, 202, 202);
      doc.roundedRect(margin, y, contentWidth, 10, 2, 2, "F");
      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(153, 27, 27);
      doc.text(`ACTIVE THREAT — ${report.security.infected_devices ?? report.security.pcs_infected_24h} device(s) have a threat not yet removed. Contact us urgently.`, margin + 3, y + 6.5);
      doc.setFont("helvetica", "normal");
      y += 14;
    }
    const secMetrics = [
      { label: "Protected Devices", value: String(report.security.total_managed || 0), color: [30, 41, 59] },
      { label: "Threats Stopped (30d)", value: String(report.security.threats_30d ?? report.security.pcs_infected_24h ?? 0), color: [30, 41, 59] },
      { label: "Status", value: report.security.active_infection ? "Action Needed" : "Protected", color: report.security.active_infection ? [220, 38, 38] : [22, 163, 74] },
    ];
    secMetrics.forEach((m, i) => {
      const x = margin + i * colW;
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(x, y, colW - 2, 18, 2, 2, "F");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(m.label, x + 4, y + 6);
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...m.color);
      doc.text(m.value, x + 4, y + 14);
      doc.setFont("helvetica", "normal");
    });
    y += 22;
  }

  // ── DEVICE REVIEWS ───────────────────────────────────────────
  if (report.ai_review?.device_reviews?.length > 0) {
    y = checkPageBreak(doc, y, 20);
    y = addSectionHeader(doc, "Device Health & AI Analysis", y);

    report.ai_review.device_reviews.forEach((d, idx) => {
      y = checkPageBreak(doc, y, 40);

      // Device header bar
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, contentWidth, 10, "FD");

      doc.setFontSize(9);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(30, 41, 59);
      doc.text(d.device_name || `Device ${idx + 1}`, margin + 3, y + 6.5);

      // Health score badge
      if (d.health_score != null) {
        const [r, g, b] = healthColor(d.health_score);
        doc.setFillColor(r, g, b);
        doc.roundedRect(pageWidth - margin - 28, y + 1.5, 26, 7, 2, 2, "F");
        doc.setFontSize(7);
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.text(`${d.health_score}/100`, pageWidth - margin - 15, y + 6.5, { align: "center" });
      }

      // Priority badge
      if (d.priority) {
        const [r, g, b] = priorityColor(d.priority);
        doc.setFontSize(7);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(r, g, b);
        doc.text(d.priority, pageWidth - margin - 38, y + 6.5, { align: "right" });
      }

      doc.setFont("helvetica", "normal");
      y += 13;

      // Overview text (use edited version if available)
      const overview = edits?.device_overviews?.[idx] ?? d.overview;
      if (overview) {
        doc.setFontSize(8);
        doc.setTextColor(55, 65, 81);
        y = addWrappedText(doc, overview, margin + 2, y, contentWidth - 4, 4.5);
        y += 3;
      }

      // Recommendations (use edited version if available)
      const recs = edits?.device_recommendations?.[idx] ?? d.recommendations;
      if (recs?.length > 0) {
        y = checkPageBreak(doc, y, 10);
        doc.setFontSize(7.5);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(37, 99, 235);
        doc.text("Recommendations:", margin + 2, y);
        doc.setFont("helvetica", "normal");
        y += 4;
        recs.forEach(rec => {
          y = checkPageBreak(doc, y, 8);
          doc.setFontSize(7.5);
          doc.setTextColor(71, 85, 105);
          y = addWrappedText(doc, `• ${rec}`, margin + 4, y, contentWidth - 8, 4);
          y += 1;
        });
      }
      y += 5;
    });
  }

  // ── FOOTER ───────────────────────────────────────────────────
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 288, pageWidth - margin, 288);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`Generated by ${report.company_name || "PSA"}`, margin, 293);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, 293, { align: "right" });
  }

  const clientSlug = (report.client.name || "client").replace(/\s+/g, "-");
  doc.save(`Managed-Report-${clientSlug}-${report.report_date.replace(/\//g, "-")}.pdf`);
}