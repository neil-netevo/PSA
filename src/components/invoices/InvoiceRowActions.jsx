import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { companyFor } from "@/lib/company";
import { printInvoice } from "@/utils/printInvoice";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Printer, Mail, MoreVertical, Ticket, Lock, Loader2 } from "lucide-react";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";
import RecordPaymentModal from "@/components/invoices/RecordPaymentModal";
import ManagePaymentsModal from "@/components/invoices/ManagePaymentsModal";
import RecurringScheduleFormModal from "@/components/recurring/RecurringScheduleFormModal";
import InvoicePasswordModal from "@/components/invoices/InvoicePasswordModal";

export const DEFAULT_INVOICE_STATUSES = ["Draft", "Sent", "Paid", "Overdue", "Cancelled", "Partial", "Write-off"];

const ukDate = (d) => {
  if (!d) return "Immediate";
  const x = new Date(d);
  return `${String(x.getDate()).padStart(2, "0")}-${String(x.getMonth() + 1).padStart(2, "0")}-${x.getFullYear()}`;
};

/** Emails the invoice PDF to the client, then marks it emailed (and Sent unless paid). Returns the fields changed. */
export async function emailInvoiceToClient(inv, client) {
  if (!client?.email) throw new Error("Client has no email address");
  const co = await companyFor(inv);
  await base44.functions.invoke("sendInvoiceEmail", {
    to: client.email,
    from_name: co.company_trading_name,
    subject: `Invoice #${inv.invoice_number} from ${co.company_trading_name}`,
    body: `Dear ${client.contact_name || client.company_name},\n\nPlease find attached your invoice #${inv.invoice_number} for £${(inv.total || 0).toFixed(2)}.\n\nDue date: ${ukDate(inv.due_date)}\n\nThank you for your business.\n\n${co.company_trading_name}`,
    invoice_id: inv.id,
    client_id: inv.client_id,
  });
  const update = { emailed: true, emailed_at: new Date().toISOString() };
  if (!["Paid", "Partial"].includes(inv.status)) update.status = "Sent";
  await base44.entities.Invoice.update(inv.id, update);
  return update;
}

/**
 * The icons on the right of an invoice row: linked ticket, print, email, and the ⋮ menu
 * (open, clone, payments, recurring, change status, delete). Status changes and deletes
 * ask for the person's password. Used on the Invoices list and the client's Invoices tab.
 *
 * onPatch(id, fields) updates one row in place; onReload() reloads the list.
 */
export default function InvoiceRowActions({ inv, client, clients, statuses, onPatch, onReload }) {
  const navigate = useNavigate();
  const [emailing, setEmailing] = useState(false);
  const [modal, setModal] = useState(null); // { kind, data }
  const allClients = clients?.length ? clients : client ? [client] : [];
  const statusList = statuses?.length ? statuses : DEFAULT_INVOICE_STATUSES;
  const close = () => setModal(null);
  const stop = (e) => e?.stopPropagation?.();

  const openTicket = async (e) => {
    stop(e);
    try {
      await base44.entities.Ticket.get(inv.ticket_id);
      navigate(`/tickets/${inv.ticket_id}`);
    } catch (err) {
      if (err.message?.includes("not found")) alert("This ticket no longer exists.");
      else console.warn("Failed to load ticket:", err);
    }
  };

  const email = async (e) => {
    stop(e);
    if (emailing) return;
    setEmailing(true);
    try {
      const update = await emailInvoiceToClient(inv, client);
      onPatch?.(inv.id, update);
      alert("Invoice email sent!");
    } catch (err) {
      alert(err.message === "Client has no email address" ? err.message : "Failed to send email: " + (err.message || "Unknown error"));
    } finally {
      setEmailing(false);
    }
  };

  const clone = async (e) => {
    stop(e);
    const numRes = await base44.functions.invoke("getNextInvoiceNumber", {}).catch(() => ({ data: {} }));
    setModal({ kind: "clone", data: { ...inv, id: undefined, invoice_number: numRes.data?.invoice_number || "", status: "Draft", amount_paid: 0, payments: [], payment_audit_log: [], emailed: false, emailed_at: null } });
  };

  return (
    <div className="flex gap-1 items-center justify-end" onClick={stop} onDoubleClick={stop}>
      {inv.ticket_id && (
        <Button variant="ghost" size="icon" className="h-7 w-7 text-primary" onClick={openTicket} title="View linked ticket"><Ticket className="h-3.5 w-3.5" /></Button>
      )}
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { stop(e); printInvoice(inv, client); }} title="Print"><Printer className="h-3.5 w-3.5" /></Button>
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={email} disabled={emailing} title="Email">
        {emailing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={stop}><MoreVertical className="h-3.5 w-3.5 text-foreground" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48 bg-card z-50" style={{ zIndex: 9999 }}>
          <DropdownMenuItem onClick={(e) => { stop(e); navigate(`/invoices/${inv.id}`); }} className="text-foreground opacity-100">Open / Edit</DropdownMenuItem>
          <DropdownMenuItem onClick={(e) => { stop(e); window.open(`/invoices/${inv.id}`, "_blank"); }} className="text-foreground opacity-100">Open in new tab</DropdownMenuItem>
          <DropdownMenuItem onClick={clone} className="text-primary opacity-100">Clone & Edit</DropdownMenuItem>
          <DropdownMenuItem onClick={(e) => { stop(e); setModal({ kind: "payment" }); }} className="text-green-600 opacity-100">Record Payment</DropdownMenuItem>
          <DropdownMenuItem onClick={(e) => { stop(e); setModal({ kind: "payments" }); }} className="text-primary opacity-100">Manage Payments</DropdownMenuItem>
          <DropdownMenuItem onClick={(e) => { stop(e); setModal({ kind: "recurring" }); }} className="text-purple-600 opacity-100">Make Recurring</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="text-foreground"><Lock className="h-3 w-3 mr-1.5 text-muted-foreground" />Change status</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="bg-card" style={{ zIndex: 10000 }}>
              {statusList.filter((s) => s !== inv.status).map((s) => (
                <DropdownMenuItem key={s} onClick={(e) => { stop(e); setModal({ kind: "password", data: { action: "status", status: s, invoices: [inv] } }); }} className="text-foreground opacity-100">
                  Mark {s}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onClick={(e) => { stop(e); setModal({ kind: "password", data: { action: "delete", invoices: [inv] } }); }} className="text-red-500 opacity-100">
            <Lock className="h-3 w-3 mr-1.5" />Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {modal?.kind === "clone" && <InvoiceFormModal invoice={modal.data} clients={allClients} onClose={close} onSave={() => { close(); onReload?.(); }} />}
      {modal?.kind === "payment" && <RecordPaymentModal invoice={inv} clients={allClients} onClose={close} onSave={() => { close(); onReload?.(); }} />}
      {modal?.kind === "payments" && <ManagePaymentsModal invoice={inv} clients={allClients} onClose={close} onSave={() => { close(); onReload?.(); }} />}
      {modal?.kind === "recurring" && (
        <RecurringScheduleFormModal
          schedule={{ client_id: inv.client_id, reference_entity_type: "Invoice", reference_entity_id: inv.id, name: `Recurring - ${inv.invoice_number || "Invoice"}` }}
          onClose={close}
          onSave={close}
        />
      )}
      {modal?.kind === "password" && (
        <InvoicePasswordModal request={modal.data} onClose={close} onDone={() => { close(); onReload?.(); }} />
      )}
    </div>
  );
}
