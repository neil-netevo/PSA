import { useState } from "react";
import { Printer, ChevronDown, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import TicketDetailPrintModal from "@/components/tickets/TicketDetailPrintModal";
import { companyFor, companyLine } from "@/lib/company";
import { escapeHtml } from "@/lib/escapeHtml";

const PRINT_OPTIONS = [
{ key: "details", label: "Ticket Details (select sections)..." },
{ key: "receipt", label: "Ticket Receipt" },
{ key: "label", label: "Ticket Label" },
{ key: "intake", label: "Intake Form" },
{ key: "diagnosis", label: "Diagnosis Sheet" }];


export async function printTicketDocument(type, ticket, client, asset) {
  const { printWithSettings } = await import("@/utils/printWithSettings.js");
  const ticketNum = ticket.ticket_number || "N/A";
  const co = await companyFor(ticket);
  const coName = escapeHtml(co.company_name);
  const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(ticketNum)}`;

  if (type === "receipt") {
    const { generateTicketReceiptHtml } = await import("@/utils/labelPrinting.js");
    const html = generateTicketReceiptHtml(ticket, client, asset);
    await printWithSettings(html, "receipts");

  } else if (type === "label") {
    const { generateTicketLabel, printLabel } = await import("@/utils/labelPrinting.js");
    const html = await generateTicketLabel(ticket, client, barcodeUrl);
    await printLabel(html);

  } else if (type === "intake") {
    // Fetch the saved intake form record for this ticket
    const intakeForms = ticket.id ? await base44.entities.IntakeForm.filter({ ticket_id: ticket.id }, "-created_date", 1) : [];
    const intakeForm = intakeForms[0] || null;

    const accessories = intakeForm?.accessories || ticket.custom_fields?.accessories_info || {};
    const signedAt = intakeForm?.signed_at ?
    new Date(intakeForm.signed_at).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) :
    new Date().toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

    const signatureHtml = intakeForm?.customer_signature ?
    `<img src="${intakeForm.customer_signature}" alt="Signature" style="max-height:80px;max-width:260px;display:block;margin-top:4px;" />` :
    `<div style="border:1px solid #000;height:60px;margin-top:8px;"></div>`;

    const customerName = intakeForm?.customer_name || client?.company_name || "";
    const reportedIssue = intakeForm?.reported_issue || ticket.description || "";

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
    <style>
      @page { size: A4; margin: 15mm; }
      body { font-family: Arial, sans-serif; font-size: 12px; color: #000; }
      h1 { font-size: 22px; border-bottom: 2px solid #000; padding-bottom: 6px; }
      h2 { font-size: 14px; border-bottom: 1px solid #ccc; margin-top: 16px; }
      .row { display: flex; gap: 20px; margin: 6px 0; }
      .field { flex: 1; }
      .label { font-size: 10px; color: #555; margin-bottom: 2px; }
      .val { border-bottom: 1px solid #999; min-height: 18px; padding: 2px 0; }
      .barcode { text-align: right; }
      .barcode img { height: 40px; }
      .terms { font-size: 9px; color: #555; margin-top: 16px; border-top: 1px solid #ccc; padding-top: 8px; }
    </style></head><body>
      <div style="display:flex;justify-content:space-between;align-items:flex-start">
        <div><h1>Workshop Intake Form</h1><div style="font-size:11px">${escapeHtml(companyLine(co))}</div></div>
        <div class="barcode"><img src="${barcodeUrl}" alt="${ticketNum}"/><div style="font-size:10px;font-weight:bold">#${ticketNum}</div></div>
      </div>
      <div style="margin-top:4px;font-size:11px">Date: ${signedAt}</div>

      <h2>Customer Details</h2>
      <div class="row">
        <div class="field"><div class="label">Name</div><div class="val">${customerName}</div></div>
        <div class="field"><div class="label">Phone</div><div class="val">${client?.mobile || client?.phone || ""}</div></div>
      </div>
      <div class="row">
        <div class="field"><div class="label">Email</div><div class="val">${client?.email || ""}</div></div>
        <div class="field"><div class="label">Address</div><div class="val">${[client?.address_line1, client?.city, client?.postcode].filter(Boolean).join(", ")}</div></div>
      </div>

      <h2>Device Details</h2>
      <div class="row">
        <div class="field"><div class="label">Manufacturer</div><div class="val">${asset?.manufacturer || ""}</div></div>
        <div class="field"><div class="label">Model</div><div class="val">${asset?.model || ""}</div></div>
      </div>
      <div class="row">
        <div class="field"><div class="label">Serial Number</div><div class="val">${asset?.serial_number || ""}</div></div>
        <div class="field"><div class="label">Type</div><div class="val">${asset?.asset_type || ""}</div></div>
      </div>

      <h2>Issue Description</h2>
      <div style="border:1px solid #ccc;min-height:60px;padding:6px;margin:4px 0">${reportedIssue}</div>

      <h2>Items Left with Device</h2>
      <div class="row">
        <div class="field"><div class="label">Bag / Case</div><div class="val">${(accessories.bags || []).join(", ") || "None"}</div></div>
        <div class="field"><div class="label">Accessories</div><div class="val">${(accessories.accessories || []).join(", ") || "None"}</div></div>
      </div>
      ${accessories.notes ? `<div class="field"><div class="label">Notes</div><div class="val">${accessories.notes}</div></div>` : ""}

      <h2>Customer Authorisation</h2>
      <p style="font-size:11px">I authorise ${coName} to carry out the necessary work on my device. I agree to the standard terms and conditions.</p>
      <div class="row" style="margin-top:12px">
        <div class="field"><div class="label">Signature</div>${signatureHtml}</div>
        <div class="field"><div class="label">Date Signed</div><div class="val" style="padding-top:4px">${signedAt}</div></div>
      </div>
      ${intakeForm?.staff_name ? `<div style="margin-top:8px;font-size:10px;color:#555">Staff member: ${intakeForm.staff_name}</div>` : ""}
      <div class="terms">${coName} standard terms apply. We accept no liability for data loss. Please ensure all data is backed up before leaving your device. Items not collected after 90 days may be disposed of.</div>
    </body></html>`;
    await printWithSettings(html, "receipts");

  } else if (type === "diagnosis") {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
    <style>
      @page { size: A4; margin: 15mm; }
      body { font-family: Arial, sans-serif; font-size: 12px; color: #000; }
      h1 { font-size: 20px; border-bottom: 2px solid #000; padding-bottom: 6px; }
      h2 { font-size: 13px; border-bottom: 1px solid #ccc; margin-top: 14px; }
      .row { display: flex; gap: 16px; margin: 5px 0; }
      .field { flex: 1; }
      .label { font-size: 10px; color: #555; }
      .val { font-weight: bold; }
      .box { border: 1px solid #ccc; min-height: 80px; padding: 6px; margin: 4px 0; }
      .lines div { border-bottom: 1px solid #ddd; min-height: 24px; }
      .barcode { text-align: right; }
      .barcode img { height: 36px; }
    </style></head><body>
      <div style="display:flex;justify-content:space-between;align-items:flex-start">
        <div><h1>Diagnosis Sheet</h1><div style="font-size:11px">${coName} · Ticket #${ticketNum}</div></div>
        <div class="barcode"><img src="${barcodeUrl}" alt="${ticketNum}"/></div>
      </div>

      <div class="row">
        <div class="field"><div class="label">Customer</div><div class="val">${client?.company_name || ""}</div></div>
        <div class="field"><div class="label">Technician</div><div class="val">${ticket.assigned_to || ""}</div></div>
        <div class="field"><div class="label">Date</div><div class="val">${new Date().toLocaleDateString("en-GB")}</div></div>
      </div>
      <div class="row">
        <div class="field"><div class="label">Device</div><div class="val">${asset ? `${asset.manufacturer || ""} ${asset.model || ""}`.trim() : ""}</div></div>
        <div class="field"><div class="label">Serial</div><div class="val">${asset?.serial_number || ""}</div></div>
      </div>

      <h2>Reported Issue</h2>
      <div class="box">${ticket.description || ""}</div>

      <h2>Diagnosis Findings</h2>
      <div class="box lines"><div></div><div></div><div></div></div>

      <h2>Parts Required</h2>
      <div class="box lines"><div></div><div></div></div>

      <h2>Work Carried Out</h2>
      <div class="box lines"><div></div><div></div><div></div></div>

      <div class="row" style="margin-top:20px">
        <div class="field"><div class="label">Technician Signature</div><div style="border-bottom:1px solid #000;min-height:40px;margin-top:4px"></div></div>
        <div class="field"><div class="label">Date Completed</div><div style="border-bottom:1px solid #000;min-height:40px;margin-top:4px"></div></div>
      </div>
    </body></html>`;
    await printWithSettings(html, "diagnosis");
  }
}

/**
 * Fetches asset for a ticket (if asset_id set) and the client from the provided clients list.
 */
export async function resolveTicketPrintData(ticket, clientsOrClient) {
  const client = Array.isArray(clientsOrClient) ?
  clientsOrClient.find((c) => c.id === ticket.client_id) || null :
  clientsOrClient || null;

  let asset = null;
  if (ticket.asset_id) {
    const assets = await base44.entities.Asset.filter({ id: ticket.asset_id });
    asset = assets[0] || null;
  }
  return { client, asset };
}

/**
 * Dropdown print menu component.
 * Props:
 *   ticket       - ticket object
 *   clients      - array of clients (or single client object)
 *   size         - "sm" | "xs" (default "sm")
 *   iconOnly     - if true, show only printer icon (no label/chevron)
 */
export default function TicketPrintMenu({ ticket, clients, asset = null, linkedInvoices = [], size = "sm", iconOnly = false }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  const handlePrint = async (type) => {
    setOpen(false);
    if (type === "details") { setShowDetailsModal(true); return; }
    setLoading(true);
    const { client, asset } = await resolveTicketPrintData(ticket, clients);
    await printTicketDocument(type, ticket, client, asset);
    setLoading(false);
  };

  return (
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      {iconOnly ?
      <button
        onClick={() => setOpen((p) => !p)}
        disabled={loading}
        title="Print"
        className="text-xs px-1.5 py-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-50">
        
          <Printer className="h-3 w-3" />
        </button> :

      <Button size={size} variant="outline" onClick={() => setOpen((p) => !p)} disabled={loading} className="gap-1.5 px-3 py-2">
          <Printer className="h-3.5 w-3.5" />
          {loading ? "Printing..." : "Print"}
          <ChevronDown className="h-3 w-3" />
        </Button>
      }

      {open &&
      <div
        className="absolute right-0 top-full mt-1 bg-card border border-border rounded-lg shadow-lg z-50 min-w-[200px] py-1"
        onMouseLeave={() => setOpen(false)}>

          {PRINT_OPTIONS.map((opt) =>
        <button
          key={opt.key}
          onClick={() => handlePrint(opt.key)}
          className={`w-full text-left px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors flex items-center gap-2 ${opt.key === "details" ? "border-b border-border font-medium text-blue-600" : ""}`}>
          {opt.key === "details" ? <FileText className="h-3.5 w-3.5" /> : null}
              {opt.label}
            </button>
        )}
        </div>
      }

      {showDetailsModal && (
        <TicketDetailPrintModal
          ticket={ticket}
          client={Array.isArray(clients) ? clients.find(c => c.id === ticket.client_id) : clients}
          asset={asset}
          linkedInvoices={linkedInvoices}
          onClose={() => setShowDetailsModal(false)}
        />
      )}
      </div>);

      }