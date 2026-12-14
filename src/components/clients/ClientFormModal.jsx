import { normaliseW3w, isW3w } from "@/lib/what3words";
import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { useDraggable } from "@/hooks/useDraggable";
import { X, Plus, Trash2, User, Link2, Eye, EyeOff, Ticket } from "lucide-react";
import EmailDomainInput from "@/components/shared/EmailDomainInput";
import TagInput from "@/components/shared/TagInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getClientDisplayName } from "@/components/clients/ClientSearchPicker";

export default function ClientFormModal({ client, allClients = [], onClose, onSave, embedded = false, initialContacts, defaults = null }) {
  const { dragHandleProps, modalStyle } = useDraggable();
  const [tab, setTab] = useState("details");
  const [form, setForm] = useState(client || {
    company_name: "", first_name: "", last_name: "", email: "", phone: "", home_phone: "", mobile: "",
    address_line1: "", address_line2: "", city: "", county: "", postcode: "", what3words: "", country: "UK", location: "",
    client_type: "Break/Fix", status: "Active", payment_terms: "Immediate", parent_client_id: "",
    sms_opt_in: false, email_opt_in: false, newsletter_opt_in: false, gdpr_consent: false,
    archived: false, tax_rate: "", notes: "", custom_notes: "",
    ...(defaults || {}),   // e.g. filled in from the email that started a ticket
  });
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [parentSearch, setParentSearch] = useState(() => { const p = allClients.find(c => c.id === client?.parent_client_id); return p ? getClientDisplayName(p) : ""; });
  const [parentOpen, setParentOpen] = useState(false);
  const parentRef = useRef(null);

  const capitalise = (v) => v ? v.charAt(0).toUpperCase() + v.slice(1) : v;

  const validateEmail = (v) => {
    if (!v) return "";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "Invalid email address";
  };

  const validatePhone = (v) => {
    if (!v) return "";
    const stripped = v.replace(/[\s\-().+]/g, "");
    return /^\d{7,15}$/.test(stripped) ? "" : "Invalid phone number";
  };

  const handleNameBlur = (k) => (e) => {
    const corrected = capitalise(e.target.value.trim());
    if (corrected !== form[k]) set(k, corrected);
  };

  const handleEmailBlur = (e) => {
    const err = validateEmail(e.target.value);
    setFieldErrors(f => ({ ...f, email: err }));
  };

  const handlePhoneBlur = (k) => (e) => {
    const err = validatePhone(e.target.value);
    setFieldErrors(f => ({ ...f, [k]: err }));
  };
  const [contacts, setContacts] = useState(initialContacts || []);

  useEffect(() => {
    const handler = (e) => { if (parentRef.current && !parentRef.current.contains(e.target)) setParentOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);
  const [newContact, setNewContact] = useState({ first_name: "", last_name: "", job_title: "", email: "", phone: "", mobile: "" });
  const [addingContact, setAddingContact] = useState(false);

  useEffect(() => {
    if (client?.id && !initialContacts) {
      base44.entities.ClientContact.filter({ client_id: client.id }).then(setContacts);
    }
  }, [client?.id]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const [saveError, setSaveError] = useState("");

  const save = async ({ openNewTicket = false, andClose = true } = {}) => {
    // Derive company_name from first/last if blank
    let company_name = form.company_name?.trim();
    if (!company_name) {
      const fullName = [form.first_name, form.last_name].filter(Boolean).join(" ").trim();
      if (!fullName) {
        setSaveError("Please enter a Business Name or First/Last Name.");
        return;
      }
      company_name = fullName;
    }
    setSaveError("");
    setSaving(true);
    const sanitized = {
      ...form,
      company_name,
      tax_rate: form.tax_rate === "" || form.tax_rate === null || form.tax_rate === undefined ? null : Number(form.tax_rate),
      credit_limit: form.credit_limit === "" || form.credit_limit === null || form.credit_limit === undefined ? null : Number(form.credit_limit),
      what3words: normaliseW3w(form.what3words),
    };
    if (form.what3words && !isW3w(form.what3words)) {
      setSaveError("what3words should be three words separated by dots, like ///filled.count.soap");
      setSaving(false);
      return;
    }
    if (client?.id) {
      await base44.entities.Client.update(client.id, sanitized);
      setSaving(false);
      onSave(null, { andClose });
    } else {
      let ref = sanitized.client_ref;
      if (!ref) {
        const existing = await base44.entities.Client.list();
        const maxRef = existing.reduce((max, c) => {
          const n = parseInt(c.client_ref);
          return isNaN(n) ? max : Math.max(max, n);
        }, 0);
        ref = String(maxRef + 1);
      }
      const today = new Date().toISOString().slice(0, 10);
      // Prospects aren't customers yet: "customer since" is set when they're marked as won.
      const since = sanitized.status === "Prospect" && !sanitized.customer_since ? {} : { customer_since: sanitized.customer_since || today, customer_since_source: sanitized.customer_since ? (sanitized.customer_since_source || "entered") : "date added to the PSA" };
      const created = await base44.entities.Client.create({ ...sanitized, client_ref: ref, ...since, ...(sanitized.status === "Prospect" ? { client_category: sanitized.client_category || "Business" } : {}) });
      setSaving(false);
      onSave(created, { openNewTicket });
    }
  };

  const saveContact = async () => {
    if (!newContact.first_name) return;
    const created = await base44.entities.ClientContact.create({ ...newContact, client_id: client?.id || "" });
    setContacts(prev => [...prev, created]);
    setNewContact({ first_name: "", last_name: "", job_title: "", email: "", phone: "", mobile: "" });
    setAddingContact(false);
  };

  const deleteContact = async (id) => {
    await base44.entities.ClientContact.delete(id);
    setContacts(prev => prev.filter(c => c.id !== id));
  };

  const [showPin, setShowPin] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [pinSaved, setPinSaved] = useState(false);

  const savePortalPin = async () => {
    if (!client?.id || newPin.length !== 4 || !/^\d{4}$/.test(newPin)) return;
    await base44.entities.Client.update(client.id, {
      custom_fields: { ...(form.custom_fields || {}), portal_pin: newPin, portal_pin_temp: null, portal_pin_temp_expiry: null }
    });
    setForm(f => ({ ...f, custom_fields: { ...(f.custom_fields || {}), portal_pin: newPin, portal_pin_temp: null, portal_pin_temp_expiry: null } }));
    setPinSaved(true);
    setNewPin("");
    setTimeout(() => setPinSaved(false), 3000);
  };

  const clearPortalPin = async () => {
    if (!client?.id || !confirm("Clear portal PIN? The client will not be able to log in until a new PIN is set.")) return;
    await base44.entities.Client.update(client.id, {
      custom_fields: { ...(form.custom_fields || {}), portal_pin: null, portal_pin_temp: null, portal_pin_temp_expiry: null }
    });
    setForm(f => ({ ...f, custom_fields: { ...(f.custom_fields || {}), portal_pin: null, portal_pin_temp: null, portal_pin_temp_expiry: null } }));
  };

  const TABS = [["details", "Details"], ["address", "Address"], ["financial", "Financial"], ["marketing", "Marketing"], ["contacts", "Contacts"], ["portal", "Portal"]];

  const content = (
      <div className={embedded ? "flex flex-col h-full bg-card" : "bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col"} data-draggable-modal={!embedded || undefined} style={embedded ? {} : modalStyle}>
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0" {...(embedded ? {} : dragHandleProps)}>
          <h2 className="text-lg font-semibold text-foreground select-none">{client ? "Edit Client" : "Add Client"}</h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            {!client && (
              <Button onClick={() => save({ openNewTicket: true })} disabled={saving} variant="outline" className="border-green-500 text-green-600 hover:bg-green-50 gap-1.5">
                <Ticket className="h-4 w-4" />
                {saving ? "Saving..." : "Save & New Ticket"}
              </Button>
            )}
            <Button onClick={() => save({ andClose: false })} disabled={saving} variant="outline" className="border-blue-500 text-blue-600 hover:bg-blue-50">
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button onClick={() => save({ andClose: true })} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
              {saving ? "Saving..." : "Save & Close"}
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>

        <div className="flex gap-0 px-2 border-b border-border flex-shrink-0 overflow-x-auto">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors ${tab === k ? "border-blue-500 text-blue-600" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {tab === "details" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {(client?.id || form.client_ref) && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Client ID</label>
                  <div className="flex items-center h-9 px-3 rounded-md bg-muted border border-border text-foreground text-sm font-mono select-all">
                    {form.client_ref || <span className="text-muted-foreground italic">Auto-generated on save</span>}
                  </div>
                </div>
              )}
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Business Name <span className="text-muted-foreground/60">(leave blank to use First &amp; Last Name)</span></label>
                <Input value={form.company_name || ""} onChange={e => { set("company_name", e.target.value); setSaveError(""); }} onBlur={e => { const c = capitalise(e.target.value.trim()); if (c !== form.company_name) set("company_name", c); }} className="text-sm" placeholder="e.g. Acme Ltd / John & Jane Smith" />
              </div>
              {saveError && (
                <div className="md:col-span-2">
                  <p className="text-sm text-red-400">{saveError}</p>
                </div>
              )}
              {[["first_name", "First Name"], ["last_name", "Last Name"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} onBlur={handleNameBlur(k)} className="text-sm" />
                </div>
              ))}
              {[["mobile", "Mobile"], ["home_phone", "Home No."], ["phone", "Business No."]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => { set(k, e.target.value); setFieldErrors(f => ({ ...f, [k]: "" })); }} onBlur={handlePhoneBlur(k)} className={`text-sm ${fieldErrors[k] ? "border-red-400" : ""}`} />
                  {fieldErrors[k] && <p className="text-xs text-red-400 mt-0.5">{fieldErrors[k]}</p>}
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Website</label>
                <Input value={form.website || ""} onChange={e => set("website", e.target.value)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Email</label>
                <EmailDomainInput value={form.email || ""} onChange={v => { set("email", v); setFieldErrors(f => ({ ...f, email: "" })); }} onBlur={handleEmailBlur} />
                {fieldErrors.email && <p className="text-xs text-red-400 mt-0.5">{fieldErrors.email}</p>}
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client Type</label>
                <select value={form.client_type || ""} onChange={e => set("client_type", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Managed Services", "Break/Fix", "Retail", "Internal", "Prospect"].map(v => <option key={v}>{v}</option>)}
                </select>
                {form.client_type === "Managed Services" && <p className="text-xs text-muted-foreground mt-1">Includes the daily IT service status email, sent to the email address above.</p>}
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Customer Since</label>
                <Input type="date" value={String(form.customer_since || "").slice(0, 10)} max={new Date().toISOString().slice(0, 10)}
                  onChange={e => setForm(f => ({ ...f, customer_since: e.target.value, customer_since_source: "entered" }))} className="text-sm" />
                {form.customer_since_source && form.customer_since_source !== "entered" && (
                  <p className="text-xs text-muted-foreground mt-1">{form.customer_since_source === "date added to the PSA" ? "The date they were added to the PSA." : form.customer_since_source === "won from prospect" ? "The day they were marked as won." : `Worked out from their ${form.customer_since_source}.`} Change it if you know the real date.</p>
                )}
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client Category</label>
                <select value={form.client_category || ""} onChange={e => set("client_category", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">— Select —</option>
                  {["Business", "Residential", "Both"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Status</label>
                <select value={form.status || ""} onChange={e => set("status", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Active", "Inactive", "Prospect", "On Hold"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div className="md:col-span-2" ref={parentRef}>
                <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1"><Link2 className="h-3 w-3" /> Parent Client (for families / subsidiaries)</label>
                <div className="relative">
                  <Input
                    value={parentSearch}
                    onChange={e => { setParentSearch(e.target.value); setParentOpen(true); }}
                    onFocus={() => setParentOpen(true)}
                    placeholder="Search clients..."
                    className="text-sm"
                  />
                  {parentOpen && (
                    <div className="absolute z-50 mt-1 w-full bg-card border border-border rounded-lg shadow-xl max-h-52 overflow-y-auto">
                      <button
                        type="button"
                        className="w-full text-left px-3 py-2 text-sm text-muted-foreground hover:bg-muted italic"
                        onMouseDown={() => { set("parent_client_id", ""); setParentSearch(""); setParentOpen(false); }}
                      >
                        — None (standalone client) —
                      </button>
                      {allClients
                        .filter(c => !c.archived && c.id !== client?.id && getClientDisplayName(c).toLowerCase().includes(parentSearch.toLowerCase()))
                        .map(c => (
                          <button
                            key={c.id}
                            type="button"
                            className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted"
                            onMouseDown={() => { set("parent_client_id", c.id); setParentSearch(getClientDisplayName(c)); setParentOpen(false); }}
                          >
                            {getClientDisplayName(c)}
                          </button>
                        ))
                      }
                    </div>
                  )}
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
                <textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Custom Notes</label>
                <textarea value={form.custom_notes || ""} onChange={e => set("custom_notes", e.target.value)} rows={2} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Tags</label>
                <TagInput entityType="client" value={form.tags || []} onChange={v => set("tags", v)} placeholder="Add tags..." />
              </div>
              <div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={!!form.archived} onChange={e => set("archived", e.target.checked)} className="rounded" />
                  <span className="text-xs text-muted-foreground">Mark as archived</span>
                </label>
              </div>
            </div>
          )}

          {tab === "address" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Address 1</label>
                <Input value={form.address_line1 || ""} onChange={e => set("address_line1", e.target.value)} className="text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Address 2</label>
                <Input value={form.address_line2 || ""} onChange={e => set("address_line2", e.target.value)} className="text-sm" />
              </div>
              {[["city", "Town"], ["county", "County"], ["postcode", "Postcode"], ["what3words", "what3words (///word.word.word)"], ["country", "Country"], ["location", "Location / Site"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="text-sm" />
                </div>
              ))}
            </div>
          )}

          {tab === "financial" && (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {[["vat_number", "VAT Number"], ["company_number", "Company Number"], ["account_number", "Account Number"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input value={form[k] || ""} onChange={e => set(k, e.target.value)} className="text-sm" />
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Tax Rate %</label>
                <Input type="number" value={form.tax_rate ?? ""} onChange={e => set("tax_rate", e.target.value)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Credit Limit (£)</label>
                <Input type="number" value={form.credit_limit ?? ""} onChange={e => set("credit_limit", e.target.value)} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Payment Terms</label>
                <select value={form.payment_terms || ""} onChange={e => set("payment_terms", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Immediate", "7 Days", "14 Days", "30 Days", "60 Days"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
            </div>
          )}

          {tab === "marketing" && (
            <div className="p-4 space-y-4">
              <p className="text-xs text-muted-foreground">Communication preferences and GDPR consent.</p>
              {form.marketing_email_opt_out && (
                <p className="text-xs rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 p-2.5">
                  This client unsubscribed from marketing emails{form.marketing_opt_out_at ? ` on ${new Date(form.marketing_opt_out_at).toLocaleDateString("en-GB")}` : ""}. Only tick Email Marketing again if they've asked to opt back in.
                </p>
              )}
              <div className="grid grid-cols-1 gap-3">
                {[["sms_opt_in", "SMS", "Client consents to receive SMS messages"],
                  ["email_opt_in", "Email Marketing", "Client consents to receive marketing emails"],
                  ["newsletter_opt_in", "Newsletter", "Client subscribed to newsletter"],
                  ["gdpr_consent", "GDPR Consent", "Client has given GDPR consent"]].map(([k, l, desc]) => (
                  <label key={k} className="flex items-center gap-3 p-3 bg-muted border border-border rounded-lg cursor-pointer hover:bg-accent">
                    <input type="checkbox" checked={!!form[k]} onChange={e => {
                      set(k, e.target.checked);
                      // Ticking marketing consent again clears an earlier unsubscribe.
                      if (e.target.checked && (k === "email_opt_in" || k === "newsletter_opt_in")) set("marketing_email_opt_out", false);
                    }} className="rounded w-4 h-4" />
                    <div>
                      <p className="text-sm text-foreground font-medium">{l}</p>
                      <p className="text-xs text-muted-foreground">{desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {tab === "contacts" && (
            <div className="p-4 space-y-3">
              {!client?.id && (
                <p className="text-sm text-muted-foreground bg-muted rounded-lg p-3">Save the client first before adding contacts.</p>
              )}
              {contacts.map(c => (
                <div key={c.id} className="flex items-center gap-3 p-3 bg-muted border border-border rounded-lg">
                  <div className="w-8 h-8 rounded-full bg-blue-600/20 flex items-center justify-center flex-shrink-0">
                    <User className="h-4 w-4 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{c.first_name} {c.last_name}</p>
                    <p className="text-xs text-muted-foreground">{[c.job_title, c.email, c.phone].filter(Boolean).join(" • ")}</p>
                  </div>
                  <button onClick={() => deleteContact(c.id)} className="text-muted-foreground hover:text-red-500 flex-shrink-0">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              {addingContact ? (
                <div className="bg-muted border border-border rounded-lg p-4 space-y-3">
                  <p className="text-sm font-medium text-foreground">New Contact</p>
                  <div className="grid grid-cols-2 gap-3">
                    {[["first_name", "First Name *"], ["last_name", "Last Name"], ["job_title", "Job Title"], ["email", "Email"], ["phone", "Phone"], ["mobile", "Mobile"]].map(([k, l]) => (
                      <div key={k}>
                        <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                        <Input
                          value={newContact[k] || ""}
                          onChange={e => setNewContact(n => ({ ...n, [k]: e.target.value }))}
                          onBlur={e => {
                            if (k === "first_name" || k === "last_name") {
                              const c = capitalise(e.target.value.trim());
                              if (c !== newContact[k]) setNewContact(n => ({ ...n, [k]: c }));
                            }
                          }}
                          className="text-sm h-8"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" size="sm" onClick={() => setAddingContact(false)}>Cancel</Button>
                    <Button size="sm" onClick={saveContact} disabled={!newContact.first_name} className="bg-blue-600 hover:bg-blue-700">Save Contact</Button>
                  </div>
                </div>
              ) : (
                client?.id && (
                  <Button variant="outline" size="sm" onClick={() => setAddingContact(true)} className="w-full">
                    <Plus className="h-4 w-4 mr-1" /> Add Contact
                  </Button>
                )
              )}
            </div>
          )}

          {tab === "portal" && (
            <div className="p-4 space-y-5">
              <p className="text-xs text-muted-foreground">Manage the client's self-service portal access PIN.</p>
              {!client?.id && (
                <p className="text-sm text-muted-foreground bg-muted rounded-lg p-3">Save the client first before managing portal access.</p>
              )}
              {client?.id && (
                <>
                  <div className="bg-muted border border-border rounded-lg p-4 space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Current PIN</p>
                    {form.custom_fields?.portal_pin ? (
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-lg text-foreground tracking-widest">
                          {showPin ? form.custom_fields.portal_pin : "••••"}
                        </span>
                        <button onClick={() => setShowPin(v => !v)} className="text-muted-foreground hover:text-foreground">
                          {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                        <Button variant="outline" size="sm" className="ml-auto text-red-600 border-red-200 hover:bg-red-50 text-xs h-7" onClick={clearPortalPin}>
                          Clear PIN
                        </Button>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground italic">No PIN set — portal access disabled.</p>
                    )}
                    {form.custom_fields?.portal_pin_temp && (
                      <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1">
                        Temporary reset PIN active — expires {form.custom_fields.portal_pin_temp_expiry ? new Date(form.custom_fields.portal_pin_temp_expiry).toLocaleString("en-GB") : "soon"}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide block">Set New PIN</label>
                    <div className="flex items-center gap-2">
                      <Input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={newPin}
                        onChange={e => { setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4)); setPinSaved(false); }}
                        placeholder="4-digit PIN"
                        className="text-sm w-32 font-mono tracking-widest"
                      />
                      <Button size="sm" onClick={savePortalPin} disabled={newPin.length !== 4} className="bg-blue-600 hover:bg-blue-700 text-xs">
                        {pinSaved ? "Saved ✓" : "Set PIN"}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">Must be exactly 4 digits.</p>
                  </div>
                </>
              )}
            </div>
          )}
        </div>


      </div>
  );

  if (embedded) return content;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      {content}
    </div>
  );
}