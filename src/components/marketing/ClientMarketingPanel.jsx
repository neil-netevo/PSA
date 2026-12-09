import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { MailCheck, MailX, Link2, Loader2, MousePointerClick, Eye, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BASIS_LABELS, BLOCK_LABELS } from "@/lib/marketingConsent";
import ClientSequenceCard from "@/components/marketing/ClientSequenceCard";

const SOURCES = ["Phone call", "In person", "Email reply", "Paper form", "Website form", "Other"];
const SOURCE_LABELS = {
  unsubscribe_link: "Unsubscribe link", one_click_unsubscribe: "One-click unsubscribe (mail app)",
  optin_link: "Opt-in link", spam_complaint: "Marked as spam", staff: "Staff",
};
const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

export default function ClientMarketingPanel({ client, onChanged }) {
  const [sends, setSends] = useState(null);
  const [consents, setConsents] = useState([]);
  const [clicks, setClicks] = useState([]);
  const [recording, setRecording] = useState(null); // "given" | "withdrawn"
  const [source, setSource] = useState(SOURCES[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");

  const load = async () => {
    const [s, c, e] = await Promise.all([
      base44.entities.CampaignSend.filter({ client_id: client.id }, "-created_date", 100).catch(() => []),
      base44.entities.ConsentRecord.filter({ client_id: client.id }, "-recorded_at", 50).catch(() => []),
      base44.entities.CampaignEvent.filter({ client_id: client.id, type: "click" }, "-at", 50).catch(() => []),
    ]);
    setSends(s); setConsents(c); setClicks(e);
  };
  useEffect(() => { load(); }, [client.id]);

  // Consent is worked out on the server (the same rules as audiences, sends and sequences).
  const [consent, setConsent] = useState(null);
  useEffect(() => {
    base44.functions.invoke("campaignAudience", { action: "client_consent", client_id: client.id })
      .then(r => setConsent(r.data)).catch(() => setConsent({ ok: false, label: "Couldn't check consent" }));
  }, [client.id, client.updated_date, client.legal_form, client.status, client.marketing_email_opt_out, client.email_opt_in, client.email]);

  const record = async () => {
    setBusy(true);
    await base44.functions.invoke("campaignAudience", { action: "record_consent", client_id: client.id, status: recording, source, note });
    setBusy(false); setRecording(null); setNote("");
    await load();
    onChanged?.();
  };

  const clearBounce = async () => {
    await base44.functions.invoke("campaignAudience", { action: "clear_bounce", client_id: client.id });
    onChanged?.();
  };

  const getLink = async () => {
    const r = await base44.functions.invoke("campaignAudience", { action: "preference_link", client_id: client.id, kind: "optin" });
    setLink(r.data.url);
    navigator.clipboard?.writeText(r.data.url).catch(() => {});
  };

  const tracked = (sends || []).filter(s => s.tracking_token && s.status !== "failed");
  const opened = tracked.filter(s => s.first_opened_at).length;
  const clicked = tracked.filter(s => s.first_clicked_at).length;

  return (
    <div className="space-y-4">
      {/* Consent */}
      <div className="flex items-start justify-between gap-3 flex-wrap rounded-lg border border-border p-3">
        <div className="flex items-start gap-2.5">
          {consent?.ok ? <MailCheck className="h-5 w-5 text-emerald-600 mt-0.5" /> : <MailX className="h-5 w-5 text-muted-foreground mt-0.5" />}
          <div>
            <p className="text-sm font-medium text-foreground">
              {!consent ? "Checking marketing consent…" : consent.ok ? `May receive marketing email: ${consent.label || BASIS_LABELS[consent.basis]}` : `No marketing email: ${consent.label || BLOCK_LABELS[consent.reason]}`}
            </p>
            {consent?.lawful_basis && (
              <p className="text-xs text-muted-foreground">{consent.lawful_basis.text} · <a href={consent.lawful_basis.privacy_url} target="_blank" rel="noreferrer" className="underline">privacy notice</a></p>
            )}
            {consent?.soft_opt_in_audiences && <p className="text-xs text-muted-foreground">{consent.soft_opt_in_audiences}</p>}
            {consent?.needs_legal_form && <p className="text-xs text-amber-700">Set the legal form in the Sales section to work out whether they can be emailed.</p>}
            <p className="text-xs text-muted-foreground">
              {client.email || "No email address"}
              {client.marketing_opt_out_at && client.marketing_email_opt_out && ` · unsubscribed ${fmt(client.marketing_opt_out_at)}`}
            </p>
            {client.email_bounced && (
              <p className="text-xs text-red-600 mt-1">Emails to {client.email_bounced_address || "this address"} bounced{client.email_bounce_reason ? ` (${client.email_bounce_reason})` : ""}, so no emails (campaigns, invoices or tickets) are sent to it. Change the email address, or <button className="underline" onClick={clearBounce}>clear the bounce</button> if the mailbox is working again.</p>
            )}
          </div>
        </div>
        <div className="flex gap-1.5 flex-wrap">
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setRecording("given")}><UserCheck className="h-3.5 w-3.5" /> Record opt-in</Button>
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setRecording("withdrawn")}><UserX className="h-3.5 w-3.5" /> Record opt-out</Button>
          <Button size="sm" variant="ghost" className="h-8 text-xs gap-1" onClick={getLink} title="Copy a link the client can use to opt in"><Link2 className="h-3.5 w-3.5" /> Opt-in link</Button>
        </div>
      </div>

      <ClientSequenceCard client={client} onChanged={() => { load(); onChanged?.(); }} />

      {link && (
        <div className="text-xs rounded-lg bg-muted p-2.5 break-all">
          <span className="font-medium">Copied.</span> Send this to the client (for example in a text) so they can opt in themselves: {link}
        </div>
      )}

      {recording && (
        <div className="rounded-lg border border-border p-3 space-y-2 bg-muted/30">
          <p className="text-sm font-medium">{recording === "given" ? "Client agreed to marketing emails" : "Client asked to stop marketing emails"}</p>
          <div className="flex gap-2 flex-wrap">
            <select value={source} onChange={e => setSource(e.target.value)} className="rounded-md bg-background border border-input text-sm px-3 py-1.5">
              {SOURCES.map(s => <option key={s}>{s}</option>)}
            </select>
            <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" className="h-9 flex-1 min-w-40" />
            <Button size="sm" onClick={record} disabled={busy}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setRecording(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {/* Engagement */}
      {sends === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : sends.length === 0 ? (
        <p className="text-sm text-muted-foreground">No campaign emails sent to this client yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-border p-2.5"><p className="text-lg font-bold">{sends.length}</p><p className="text-xs text-muted-foreground">emails sent</p></div>
            <div className="rounded-lg border border-border p-2.5"><p className="text-lg font-bold">{opened}<span className="text-xs text-muted-foreground font-normal">/{tracked.length}</span></p><p className="text-xs text-muted-foreground">probably opened</p></div>
            <div className="rounded-lg border border-border p-2.5"><p className="text-lg font-bold text-emerald-600">{clicked}<span className="text-xs text-muted-foreground font-normal">/{tracked.length}</span></p><p className="text-xs text-muted-foreground">clicked</p></div>
          </div>
          <div className="divide-y divide-border rounded-lg border border-border">
            {sends.slice(0, 20).map(s => (
              <div key={s.id} className="flex items-center gap-3 px-3 py-2 text-xs flex-wrap">
                <span className="text-muted-foreground w-36">{fmt(s.sent_at || s.created_date)}</span>
                <span className="flex-1 min-w-40 truncate text-foreground" title={s.subject}>{s.subject || s.template_name}</span>
                {s.status !== "sent" && <span className="text-red-600">{s.status}</span>}
                {s.tracking_token && (s.first_opened_at
                  ? <span className="flex items-center gap-1 text-foreground"><Eye className="h-3 w-3" /> opened</span>
                  : <span className="text-muted-foreground">not opened</span>)}
                {s.first_clicked_at && <span className="flex items-center gap-1 text-emerald-700"><MousePointerClick className="h-3 w-3" /> clicked</span>}
                {s.unsubscribed_at && <span className="text-red-600">unsubscribed</span>}
              </div>
            ))}
          </div>
        </>
      )}

      {clicks.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Links clicked</p>
          <ul className="text-xs space-y-0.5">
            {clicks.slice(0, 10).map(e => (
              <li key={e.id} className="flex gap-2"><span className="text-muted-foreground w-36 flex-shrink-0">{fmt(e.at)}</span><a href={e.url} target="_blank" rel="noreferrer" className="truncate text-primary hover:underline">{e.url}</a></li>
            ))}
          </ul>
        </div>
      )}

      {consents.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Consent history</p>
          <ul className="text-xs space-y-0.5">
            {consents.map(c => (
              <li key={c.id} className="flex gap-2 flex-wrap">
                <span className="text-muted-foreground w-36">{fmt(c.recorded_at)}</span>
                <span className={c.status === "given" ? "text-emerald-700" : "text-red-600"}>{c.status === "given" ? "Opted in" : "Opted out"}</span>
                <span className="text-muted-foreground">via {SOURCE_LABELS[c.source] || c.source}{c.recorded_by && c.recorded_by !== "client" ? ` · ${c.recorded_by}` : ""}{c.note ? ` · ${c.note}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
