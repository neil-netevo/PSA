import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { User, Mail, Phone, Pencil, Plus, Check, X, CreditCard } from "lucide-react";
import { toast } from "sonner";

export default function AccountsContactCard({ client, contacts, onContactsChanged, onClientUpdated, controls = null, collapsed = false }) {
  const [mode, setMode] = useState("view"); // "view" | "pick" | "create"
  const [saving, setSaving] = useState(false);
  const [newContact, setNewContact] = useState({ first_name: "", last_name: "", job_title: "", email: "", phone: "", mobile: "" });

  const accountsContact = contacts.find(c => c.id === client.accounts_contact_id) || null;

  const assignContact = async (contactId) => {
    setSaving(true);
    await base44.entities.Client.update(client.id, { accounts_contact_id: contactId });
    onClientUpdated({ accounts_contact_id: contactId });
    setMode("view");
    setSaving(false);
    toast.success("Accounts contact updated");
  };

  const handleCreateAndAssign = async () => {
    if (!newContact.first_name) return;
    setSaving(true);
    const created = await base44.entities.ClientContact.create({ client_id: client.id, ...newContact });
    await base44.entities.Client.update(client.id, { accounts_contact_id: created.id });
    onContactsChanged();
    onClientUpdated({ accounts_contact_id: created.id });
    setMode("view");
    setSaving(false);
    toast.success("Accounts contact created and assigned");
  };

  const handleClear = async () => {
    setSaving(true);
    await base44.entities.Client.update(client.id, { accounts_contact_id: null });
    onClientUpdated({ accounts_contact_id: null });
    setSaving(false);
    toast.success("Accounts contact cleared");
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className={`flex items-center justify-between ${collapsed ? "" : "mb-3"}`}>
        <div className="flex items-center gap-2">
          {controls}
          <CreditCard className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">Accounts Contact</h3>
        </div>
        {mode === "view" && (
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setMode("pick")}>
              <Pencil className="h-3 w-3" /> {accountsContact ? "Change" : "Assign"}
            </Button>
            {accountsContact && (
              <Button variant="ghost" size="sm" className="h-7 text-xs text-red-500 hover:text-red-700" onClick={handleClear} disabled={saving}>
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>
        )}
      </div>
      {!collapsed && (<>

      {mode === "view" && (
        <>
          {accountsContact ? (
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <User className="h-3.5 w-3.5 text-muted-foreground" />
                {[accountsContact.first_name, accountsContact.last_name].filter(Boolean).join(" ")}
                {accountsContact.job_title && <span className="text-xs text-muted-foreground">· {accountsContact.job_title}</span>}
              </div>
              {accountsContact.email && (
                <a href={`mailto:${accountsContact.email}`} className="text-blue-600 hover:underline flex items-center gap-1.5 text-xs">
                  <Mail className="h-3 w-3" /> {accountsContact.email}
                </a>
              )}
              {(accountsContact.phone || accountsContact.mobile) && (
                <a href={`tel:${accountsContact.phone || accountsContact.mobile}`} className="text-green-600 hover:underline flex items-center gap-1.5 text-xs">
                  <Phone className="h-3 w-3" /> {accountsContact.phone || accountsContact.mobile}
                </a>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No accounts contact assigned. Invoices and statements will use the primary client email.</p>
          )}
        </>
      )}

      {mode === "pick" && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground mb-2">Select an existing contact or create a new one:</p>
          {contacts.length > 0 ? (
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {contacts.map(c => (
                <button
                  key={c.id}
                  onClick={() => assignContact(c.id)}
                  disabled={saving}
                  className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors hover:bg-blue-50 hover:border-blue-300 ${client.accounts_contact_id === c.id ? "border-blue-400 bg-blue-50" : "border-border"}`}
                >
                  <span className="font-medium text-foreground">{[c.first_name, c.last_name].filter(Boolean).join(" ")}</span>
                  {c.job_title && <span className="text-xs text-muted-foreground ml-1.5">· {c.job_title}</span>}
                  {c.email && <div className="text-xs text-muted-foreground">{c.email}</div>}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No contacts yet.</p>
          )}
          <div className="flex gap-2 pt-1">
            <Button variant="outline" size="sm" className="text-xs gap-1 flex-1" onClick={() => setMode("create")}>
              <Plus className="h-3 w-3" /> New Contact
            </Button>
            <Button variant="ghost" size="sm" className="text-xs" onClick={() => setMode("view")}>Cancel</Button>
          </div>
        </div>
      )}

      {mode === "create" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground block mb-0.5">First Name *</label>
              <Input value={newContact.first_name} onChange={e => setNewContact(p => ({ ...p, first_name: e.target.value }))} className="h-8 text-sm" placeholder="First" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground block mb-0.5">Last Name</label>
              <Input value={newContact.last_name} onChange={e => setNewContact(p => ({ ...p, last_name: e.target.value }))} className="h-8 text-sm" placeholder="Last" />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-0.5">Job Title</label>
            <Input value={newContact.job_title} onChange={e => setNewContact(p => ({ ...p, job_title: e.target.value }))} className="h-8 text-sm" placeholder="e.g. Accounts Manager" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-0.5">Email</label>
            <Input type="email" value={newContact.email} onChange={e => setNewContact(p => ({ ...p, email: e.target.value }))} className="h-8 text-sm" placeholder="accounts@company.com" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-muted-foreground block mb-0.5">Phone</label>
              <Input value={newContact.phone} onChange={e => setNewContact(p => ({ ...p, phone: e.target.value }))} className="h-8 text-sm" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground block mb-0.5">Mobile</label>
              <Input value={newContact.mobile} onChange={e => setNewContact(p => ({ ...p, mobile: e.target.value }))} className="h-8 text-sm" />
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            <Button size="sm" className="text-xs gap-1 flex-1" onClick={handleCreateAndAssign} disabled={saving || !newContact.first_name}>
              <Check className="h-3 w-3" /> {saving ? "Saving..." : "Create & Assign"}
            </Button>
            <Button variant="ghost" size="sm" className="text-xs" onClick={() => setMode("pick")}>Back</Button>
          </div>
        </div>
      )}
      </>)}
    </div>
  );
}