import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, X, Send, Copy, Check, Printer, PenLine, Eye } from "lucide-react";

const errMsg = (e) => e?.response?.data?.error || e?.message || String(e);
const when = (d) => d ? new Date(d).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

/** Send a contract for signature by email, copy its link, print it, or sign it in person. */
export default function SendContractModal({ contract, client, onClose, onSent }) {
  const [to, setTo] = useState(contract.sent_to || client?.email || "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(null);
  const signed = !!contract.signature?.signed_at;

  const link = async () => {
    const r = await base44.functions.invoke("contracts", { action: "link", contract_id: contract.id });
    if (r.data?.error) throw new Error(r.data.error);
    return r.data.url;
  };
  const run = async (k, fn) => { setBusy(k); setErr(""); try { await fn(); } catch (e) { setErr(errMsg(e)); } setBusy(""); };

  const send = () => run("send", async () => {
    const r = await base44.functions.invoke("contracts", { action: "send", contract_id: contract.id, to, message });
    if (r.data?.error) throw new Error(r.data.error);
    setSent(r.data.to); onSent?.();
  });
  const copy = () => run("copy", async () => { await navigator.clipboard.writeText(await link()); setCopied(true); setTimeout(() => setCopied(false), 1500); });
  const open = (q) => run(q, async () => { const u = await link(); window.open(`${u}${q === "print" ? "?print=1" : q === "person" ? "?in_person=1" : ""}`, "_blank", "noopener"); });

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl w-full max-w-lg p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <h3 className="font-semibold text-foreground">{contract.title}</h3>
            <p className="text-xs text-muted-foreground">{contract.contract_number} · {contract.status}
              {contract.sent_at && ` · sent ${when(contract.sent_at)} to ${contract.sent_to}`}
              {contract.viewed_at && ` · opened ${when(contract.viewed_at)}`}</p>
          </div>
          <button onClick={onClose}><X className="h-4 w-4 text-muted-foreground" /></button>
        </div>

        {!contract.content ? (
          <p className="text-sm text-amber-700">This contract has no agreement text yet. Edit it and use "Fill in from template" first.</p>
        ) : signed ? (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">
            Signed by <span className="font-medium">{contract.signature.name}</span>{contract.signature.position ? `, ${contract.signature.position}` : ""} on {when(contract.signature.signed_at)}
            {contract.signature.in_person ? " (in person)" : ""}.
            <p className="text-xs text-emerald-700 mt-1">IP {contract.signature.ip || "unknown"} · document fingerprint {String(contract.signature.content_sha256 || "").slice(0, 12)}…</p>
          </div>
        ) : sent ? (
          <p className="text-sm text-emerald-700 flex items-center gap-1.5"><Check className="h-4 w-4" /> Sent to {sent}. You'll get a notification when it's signed.</p>
        ) : (
          <div className="space-y-2">
            <div><label className="text-xs text-muted-foreground">Email to</label><Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@example.com" /></div>
            <div><label className="text-xs text-muted-foreground">Message (optional, replaces the standard wording)</label>
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} className="w-full rounded-md bg-background border border-input text-sm px-3 py-2" /></div>
            <Button disabled={!!busy || !to} onClick={send} className="gap-1.5">{busy === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {contract.sent_at ? "Send again" : "Send for signature"}</Button>
          </div>
        )}

        {contract.content && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => open("view")}><Eye className="h-3.5 w-3.5" /> View</Button>
            <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => open("print")}><Printer className="h-3.5 w-3.5" /> Print</Button>
            {!signed && <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => open("person")}><PenLine className="h-3.5 w-3.5" /> Sign in person</Button>}
            <Button size="sm" variant="ghost" className="gap-1.5" disabled={!!busy} onClick={copy}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy link</Button>
          </div>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </div>
  );
}
