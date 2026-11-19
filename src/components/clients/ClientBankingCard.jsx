import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Landmark, Save, X, Pencil, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ClientBankingCard({ client, onClientUpdated, controls = null, collapsed = false }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const startEdit = () => {
    setForm({
      consignment_bank_name: client.consignment_bank_name || "",
      consignment_account_holder: client.consignment_account_holder || "",
      consignment_account_number: client.consignment_account_number || "",
      consignment_sort_code: client.consignment_sort_code || "",
      consignment_payment_reference: client.consignment_payment_reference || "",
    });
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setForm(null);
  };

  const save = async () => {
    setSaving(true);
    try {
      const updated = await base44.entities.Client.update(client.id, form);
      onClientUpdated(form);
      setEditing(false);
      setForm(null);
    } catch (err) {
      alert("Failed to save banking details: " + (err.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  const hasData = client.consignment_bank_name || client.consignment_account_number || client.consignment_sort_code;

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className={`flex items-center justify-between ${collapsed ? "" : "mb-3"}`}>
        <div className="flex items-center gap-2">
          {controls}
          <Landmark className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">Consignment Banking Details</h3>
        </div>
        {editing ? (
          <div className="flex gap-1">
            <Button size="sm" onClick={save} disabled={saving} className="h-7 text-xs">
              {saving ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Save className="h-3 w-3 mr-1" />}
              Save
            </Button>
            <Button size="sm" variant="outline" onClick={cancel} disabled={saving} className="h-7 text-xs">
              <X className="h-3 w-3 mr-1" /> Cancel
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" onClick={startEdit} className="h-7 text-xs">
            <Pencil className="h-3 w-3 mr-1" /> Edit
          </Button>
        )}
      </div>
      {!collapsed && (<>
      <div className="space-y-2 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">Bank Name</p>
          {editing ? (
            <Input value={form.consignment_bank_name} onChange={e => setForm(f => ({ ...f, consignment_bank_name: e.target.value }))} className="h-8" placeholder="e.g. Barclays" />
          ) : (
            <p className="text-foreground">{client.consignment_bank_name || "—"}</p>
          )}
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Account Holder</p>
          {editing ? (
            <Input value={form.consignment_account_holder} onChange={e => setForm(f => ({ ...f, consignment_account_holder: e.target.value }))} className="h-8" placeholder="Name on account" />
          ) : (
            <p className="text-foreground">{client.consignment_account_holder || "—"}</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <p className="text-xs text-muted-foreground">Account Number</p>
            {editing ? (
              <Input value={form.consignment_account_number} onChange={e => setForm(f => ({ ...f, consignment_account_number: e.target.value }))} className="h-8 font-mono" placeholder="8 digits" />
            ) : (
              <p className="text-foreground font-mono">{client.consignment_account_number || "—"}</p>
            )}
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Sort Code</p>
            {editing ? (
              <Input value={form.consignment_sort_code} onChange={e => setForm(f => ({ ...f, consignment_sort_code: e.target.value }))} className="h-8 font-mono" placeholder="XX-XX-XX" />
            ) : (
              <p className="text-foreground font-mono">{client.consignment_sort_code || "—"}</p>
            )}
          </div>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Payment Reference</p>
          {editing ? (
            <Input value={form.consignment_payment_reference} onChange={e => setForm(f => ({ ...f, consignment_payment_reference: e.target.value }))} className="h-8" placeholder="Optional reference for payouts" />
          ) : (
            <p className="text-foreground">{client.consignment_payment_reference || "—"}</p>
          )}
        </div>
        {!editing && !hasData && (
          <p className="text-xs text-muted-foreground italic">No banking details on file for consignment payouts.</p>
        )}
      </div>
      </>)}
    </div>
  );
}