import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Printer, Mail, Eye, X, Loader2 } from "lucide-react";
import EmailAttachments from "@/components/shared/EmailAttachments";
import CompanyScopeSwitch, { useCompanyScope } from "@/components/clickit/CompanyScopeSwitch";

export default function StatementActionModal({ client, onClose }) {
  const [loading, setLoading] = useState(false);
  const [emailMode, setEmailMode] = useState(false);
  const [emailTo, setEmailTo] = useState(client.email || "");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const { scope, setScope } = useCompanyScope();

  // Pre-fill with accounts contact email if set
  useEffect(() => {
    if (!client.accounts_contact_id) return;
    base44.entities.ClientContact.filter({ id: client.accounts_contact_id })
      .then(results => {
        const contact = results[0];
        if (contact?.email) setEmailTo(contact.email);
      })
      .catch(() => {});
  }, [client.accounts_contact_id]);

  const generate = async () => {
    setLoading(true);
    const res = await base44.functions.invoke("generateInvoiceStatement", { client_id: client.id, company: scope });
    setLoading(false);
    return res.data.html;
  };

  const handleView = async () => {
    const html = await generate();
    const win = window.open("", "_blank");
    win.document.write(html);
    win.document.close();
  };

  const handlePrint = async () => {
    const html = await generate();
    const win = window.open("", "_blank");
    win.document.write(html);
    win.document.close();
    win.onload = () => win.print();
  };

  const handleEmail = async () => {
    if (!emailTo) return;
    setSending(true);
    await base44.functions.invoke("sendStatementEmail", {
      client_id: client.id,
      company: scope,
      email_to: emailTo,
      attachment_urls: attachments.map(a => a.url),
    });
    setSending(false);
    setSent(true);
    setTimeout(onClose, 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">Statement — {client.company_name}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{scope === "clickit" ? "ClickIT invoices, ClickIT letterhead" : scope === "netevo" ? "Netevo invoices, Netevo letterhead" : "All invoices, Netevo letterhead"}</span>
          <CompanyScopeSwitch scope={scope} setScope={setScope} />
        </div>

        {!emailMode ? (
          <div className="space-y-2">
            <Button className="w-full justify-start gap-2" variant="outline" onClick={handleView} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4 text-blue-500" />}
              View Statement
            </Button>
            <Button className="w-full justify-start gap-2" variant="outline" onClick={handlePrint} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4 text-slate-600" />}
              Print Statement
            </Button>
            <Button className="w-full justify-start gap-2" variant="outline" onClick={() => setEmailMode(true)} disabled={loading}>
              <Mail className="h-4 w-4 text-green-600" />
              Email Statement
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="text-sm text-muted-foreground">
              Send to email address:
              {client.accounts_contact_id && <span className="ml-1 text-xs text-blue-600">(accounts contact)</span>}
            </label>
            <Input value={emailTo} onChange={e => setEmailTo(e.target.value)} placeholder="client@example.com" />
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Attachments (optional)</label>
              <EmailAttachments value={attachments} onChange={setAttachments} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEmailMode(false)} className="flex-1">Back</Button>
              <Button onClick={handleEmail} disabled={sending || sent || !emailTo} className="flex-1 gap-1">
                {sent ? "Sent ✓" : sending ? <><Loader2 className="h-4 w-4 animate-spin" /> Sending...</> : <><Mail className="h-4 w-4" /> Send</>}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}