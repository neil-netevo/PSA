import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Printer, FileDown, Loader2, CheckSquare, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDraggable } from "@/hooks/useDraggable";
import { useCompany } from "@/lib/company";

const PRINT_SECTIONS = [
  { key: "header", label: "Ticket Header (status, priority, client, asset)", defaultOn: true, alwaysOn: true },
  { key: "description", label: "Description / Issue Details", defaultOn: true },
  { key: "parts", label: "Parts & Services", defaultOn: true },
  { key: "accessories", label: "Items Left with Asset", defaultOn: true },
  { key: "intake", label: "Customer Intake Form (with signature)", defaultOn: true },
  { key: "comms", label: "Communications & Notes", defaultOn: false },
  { key: "attachments", label: "Attachments List", defaultOn: false },
  { key: "timer", label: "Time Tracking Summary", defaultOn: false },
  { key: "reminders", label: "Reminders", defaultOn: false },
  { key: "build_test", label: "Build & Test Phases", defaultOn: false },
  { key: "invoices", label: "Linked Invoices", defaultOn: false },
];

function esc(s) {
  if (s == null) return "";
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fmtDate(d) {
  if (!d) return "";
  try { return new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  catch { return String(d); }
}

function stripHtml(html) {
  if (!html) return "";
  let text = html.replace(/<img[^>]*src=["']([^"']+)["'][^>]*\/?>/g, '\n[Image]');
  return text.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').trim();
}

export default function TicketDetailPrintModal({ ticket, client, asset, linkedInvoices, onClose }) {
  const co = useCompany(ticket);
  const { dragHandleProps, modalStyle } = useDraggable();
  const [selected, setSelected] = useState(() =>
    PRINT_SECTIONS.filter(s => s.defaultOn).map(s => s.key)
  );
  const [notes, setNotes] = useState([]);
  const [intakeForm, setIntakeForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    const promises = [];
    if (selected.includes("comms") || selected.includes("intake")) {
      if (ticket?.id) {
        promises.push(
          base44.entities.TicketNote.filter({ ticket_id: ticket.id }, "-created_date").then(setNotes).catch(() => {})
        );
      }
    }
    if (selected.includes("intake") && ticket?.id) {
      promises.push(
        base44.entities.IntakeForm.filter({ ticket_id: ticket.id }, "-created_date", 1)
          .then(r => setIntakeForm(r[0] || null)).catch(() => {})
      );
    }
    Promise.all(promises).finally(() => setLoading(false));
  }, [ticket?.id]);

  const toggle = (key) => {
    if (PRINT_SECTIONS.find(s => s.key === key)?.alwaysOn) return;
    setSelected(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  };

  const generateHtml = () => {
    const ticketNum = ticket.ticket_number || "N/A";
    const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(ticketNum)}`;
    const sections = [];

    // Header
    if (selected.includes("header")) {
      const clientName = client?.company_name || [client?.first_name, client?.last_name].filter(Boolean).join(" ") || "—";
      const assetStr = asset ? [asset.manufacturer, asset.model].filter(Boolean).join(" ") || asset.name || "" : "";
      sections.push(`
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
          <div>
            <h1 style="font-size:20px;margin:0;border-bottom:2px solid #000;padding-bottom:4px">Ticket ${esc(ticketNum)}</h1>
            <div style="font-size:13px;font-weight:bold;margin-top:4px">${esc(ticket.title || "")}</div>
          </div>
          <div style="text-align:right">
            <img src="${barcodeUrl}" alt="${ticketNum}" style="height:36px" />
            <div style="font-size:10px;font-weight:bold">#${esc(ticketNum)}</div>
          </div>
        </div>
        <table style="width:100%;font-size:11px;border-collapse:collapse;margin-bottom:10px">
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px;width:12%"><b>Status</b></td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(ticket.status || "—")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px;width:12%"><b>Priority</b></td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(ticket.priority || "—")}</td>
          </tr>
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px"><b>Type</b></td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(ticket.ticket_type || "—")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px"><b>Assigned</b></td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(ticket.assigned_to || "Unassigned")}</td>
          </tr>
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px"><b>Client</b></td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(clientName)}</td>
            <td style="border:1px solid #ccc;padding:4px 8px"><b>Created</b></td>
            <td style="border:1px solid #ccc;padding:4px 8px">${fmtDate(ticket.created_date)}</td>
          </tr>
          ${assetStr ? `<tr>
            <td style="border:1px solid #ccc;padding:4px 8px"><b>Device</b></td>
            <td style="border:1px solid #ccc;padding:4px 8px" colspan="3">${esc(assetStr)}${asset?.serial_number ? ` (S/N: ${esc(asset.serial_number)})` : ""}</td>
          </tr>` : ""}
        </table>
      `);
    }

    // Description
    if (selected.includes("description")) {
      sections.push(`
        <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Description / Issue Details</h2>
        <div style="font-size:11px;white-space:pre-wrap;border:1px solid #ccc;padding:6px;min-height:40px">${esc(ticket.description || "No description recorded.")}</div>
      `);
    }

    // Parts & Services
    if (selected.includes("parts")) {
      const parts = ticket.parts || [];
      if (parts.length > 0) {
        const rows = parts.map(p => `
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(p.name || p.description || "")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px;text-align:center">${esc(p.qty || 1)}</td>
            <td style="border:1px solid #ccc;padding:4px 8px;text-align:right">£${(parseFloat(p.unit_price) || 0).toFixed(2)}</td>
            <td style="border:1px solid #ccc;padding:4px 8px;text-align:right">£${((parseFloat(p.qty) || 1) * (parseFloat(p.unit_price) || 0)).toFixed(2)}</td>
          </tr>
        `).join("");
        const total = parts.reduce((s, p) => s + (parseFloat(p.qty) || 1) * (parseFloat(p.unit_price) || 0), 0);
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Parts & Services</h2>
          <table style="width:100%;font-size:11px;border-collapse:collapse">
            <tr style="background:#f0f0f0">
              <th style="border:1px solid #ccc;padding:4px 8px;text-align:left">Description</th>
              <th style="border:1px solid #ccc;padding:4px 8px;width:10%">Qty</th>
              <th style="border:1px solid #ccc;padding:4px 8px;width:15%;text-align:right">Unit Price</th>
              <th style="border:1px solid #ccc;padding:4px 8px;width:15%;text-align:right">Total</th>
            </tr>
            ${rows}
            <tr style="font-weight:bold">
              <td colspan="3" style="border:1px solid #ccc;padding:4px 8px;text-align:right">Total:</td>
              <td style="border:1px solid #ccc;padding:4px 8px;text-align:right">£${total.toFixed(2)}</td>
            </tr>
          </table>
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Parts & Services</h2><p style="font-size:11px;color:#666">No parts or services recorded.</p>`);
      }
    }

    // Accessories
    if (selected.includes("accessories")) {
      const acc = ticket.custom_fields?.accessories || {};
      const accList = [...(acc.accessories || []), ...(acc.bag ? [acc.bag] : []), ...(acc.bags || [])].filter(Boolean);
      sections.push(`
        <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Items Left with Asset</h2>
        <table style="width:100%;font-size:11px;border-collapse:collapse">
          <tr><td style="border:1px solid #ccc;padding:4px 8px;width:30%"><b>Accessories</b></td><td style="border:1px solid #ccc;padding:4px 8px">${esc(accList.length > 0 ? accList.join(", ") : "None")}</td></tr>
          ${acc.notes ? `<tr><td style="border:1px solid #ccc;padding:4px 8px"><b>Notes</b></td><td style="border:1px solid #ccc;padding:4px 8px">${esc(acc.notes)}</td></tr>` : ""}
        </table>
      `);
    }

    // Intake Form with signature
    if (selected.includes("intake")) {
      if (intakeForm) {
        const acc = intakeForm.accessories || {};
        const accList = [...(acc.accessories || []), ...(acc.bag ? [acc.bag] : []), ...(acc.bags || [])].filter(Boolean);
        const sigHtml = intakeForm.customer_signature
          ? `<img src="${intakeForm.customer_signature}" alt="Signature" style="max-height:70px;max-width:260px;display:block;margin-top:4px" />`
          : `<div style="border:1px solid #000;height:50px;margin-top:4px"></div>`;
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Customer Intake Form</h2>
          <table style="width:100%;font-size:11px;border-collapse:collapse;margin-bottom:6px">
            <tr>
              <td style="border:1px solid #ccc;padding:4px 8px;width:15%"><b>Customer</b></td>
              <td style="border:1px solid #ccc;padding:4px 8px">${esc(intakeForm.customer_name || "—")}</td>
              <td style="border:1px solid #ccc;padding:4px 8px;width:15%"><b>Device</b></td>
              <td style="border:1px solid #ccc;padding:4px 8px">${esc(intakeForm.device_description || "—")}</td>
            </tr>
            <tr>
              <td style="border:1px solid #ccc;padding:4px 8px"><b>Items Left</b></td>
              <td style="border:1px solid #ccc;padding:4px 8px" colspan="3">${esc(accList.length > 0 ? accList.join(", ") : "None")}</td>
            </tr>
            ${intakeForm.reported_issue ? `<tr><td style="border:1px solid #ccc;padding:4px 8px"><b>Reported Issue</b></td><td style="border:1px solid #ccc;padding:4px 8px" colspan="3">${esc(intakeForm.reported_issue)}</td></tr>` : ""}
          </table>
          <div style="display:flex;gap:30px;margin-top:10px">
            <div style="flex:1">
              <div style="font-size:10px;color:#555;margin-bottom:2px">Customer Signature</div>
              ${sigHtml}
            </div>
            <div style="flex:1">
              <div style="font-size:10px;color:#555;margin-bottom:2px">Date Signed</div>
              <div style="border-bottom:1px solid #000;min-height:50px;padding-top:4px">${esc(fmtDate(intakeForm.signed_at))}</div>
            </div>
          </div>
          ${intakeForm.staff_name ? `<div style="margin-top:6px;font-size:10px;color:#555">Staff member: ${esc(intakeForm.staff_name)}</div>` : ""}
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Customer Intake Form</h2><p style="font-size:11px;color:#666">No intake form signed for this ticket.</p>`);
      }
    }

    // Communications & Notes
    if (selected.includes("comms")) {
      if (notes.length > 0) {
        const noteRows = notes.map(n => {
          const content = stripHtml(n.content);
          const typeLabel = n.note_type === "sms" ? "SMS" : n.note_type === "email" ? "Email" : n.note_type === "public" ? "Public Note" : n.note_type === "workflow" ? "Workflow" : "Private Note";
          return `
            <div style="border:1px solid #ccc;padding:6px;margin-bottom:4px">
              <div style="font-size:10px;color:#555;margin-bottom:2px">
                <b>${esc(typeLabel)}</b> · ${esc(n.author_name || "")} · ${esc(fmtDate(n.created_date))}
                ${n.recipient_address ? ` → ${esc(n.recipient_address)}` : ""}
              </div>
              <div style="font-size:11px;white-space:pre-wrap">${esc(content)}</div>
            </div>
          `;
        }).join("");
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Communications & Notes (${notes.length})</h2>
          ${noteRows}
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Communications & Notes</h2><p style="font-size:11px;color:#666">No notes or communications recorded.</p>`);
      }
    }

    // Attachments
    if (selected.includes("attachments")) {
      const files = ticket.file_attachments || [];
      if (files.length > 0) {
        const fileRows = files.map(f => `<div style="font-size:11px;padding:2px 0">• ${esc(f.name || f.filename || f.url || "File")}</div>`).join("");
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Attachments (${files.length})</h2>
          ${fileRows}
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Attachments</h2><p style="font-size:11px;color:#666">No attachments.</p>`);
      }
    }

    // Time Tracking
    if (selected.includes("timer")) {
      const sessions = ticket.custom_fields?.timer_sessions || [];
      const totalSecs = sessions.reduce((s, sess) => s + (sess.duration_seconds || 0), 0);
      const totalMins = Math.ceil(totalSecs / 60);
      if (sessions.length > 0) {
        const rows = sessions.map(s => `
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(s.user || "—")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(fmtDate(s.started_at))}</td>
            <td style="border:1px solid #ccc;padding:4px 8px;text-align:right">${Math.ceil((s.duration_seconds || 0) / 60)} min</td>
          </tr>
        `).join("");
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Time Tracking (${sessions.length} sessions · ${totalMins} min total)</h2>
          <table style="width:100%;font-size:11px;border-collapse:collapse">
            <tr style="background:#f0f0f0"><th style="border:1px solid #ccc;padding:4px 8px;text-align:left">User</th><th style="border:1px solid #ccc;padding:4px 8px;text-align:left">Started</th><th style="border:1px solid #ccc;padding:4px 8px;text-align:right">Duration</th></tr>
            ${rows}
          </table>
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Time Tracking</h2><p style="font-size:11px;color:#666">No time tracked.</p>`);
      }
    }

    // Reminders
    if (selected.includes("reminders")) {
      const reminders = ticket.custom_fields?.reminders || [];
      if (reminders.length > 0) {
        const rows = reminders.map(r => `
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px">${r.done ? "✓" : "○"}</td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(r.text || r.title || "")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px">${r.due ? esc(fmtDate(r.due)) : "—"}</td>
          </tr>
        `).join("");
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Reminders (${reminders.length})</h2>
          <table style="width:100%;font-size:11px;border-collapse:collapse">
            <tr style="background:#f0f0f0"><th style="border:1px solid #ccc;padding:4px 8px;width:5%">Done</th><th style="border:1px solid #ccc;padding:4px 8px;text-align:left">Reminder</th><th style="border:1px solid #ccc;padding:4px 8px;width:25%">Due</th></tr>
            ${rows}
          </table>
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Reminders</h2><p style="font-size:11px;color:#666">No reminders set.</p>`);
      }
    }

    // Build & Test
    if (selected.includes("build_test")) {
      const phases = ticket.custom_fields?.build_phases;
      if (phases) {
        const phaseList = Array.isArray(phases) ? phases : Object.values(phases);
        const rows = phaseList.map(p => `
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px">${p.done ? "✓" : "○"}</td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(p.name || p.label || "")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(p.notes || "")}</td>
          </tr>
        `).join("");
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Build & Test Phases</h2>
          <table style="width:100%;font-size:11px;border-collapse:collapse">
            <tr style="background:#f0f0f0"><th style="border:1px solid #ccc;padding:4px 8px;width:5%">Done</th><th style="border:1px solid #ccc;padding:4px 8px;text-align:left">Phase</th><th style="border:1px solid #ccc;padding:4px 8px">Notes</th></tr>
            ${rows}
          </table>
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Build & Test Phases</h2><p style="font-size:11px;color:#666">No build & test phases recorded.</p>`);
      }
    }

    // Linked Invoices
    if (selected.includes("invoices")) {
      if (linkedInvoices && linkedInvoices.length > 0) {
        const rows = linkedInvoices.map(inv => `
          <tr>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(inv.invoice_number || inv.id?.slice(0, 6))}</td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(inv.invoice_date || "—")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px">${esc(inv.status || "—")}</td>
            <td style="border:1px solid #ccc;padding:4px 8px;text-align:right">£${(inv.total || 0).toFixed(2)}</td>
          </tr>
        `).join("");
        sections.push(`
          <h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Linked Invoices (${linkedInvoices.length})</h2>
          <table style="width:100%;font-size:11px;border-collapse:collapse">
            <tr style="background:#f0f0f0"><th style="border:1px solid #ccc;padding:4px 8px;text-align:left">Invoice #</th><th style="border:1px solid #ccc;padding:4px 8px">Date</th><th style="border:1px solid #ccc;padding:4px 8px">Status</th><th style="border:1px solid #ccc;padding:4px 8px;text-align:right">Total</th></tr>
            ${rows}
          </table>
        `);
      } else {
        sections.push(`<h2 style="font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px;margin-top:14px">Linked Invoices</h2><p style="font-size:11px;color:#666">No invoices linked.</p>`);
      }
    }

    return `<!DOCTYPE html><html><head><meta charset="utf-8">
    <style>
      @page { size: A4; margin: 15mm; }
      body { font-family: Arial, sans-serif; font-size: 11px; color: #000; }
      h1 { font-size: 20px; }
      h2 { font-size: 13px; }
      .footer { margin-top:20px;border-top:1px solid #ccc;padding-top:6px;font-size:9px;color:#555;text-align:center }
    </style></head><body>
      ${sections.join("")}
      <div class="footer">${esc(co.company_name)} · Ticket #${esc(ticketNum)} · Generated ${esc(new Date().toLocaleString("en-GB"))}</div>
    </body></html>`;
  };

  const handlePrint = async () => {
    setPrinting(true);
    try {
      // Ensure data is loaded
      if (selected.includes("comms") && notes.length === 0 && ticket?.id) {
        const n = await base44.entities.TicketNote.filter({ ticket_id: ticket.id }, "-created_date").catch(() => []);
        setNotes(n);
      }
      if (selected.includes("intake") && !intakeForm && ticket?.id) {
        const forms = await base44.entities.IntakeForm.filter({ ticket_id: ticket.id }, "-created_date", 1).catch(() => []);
        setIntakeForm(forms[0] || null);
      }
      const html = generateHtml();
      const { printWithSettings } = await import("@/utils/printWithSettings.js");
      await printWithSettings(html, "reports");
    } catch (err) {
      console.error("Print error:", err);
      alert("Failed to print. Please try again.");
    } finally {
      setPrinting(false);
    }
  };

  const handlePdf = async () => {
    setPrinting(true);
    try {
      if (selected.includes("comms") && notes.length === 0 && ticket?.id) {
        const n = await base44.entities.TicketNote.filter({ ticket_id: ticket.id }, "-created_date").catch(() => []);
        setNotes(n);
      }
      if (selected.includes("intake") && !intakeForm && ticket?.id) {
        const forms = await base44.entities.IntakeForm.filter({ ticket_id: ticket.id }, "-created_date", 1).catch(() => []);
        setIntakeForm(forms[0] || null);
      }
      const html = generateHtml();
      // Open in new window for user to "Save as PDF" via browser print dialog
      const w = window.open("", "_blank");
      if (!w) { alert("Popup blocked. Please allow popups."); return; }
      w.document.write(html);
      w.document.close();
      setTimeout(() => { try { w.focus(); w.print(); } catch (_) {} }, 300);
    } catch (err) {
      console.error("PDF error:", err);
      alert("Failed to generate PDF. Please try again.");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div data-draggable-modal className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl flex flex-col max-h-[92vh]" style={modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-border cursor-grab" {...dragHandleProps}>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 select-none">
            <Printer className="h-5 w-5 text-blue-500" />
            Print Ticket Details
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <p className="text-xs text-muted-foreground">Select which sections to include in the printed document:</p>
          <div className="space-y-1.5">
            {PRINT_SECTIONS.map(s => {
              const isOn = selected.includes(s.key);
              const isAlways = s.alwaysOn;
              return (
                <button
                  key={s.key}
                  onClick={() => toggle(s.key)}
                  disabled={isAlways}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-sm text-left transition-colors ${
                    isOn ? "border-blue-400 bg-blue-50 dark:bg-blue-900/20 text-foreground" : "border-border text-muted-foreground hover:bg-muted"
                  } ${isAlways ? "opacity-70 cursor-default" : "cursor-pointer"}`}
                >
                  {isOn ? <CheckSquare className="h-4 w-4 text-blue-500 flex-shrink-0" /> : <Square className="h-4 w-4 flex-shrink-0" />}
                  <span className="flex-1">{s.label}</span>
                  {isAlways && <span className="text-[10px] text-muted-foreground">always</span>}
                </button>
              );
            })}
          </div>
          {loading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading ticket data...
            </div>
          )}
        </div>

        <div className="p-4 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="outline" onClick={handlePdf} disabled={printing || loading} className="gap-1.5">
            {printing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            Save as PDF
          </Button>
          <Button onClick={handlePrint} disabled={printing || loading} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            {printing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
            Print
          </Button>
        </div>
      </div>
    </div>
  );
}