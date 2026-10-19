import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Mail, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import EmailAttachments from "@/components/shared/EmailAttachments";
import MultiRecipientPicker from "@/components/shared/MultiRecipientPicker";

// Reusable modal for sending an invoice email with editable subject/body and attachments.
// The invoice PDF is auto-attached by the backend (sendInvoiceEmail) from invoice_id.
export default function InvoiceEmailModal({ invoice, client, onClose, onSent }) {
  const [recipients, setRecipients] = useState([]);
  const [recipientName, setRecipientName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [sending, setSending] = useState(false);
  const [companyName, setCompanyName] = useState("ClickIT Services");

  useEffect(() => {
    const init = async () => {
      // Company name
      const settings = await base44.entities.AppSetting.filter({ category: "company" }).catch(() => []);
      const co = settings.find(s => s.key === "company_name")?.value || "ClickIT Services";
      setCompanyName(co);

      // Resolve recipient: accounts contact → primary contact → client email
      let to = client?.email || "";
      let name = client?.company_name || "";
      if (client?.accounts_contact_id || client?.id) {
        const contacts = await base44.entities.ClientContact.filter({ client_id: client.id }).catch(() => []);
        if (client?.accounts_contact_id) {
          const ac = contacts.find(c => c.id === client.accounts_contact_id);
          if (ac?.email) { to = ac.email; name = [ac.first_name, ac.last_name].filter(Boolean).join(" ") || client.company_name; }
        }
        if (!to) {
          const primary = contacts.find(c => c.is_primary) || contacts[0];
          if (primary?.email) { to = primary.email; name = [primary.first_name, primary.last_name].filter(Boolean).join(" ") || client.company_name; }
        }
      }
      setRecipients(to ? [to] : []);
      setRecipientName(name);

      const formatUKDate = (dateStr) => {
        if (!dateStr) return "Immediate";
        const d = new Date(dateStr);
        return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
      };

      setSubject(`Invoice #${invoice.invoice_number} from ${co}`);
      setBody(`Dear ${name},\n\nPlease find attached your invoice #${invoice.invoice_number} for £${(invoice.total || 0).toFixed(2)}.\n\nDue date: ${formatUKDate(invoice.due_date)}\n\nThank you for your business.\n\n${co}`);
    };
    init();
  }, [invoice.id]);

  const send = async () => {
    if (recipients.length === 0) { alert("Please add at least one recipient."); return; }
    setSending(true);
    try {
      const res = await base44.functions.invoke("sendInvoiceEmail", {
        to: recipients,
        from_name: companyName,
        subject,
        body,
        invoice_id: invoice.id,
        client_id: invoice.client_id,
        attachment_urls: attachments.map(a => a.url),
      });
      const data = res?.data || res;
      if (data?.queued) {
        alert(`Invoice email queued for sending after quiet hours (will send ${new Date(data.send_after).toLocaleString("en-GB")}).`);
      } else if (data?.error) {
        alert(`Send failed: ${data.error}`);
        setSending(false);
        return;
      }
      const emailUpdate = { emailed: true, emailed_at: new Date().toISOString() };
      if (invoice.status === "Draft") emailUpdate.status = "Sent";
      await base44.entities.Invoice.update(invoice.id, emailUpdate);
      onSent?.(recipients.join(", "));
    } catch (e) {
      alert(`Send failed: ${e.message || e}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Mail className="h-4 w-4 text-blue-500" /> Email Invoice #{invoice.invoice_number}
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">To (one or more recipients)</label>
            <MultiRecipientPicker channel="email" value={recipients} onChange={setRecipients} client={client} placeholder="Add email address…" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Subject</label>
            <Input value={subject} onChange={e => setSubject(e.target.value)} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Message</label>
            <textarea value={body} onChange={e => setBody(e.target.value)} rows={6}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-y" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Attachments</label>
            <EmailAttachments value={attachments} onChange={setAttachments} />
            <p className="text-xs text-muted-foreground mt-1.5">The invoice PDF is attached automatically. Add additional files above.</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button onClick={send} disabled={sending || recipients.length === 0} className="bg-blue-600 hover:bg-blue-700 gap-1.5">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {sending ? "Sending..." : "Send Email"}
          </Button>
        </div>
      </div>
    </div>
  );
}