import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Loader2, ChevronDown, Paperclip, X, FileText, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ThirdPartyRepairSection({ ticket, onTicketStatusChange }) {
  const [repairs, setRepairs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({});
  const [vendors, setVendors] = useState([]);
  const [vendorsLoading, setVendorsLoading] = useState(true);
  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  const [vendorSearch, setVendorSearch] = useState("");
  const [showNewVendorForm, setShowNewVendorForm] = useState(false);
  const [newVendor, setNewVendor] = useState({ name: "", phone: "" });
  const [uploadingFile, setUploadingFile] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!ticket?.id) return;
    loadRepairs();
  }, [ticket?.id]);

  useEffect(() => {
    base44.entities.Vendor.list("name", 500)
      .then(setVendors)
      .catch(() => setVendors([]))
      .finally(() => setVendorsLoading(false));
  }, []);

  const loadRepairs = async () => {
    setLoading(true);
    const data = await base44.entities.ThirdPartyRepair.filter({ ticket_id: ticket.id }).catch(() => []);
    setRepairs(data);
    setLoading(false);
  };

  const startNew = () => {
    setForm({
      ticket_id: ticket.id,
      sent_date: new Date().toISOString().split("T")[0],
      status: "sent",
      vendor_name: "",
      vendor_contact: "",
    });
    setEditingId("new");
    setShowVendorDropdown(false);
    setVendorSearch("");
  };

  const startEdit = (repair) => {
    setForm({ ...repair });
    setEditingId(repair.id);
  };

  const save = async () => {
    if (!form.vendor_name?.trim()) return;
    if (editingId === "new") {
      const created = await base44.entities.ThirdPartyRepair.create(form);
      setRepairs(prev => [...prev, created]);
      // Auto-set ticket status to "At Third-Party" when item is sent
      if ((form.status === "sent" || !form.status) && ticket?.id && onTicketStatusChange) {
        await base44.entities.Ticket.update(ticket.id, { status: "At Third-Party" });
        onTicketStatusChange("At Third-Party");
      }
    } else {
      await base44.entities.ThirdPartyRepair.update(editingId, form);
      setRepairs(prev => prev.map(r => r.id === editingId ? { ...r, ...form } : r));
    }
    setEditingId(null);
    setForm({});
  };

  const remove = async (id) => {
    if (!confirm("Delete this third-party repair record?")) return;
    await base44.entities.ThirdPartyRepair.delete(id);
    setRepairs(prev => prev.filter(r => r.id !== id));
  };

  const selectVendor = (vendor) => {
    setForm(f => ({
      ...f,
      vendor_name: vendor.name,
      vendor_contact: vendor.phone || "",
    }));
    setShowVendorDropdown(false);
    setVendorSearch("");
  };

  const createNewVendor = async () => {
    if (!newVendor.name.trim()) return;
    const created = await base44.entities.Vendor.create(newVendor);
    setVendors(prev => [...prev, created]);
    selectVendor(created);
    setShowNewVendorForm(false);
    setNewVendor({ name: "", phone: "" });
  };

  const filteredVendors = vendors.filter(v =>
    v.name.toLowerCase().includes(vendorSearch.toLowerCase())
  );

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const attachment = { name: file.name, url: file_url, size: file.size, type: file.type };
    setForm(f => ({ ...f, attachments: [...(f.attachments || []), attachment] }));
    setUploadingFile(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeAttachment = (idx) => {
    setForm(f => ({ ...f, attachments: (f.attachments || []).filter((_, i) => i !== idx) }));
  };

  const formatSize = (bytes) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
  };

  const totalThirdPartyCost = repairs.reduce((sum, r) => sum + (parseFloat(r.cost) || 0), 0);

  if (loading) return <div className="text-xs text-muted-foreground">Loading repairs...</div>;

  return (
    <div className="space-y-3">
      {editingId && (
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/30 rounded-lg p-4 space-y-3">
          <h4 className="text-sm font-semibold text-foreground">
            {editingId === "new" ? "Add Third-Party Repair" : "Edit Repair"}
          </h4>
          <div className="grid grid-cols-2 gap-3">
            {/* Vendor Picker */}
            <div className="col-span-2 relative">
              <label className="text-xs text-muted-foreground mb-1 block">Vendor *</label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowVendorDropdown(!showVendorDropdown)}
                  className="w-full bg-background border border-input rounded px-2 py-1.5 text-xs text-left text-foreground focus:outline-none focus:ring-1 focus:ring-ring flex items-center justify-between"
                >
                  {form.vendor_name || "Select or add vendor..."}
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                </button>
                {showVendorDropdown && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-background border border-input rounded shadow-lg z-10">
                    <input
                      type="text"
                      placeholder="Search vendors..."
                      value={vendorSearch}
                      onChange={e => setVendorSearch(e.target.value)}
                      className="w-full bg-background border-b border-input px-2 py-1.5 text-xs text-foreground focus:outline-none"
                      autoFocus
                    />
                    <div className="max-h-32 overflow-y-auto">
                      {filteredVendors.length > 0 ? (
                        filteredVendors.map(v => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => selectVendor(v)}
                            className="w-full text-left px-2 py-1.5 text-xs text-foreground hover:bg-muted transition-colors border-b border-border last:border-0"
                          >
                            <div className="font-medium">{v.name}</div>
                            {v.phone && <div className="text-muted-foreground text-[10px]">{v.phone}</div>}
                          </button>
                        ))
                      ) : (
                        <div className="px-2 py-2 text-xs text-muted-foreground">No vendors found</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => { setShowVendorDropdown(false); setShowNewVendorForm(true); }}
                      className="w-full text-left px-2 py-1.5 text-xs text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 border-t border-border flex items-center gap-1"
                    >
                      <Plus className="h-3 w-3" /> Add New Vendor
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* New Vendor Form */}
            {showNewVendorForm && (
              <div className="col-span-2 bg-muted rounded p-3 space-y-2 border border-border">
                <h5 className="text-xs font-semibold text-foreground">Create New Vendor</h5>
                <input
                  type="text"
                  placeholder="Vendor Name *"
                  value={newVendor.name}
                  onChange={e => setNewVendor(v => ({ ...v, name: e.target.value }))}
                  className="w-full bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <input
                  type="text"
                  placeholder="Phone"
                  value={newVendor.phone}
                  onChange={e => setNewVendor(v => ({ ...v, phone: e.target.value }))}
                  className="w-full bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setShowNewVendorForm(false)} className="h-6 text-xs flex-1">
                    Cancel
                  </Button>
                  <Button size="sm" onClick={createNewVendor} disabled={!newVendor.name.trim()} className="h-6 text-xs flex-1 bg-blue-600 hover:bg-blue-700">
                    Create
                  </Button>
                </div>
              </div>
            )}
            <input
              type="text"
              placeholder="Contact Info (e.g. phone/email)"
              value={form.vendor_contact || ""}
              onChange={e => setForm(f => ({ ...f, vendor_contact: e.target.value }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <input
              type="date"
              value={form.sent_date || ""}
              onChange={e => setForm(f => ({ ...f, sent_date: e.target.value }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <textarea
              placeholder="Equipment Description"
              value={form.equipment_description || ""}
              onChange={e => setForm(f => ({ ...f, equipment_description: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none h-16"
            />
            <textarea
              placeholder="Repair Issue"
              value={form.repair_issue || ""}
              onChange={e => setForm(f => ({ ...f, repair_issue: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none h-16"
            />
            <input
              type="date"
              placeholder="Expected Return"
              value={form.expected_return_date || ""}
              onChange={e => setForm(f => ({ ...f, expected_return_date: e.target.value }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <input
              type="number"
              placeholder="Cost (£)"
              step="0.01"
              value={form.cost || ""}
              onChange={e => setForm(f => ({ ...f, cost: parseFloat(e.target.value) || 0 }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <select
              value={form.status || "sent"}
              onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="sent">Sent</option>
              <option value="in_repair">In Repair</option>
              <option value="returned">Returned</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <input
              type="text"
              placeholder="Tracking Number"
              value={form.tracking_number || ""}
              onChange={e => setForm(f => ({ ...f, tracking_number: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <textarea
              placeholder="Notes"
              value={form.notes || ""}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none h-12"
            />

            {/* Attachments */}
            <div className="col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-muted-foreground">Attachments</label>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingFile}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 disabled:opacity-50"
                >
                  {uploadingFile ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />}
                  {uploadingFile ? "Uploading..." : "Attach File"}
                </button>
                <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileUpload} />
              </div>
              {(form.attachments || []).length > 0 && (
                <div className="space-y-1">
                  {(form.attachments || []).map((att, idx) => (
                    <div key={idx} className="flex items-center gap-2 bg-muted rounded px-2 py-1 text-xs">
                      <FileText className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                      <span className="flex-1 truncate text-foreground">{att.name}</span>
                      {att.size && <span className="text-muted-foreground flex-shrink-0">{formatSize(att.size)}</span>}
                      <a href={att.url} target="_blank" rel="noreferrer" className="text-blue-500 hover:text-blue-600 flex-shrink-0"><ExternalLink className="h-3 w-3" /></a>
                      <button type="button" onClick={() => removeAttachment(idx)} className="text-muted-foreground hover:text-red-500 flex-shrink-0"><X className="h-3 w-3" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => { setEditingId(null); setForm({}); }} className="h-7 text-xs">
              Cancel
            </Button>
            <Button size="sm" onClick={save} disabled={!form.vendor_name?.trim()} className="h-7 text-xs bg-blue-600 hover:bg-blue-700">
              Save Repair
            </Button>
          </div>
        </div>
      )}

      {repairs.length === 0 && !editingId ? (
        <div className="text-center py-6 text-sm text-muted-foreground">
          No third-party repairs tracked yet.
          <Button size="sm" variant="ghost" onClick={startNew} className="gap-1 h-6 text-xs ml-2">
            <Plus className="h-3 w-3" /> Add One
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {repairs.map(repair => (
            <div key={repair.id} className="border border-border rounded-lg p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">{repair.vendor_name}</p>
                    <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                      repair.status === "returned" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                      repair.status === "cancelled" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                      repair.status === "in_repair" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                      "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                    }`}>{repair.status}</span>
                  </div>
                  {repair.equipment_description && <p className="text-xs text-muted-foreground mb-1">{repair.equipment_description}</p>}
                  {repair.vendor_contact && <p className="text-xs text-muted-foreground mb-1">Contact: {repair.vendor_contact}</p>}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    {repair.sent_date && <span>Sent: {new Date(repair.sent_date).toLocaleDateString("en-GB")}</span>}
                    {repair.expected_return_date && <span>Expected: {new Date(repair.expected_return_date).toLocaleDateString("en-GB")}</span>}
                    {repair.tracking_number && <span>Tracking: {repair.tracking_number}</span>}
                  </div>
                  {(repair.attachments || []).length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {repair.attachments.map((att, idx) => (
                        <a key={idx} href={att.url} target="_blank" rel="noreferrer"
                          className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 bg-muted border border-border rounded hover:bg-accent transition-colors text-foreground">
                          <FileText className="h-2.5 w-2.5 text-muted-foreground" />
                          <span className="max-w-[100px] truncate">{att.name}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <span className="text-sm font-bold text-foreground">£{(repair.cost || 0).toFixed(2)}</span>
                  <button onClick={() => startEdit(repair)} className="text-muted-foreground hover:text-blue-500 transition-colors p-1">
                    ✏️
                  </button>
                  <button onClick={() => remove(repair.id)} className="text-muted-foreground hover:text-red-500 transition-colors p-1">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {repairs.length > 0 && !editingId && (
        <Button size="sm" variant="outline" onClick={startNew} className="gap-1 text-xs h-7 w-full">
          <Plus className="h-3.5 w-3.5" /> Add Another Repair
        </Button>
      )}

      {repairs.length > 0 && (
        <div className="flex justify-end gap-4 text-sm border-t border-border pt-2">
          <span className="text-muted-foreground">Total Third-Party Cost: <span className="font-bold text-foreground">£{totalThirdPartyCost.toFixed(2)}</span></span>
        </div>
      )}
    </div>
  );
}