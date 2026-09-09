import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const VENDOR_TYPES = ["Vendor", "Supplier", "Manufacturer", "Distributor", "Service Provider", "Other"];
const CONTACT_ROLES = ["Sales", "Technical", "Support", "Accounts", "Management", "Other"];

const sel = "w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2";

const blankContact = () => ({ name: "", role: "Sales", email: "", phone: "", mobile: "", notes: "" });

export default function VendorFormModal({ vendor, onClose, onSave }) {
  const [form, setForm] = useState(vendor || {
    name: "", vendor_type: "Vendor", website: "", account_number: "",
    address_line1: "", address_line2: "", city: "", county: "", postcode: "", country: "UK",
    notes: "", contacts: [],
    nis2_criticality: "Non-essential", risk_level: "Low", risk_score: 0,
    data_access_level: "None", review_frequency_months: 12, incident_notification_sla_hours: 24,
    sla_documented: false, business_continuity_plan: false, security_certifications: []
  });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const addContact = () => set("contacts", [...(form.contacts || []), blankContact()]);

  const updateContact = (i, k, v) => {
    const contacts = [...(form.contacts || [])];
    contacts[i] = { ...contacts[i], [k]: v };
    set("contacts", contacts);
  };

  const removeContact = (i) => set("contacts", (form.contacts || []).filter((_, j) => j !== i));

  const save = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    if (vendor?.id) await base44.entities.Vendor.update(vendor.id, form);
    else await base44.entities.Vendor.create(form);
    setSaving(false);
    onSave();
  };

  const field = (label, key, placeholder = "") => (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <Input value={form[key] || ""} onChange={e => set(key, e.target.value)} placeholder={placeholder} className="text-sm" />
    </div>
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center justify-between">
            <DialogTitle>{vendor ? "Edit Supplier" : "Add Supplier"}</DialogTitle>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.name.trim()} className="bg-blue-600 hover:bg-blue-700 text-white">
                {saving ? "Saving..." : "Save Supplier"}
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Basic Info */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Basic Information</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Supplier Name *</label>
                <Input value={form.name || ""} onChange={e => set("name", e.target.value)} className="text-sm" placeholder="e.g. Tech Components Ltd" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.vendor_type || "Supplier"} onChange={e => set("vendor_type", e.target.value)} className={sel}>
                  {VENDOR_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              {field("Account Number", "account_number", "Your account ref with supplier")}
              {field("Website", "website", "https://example.com")}
              {field("Main Phone", "phone", "e.g. 01234 567890")}
            </div>
          </div>

          {/* Address */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Address</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">{field("Address Line 1", "address_line1")}</div>
              <div className="md:col-span-2">{field("Address Line 2", "address_line2")}</div>
              {field("City", "city")}
              {field("County", "county")}
              {field("Postcode", "postcode")}
              {field("Country", "country")}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
            <textarea
              value={form.notes || ""}
              onChange={e => set("notes", e.target.value)}
              rows={3}
              placeholder="General notes, support hours, return policies, etc."
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none"
            />
          </div>

          {/* NIS2 Supply Chain Risk */}
          <div className="border-t border-border pt-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">NIS2 Supply Chain Risk</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">NIS2 Criticality</label>
                <select value={form.nis2_criticality || "Non-essential"} onChange={e => set("nis2_criticality", e.target.value)} className={sel}>
                  {["Critical", "Important", "Non-essential"].map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Risk Level</label>
                <select value={form.risk_level || "Low"} onChange={e => set("risk_level", e.target.value)} className={sel}>
                  {["Low", "Medium", "High", "Critical"].map(r => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Risk Score (0-100)</label>
                <Input type="number" min="0" max="100" value={form.risk_score ?? 0} onChange={e => set("risk_score", parseInt(e.target.value) || 0)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Data Access Level</label>
                <select value={form.data_access_level || "None"} onChange={e => set("data_access_level", e.target.value)} className={sel}>
                  {["None", "Limited", "Full", "Privileged"].map(d => <option key={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Last Risk Assessment Date</label>
                <Input type="date" value={form.risk_assessment_date || ""} onChange={e => set("risk_assessment_date", e.target.value)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Next Review Date</label>
                <Input type="date" value={form.next_review_date || ""} onChange={e => set("next_review_date", e.target.value)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Review Frequency (months)</label>
                <Input type="number" min="1" value={form.review_frequency_months ?? 12} onChange={e => set("review_frequency_months", parseInt(e.target.value) || 12)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Incident Notification SLA (hours)</label>
                <Input type="number" min="1" value={form.incident_notification_sla_hours ?? 24} onChange={e => set("incident_notification_sla_hours", parseInt(e.target.value) || 24)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Security Certifications</label>
                <Input value={(form.security_certifications || []).join(", ")} onChange={e => set("security_certifications", e.target.value.split(",").map(s => s.trim()).filter(Boolean))} className="text-sm" placeholder="ISO 27001, SOC 2, Cyber Essentials" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Sub-processors / Sub-contractors</label>
                <Input value={form.sub_processor_list || ""} onChange={e => set("sub_processor_list", e.target.value)} className="text-sm" placeholder="Known sub-processors" />
              </div>
              <div className="flex items-center gap-6 pt-1">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={form.sla_documented || false} onChange={e => set("sla_documented", e.target.checked)} className="rounded" />
                  SLA Documented
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={form.business_continuity_plan || false} onChange={e => set("business_continuity_plan", e.target.checked)} className="rounded" />
                  BCP/DR Confirmed
                </label>
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Supply Chain Risk Notes</label>
                <textarea value={form.supply_chain_risk_notes || ""} onChange={e => set("supply_chain_risk_notes", e.target.value)} rows={2} placeholder="Risk assessment findings, mitigation notes, etc."
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
            </div>
          </div>

          {/* Contacts */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contacts</p>
              <Button size="sm" variant="outline" onClick={addContact} className="gap-1.5 h-7 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add Contact
              </Button>
            </div>
            <div className="space-y-3">
              {(form.contacts || []).length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">No contacts yet. Add Sales, Technical, Support contacts.</p>
              )}
              {(form.contacts || []).map((c, i) => (
                <div key={i} className="bg-muted/40 border border-border rounded-xl p-3 relative">
                  <button onClick={() => removeContact(i)} className="absolute top-2 right-2 text-muted-foreground hover:text-red-500 p-1">
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 pr-8">
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Name</label>
                      <Input value={c.name || ""} onChange={e => updateContact(i, "name", e.target.value)} className="text-sm h-8" placeholder="Contact name" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Role</label>
                      <select value={c.role || "Sales"} onChange={e => updateContact(i, "role", e.target.value)} className={`${sel} h-8 py-0`}>
                        {CONTACT_ROLES.map(r => <option key={r}>{r}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Email</label>
                      <Input type="email" value={c.email || ""} onChange={e => updateContact(i, "email", e.target.value)} className="text-sm h-8" placeholder="email@example.com" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Phone</label>
                      <Input value={c.phone || ""} onChange={e => updateContact(i, "phone", e.target.value)} className="text-sm h-8" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Mobile</label>
                      <Input value={c.mobile || ""} onChange={e => updateContact(i, "mobile", e.target.value)} className="text-sm h-8" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                      <Input value={c.notes || ""} onChange={e => updateContact(i, "notes", e.target.value)} className="text-sm h-8" placeholder="e.g. preferred contact method" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}