import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lock, Loader2, X } from "lucide-react";

/**
 * Asks for the signed-in person's own PSA password, then deletes the invoices or changes
 * their status on the server (invoiceProtectedAction), which checks the password first.
 * request: { action: "delete" | "status", invoices: [inv], status? }
 */
export default function InvoicePasswordModal({ request, onClose, onDone }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!request) return null;
  const { action, invoices = [], status } = request;
  const n = invoices.length;
  const label = n === 1 ? `invoice ${invoices[0].invoice_number || ""}`.trim() : `${n} invoices`;
  const isDelete = action === "delete";

  const submit = async (e) => {
    e?.preventDefault();
    if (!password || busy) return;
    setBusy(true); setError("");
    try {
      const res = await base44.functions.invoke("invoiceProtectedAction", {
        action, status, password, invoice_ids: invoices.map((i) => i.id),
      });
      if (res?.data?.error) throw new Error(res.data.error);
      onDone?.(res?.data || {});
    } catch (err) {
      setError(err?.response?.data?.error || err?.data?.error || err?.message || "Something went wrong");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 flex items-center justify-center p-4" onClick={(e) => { e.stopPropagation(); if (!busy) onClose?.(); }}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${isDelete ? "bg-red-500/15 text-red-600" : "bg-primary/15 text-primary"}`}><Lock className="h-4 w-4" /></div>
          <div className="flex-1">
            <h3 className="font-semibold text-foreground">{isDelete ? `Delete ${label}?` : `Mark ${label} as ${status}?`}</h3>
            <p className="text-xs text-muted-foreground mt-1">
              {isDelete ? "This can't be undone. " : ""}Enter your PSA password to confirm. The change is recorded in the audit log.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        {n > 1 && n <= 8 && (
          <p className="text-xs text-muted-foreground">{invoices.map((i) => i.invoice_number).filter(Boolean).join(", ")}</p>
        )}
        <Input type="password" autoFocus autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" size="sm" disabled={!password || busy} className={isDelete ? "bg-red-600 hover:bg-red-700 text-white" : ""}>
            {busy && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}{isDelete ? "Delete" : "Change status"}
          </Button>
        </div>
      </form>
    </div>
  );
}
