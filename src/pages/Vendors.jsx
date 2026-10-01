import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Search, Pencil, Trash2, Globe, ChevronDown, ChevronRight, Phone, Mail, User, Printer, Download, Upload } from "lucide-react";
import AddressLabelModal from "@/components/shared/AddressLabelModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import VendorFormModal from "@/components/vendors/VendorFormModal";
import ExportModal from "@/components/shared/ExportModal";
import ImportEntityModal from "@/components/shared/ImportEntityModal";

export default function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("All");
  const [tab, setTab] = useState("vendors"); // "vendors" | "suppliers"
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [labelVendor, setLabelVendor] = useState(null);
  const [showExport, setShowExport] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const EXPORT_COLUMNS = [
    { key: "name", label: "Name" },
    { key: "vendor_type", label: "Type" },
    { key: "website", label: "Website" },
    { key: "phone", label: "Phone" },
    { key: "account_number", label: "Account No." },
    { key: "city", label: "City" },
    { key: "postcode", label: "Postcode" },
    { key: "nis2_criticality", label: "NIS2 Criticality" },
    { key: "risk_level", label: "Risk Level" },
  ];

  const VENDOR_TYPES = ["All", "Supplier", "Manufacturer", "Distributor", "Service Provider", "Other"];
  const SUPPLIER_TYPES = ["All", "Supplier", "Manufacturer", "Distributor", "Service Provider", "Other"];
  const TYPES = tab === "vendors" ? VENDOR_TYPES : SUPPLIER_TYPES;

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    const data = await base44.entities.Vendor.list("-created_date", 500);
    setVendors(data);
    setLoading(false);
  };

  const deleteVendor = async (id) => {
    if (!confirm("Delete this supplier?")) return;
    await base44.entities.Vendor.delete(id);
    setVendors(prev => prev.filter(v => v.id !== id));
  };

  const VENDOR_TAB_TYPES = ["Vendor", "Manufacturer", "Distributor", "Service Provider", "Other"];
  const SUPPLIER_TAB_TYPES = ["Supplier"];

  const filtered = vendors
    .filter(v => {
      const q = search.toLowerCase();
      const matchSearch = !q || v.name?.toLowerCase().includes(q) || v.account_number?.toLowerCase().includes(q) || v.website?.toLowerCase().includes(q);
      const matchType = filterType === "All" || v.vendor_type === filterType;
      const tabTypes = tab === "vendors" ? VENDOR_TAB_TYPES : SUPPLIER_TAB_TYPES;
      const matchTab = tabTypes.includes(v.vendor_type) || (!v.vendor_type && tab === "vendors");
      return matchSearch && matchType && matchTab;
    })
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

  const toggleExpand = (id) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  const ROLE_COLORS = {
    "Sales": "bg-blue-100 text-blue-700",
    "Technical": "bg-green-100 text-green-700",
    "Support": "bg-purple-100 text-purple-700",
    "Accounts": "bg-yellow-100 text-yellow-700",
    "Management": "bg-red-100 text-red-700",
  };

  if (loading) return (
    <div className="flex items-center justify-center h-full">
      <div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" />
    </div>
  );

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-xl font-bold text-foreground">Suppliers</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{filtered.length} record{filtered.length !== 1 ? "s" : ""}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}><Upload className="h-4 w-4 mr-1" /> Import</Button>
          <Button variant="outline" size="sm" onClick={() => setShowExport(true)}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button className="bg-primary hover:bg-primary/90 gap-2" onClick={() => { setEditing(null); setShowModal(true); }}>
            <Plus className="h-4 w-4" /> Add Supplier
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-border">
        <button onClick={() => { setTab("vendors"); setFilterType("All"); }}
         className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${tab === "vendors" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          Suppliers
        </button>
        <button onClick={() => { setTab("suppliers"); setFilterType("All"); }}
         className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${tab === "suppliers" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          Parts Suppliers
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-5">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search suppliers..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-1 flex-wrap">
          {TYPES.map(t => (
            <button key={t} onClick={() => setFilterType(t)}
             className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterType === t ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Vendor list */}
      <div className="space-y-3">
        {filtered.length === 0 && (
          <div className="text-center py-16 text-muted-foreground">
            <p className="text-lg font-medium">No suppliers found</p>
            <p className="text-sm mt-1">Add your first supplier to get started</p>
          </div>
        )}
        {filtered.map(vendor => (
          <div key={vendor.id} className="bg-card border border-border rounded-xl overflow-hidden">
            {/* Header row */}
            <div className="flex items-center gap-3 px-4 py-3">
              <button onClick={() => toggleExpand(vendor.id)} className="text-muted-foreground hover:text-foreground transition-colors">
                {expanded[vendor.id] ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-foreground">{vendor.name}</span>
                  {vendor.vendor_type && (
                    <span className="px-2 py-0.5 rounded-full text-xs bg-muted text-muted-foreground">{vendor.vendor_type}</span>
                  )}
                  {vendor.nis2_criticality && vendor.nis2_criticality !== "Non-essential" && (
                    <span className={`px-2 py-0.5 rounded-full text-xs ${vendor.nis2_criticality === "Critical" ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700"}`}>
                      {vendor.nis2_criticality}
                    </span>
                  )}
                  {vendor.risk_level && vendor.risk_level !== "Low" && (
                    <span className={`px-2 py-0.5 rounded-full text-xs ${vendor.risk_level === "Critical" ? "bg-red-100 text-red-700" : vendor.risk_level === "High" ? "bg-orange-100 text-orange-700" : "bg-yellow-100 text-yellow-700"}`}>
                      Risk: {vendor.risk_level}
                    </span>
                  )}
                  {vendor.next_review_date && new Date(vendor.next_review_date) < new Date() && (
                    <span className="px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-700">Review Overdue</span>
                  )}
                  {vendor.account_number && (
                    <span className="text-xs text-muted-foreground">Acc: {vendor.account_number}</span>
                  )}
                </div>
                <div className="flex items-center gap-4 mt-0.5 flex-wrap">
                  {vendor.phone && (
                    <a href={`tel:${vendor.phone}`} className="flex items-center gap-1 text-xs text-foreground">
                      <Phone className="h-3 w-3 text-muted-foreground" /> {vendor.phone}
                    </a>
                  )}
                  {vendor.website && (
                   <a href={vendor.website.startsWith("http") ? vendor.website : `https://${vendor.website}`} target="_blank" rel="noreferrer"
                     className="flex items-center gap-1 text-xs text-primary hover:underline">
                      <Globe className="h-3 w-3" /> {vendor.website}
                    </a>
                  )}
                  {(vendor.contacts || []).length > 0 && (
                    <span className="text-xs text-muted-foreground">{vendor.contacts.length} contact{vendor.contacts.length !== 1 ? "s" : ""}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary"
                  title="Print Address Label"
                  onClick={() => setLabelVendor(vendor)}>
                  <Printer className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary"
                  onClick={() => { setEditing(vendor); setShowModal(true); }}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-red-500"
                  onClick={() => deleteVendor(vendor.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Expanded: contacts + notes */}
            {expanded[vendor.id] && (
              <div className="border-t border-border px-4 py-3 bg-muted/30 space-y-3">
                {vendor.notes && (
                  <p className="text-sm text-muted-foreground">{vendor.notes}</p>
                )}
                {/* NIS2 Supply Chain Risk summary */}
                {(vendor.nis2_criticality || vendor.risk_level || vendor.security_certifications?.length > 0 || vendor.data_access_level) && (
                  <div className="bg-card border border-border rounded-lg p-3">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">NIS2 Supply Chain Risk</p>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                      {vendor.nis2_criticality && (
                        <div><span className="text-muted-foreground">Criticality:</span> <span className="font-medium text-foreground">{vendor.nis2_criticality}</span></div>
                      )}
                      {vendor.risk_level && (
                        <div><span className="text-muted-foreground">Risk Level:</span> <span className="font-medium text-foreground">{vendor.risk_level}</span></div>
                      )}
                      {vendor.risk_score != null && vendor.risk_score > 0 && (
                        <div><span className="text-muted-foreground">Score:</span> <span className="font-medium text-foreground">{vendor.risk_score}/100</span></div>
                      )}
                      {vendor.data_access_level && vendor.data_access_level !== "None" && (
                        <div><span className="text-muted-foreground">Data Access:</span> <span className="font-medium text-foreground">{vendor.data_access_level}</span></div>
                      )}
                      {vendor.risk_assessment_date && (
                        <div><span className="text-muted-foreground">Assessed:</span> <span className="font-medium text-foreground">{new Date(vendor.risk_assessment_date).toLocaleDateString('en-GB')}</span></div>
                      )}
                      {vendor.next_review_date && (
                        <div><span className="text-muted-foreground">Next Review:</span> <span className={`font-medium ${new Date(vendor.next_review_date) < new Date() ? "text-red-600" : "text-foreground"}`}>{new Date(vendor.next_review_date).toLocaleDateString('en-GB')}</span></div>
                      )}
                      {vendor.incident_notification_sla_hours && (
                        <div><span className="text-muted-foreground">Incident SLA:</span> <span className="font-medium text-foreground">{vendor.incident_notification_sla_hours}h</span></div>
                      )}
                    </div>
                    {vendor.security_certifications?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {vendor.security_certifications.map(cert => (
                          <span key={cert} className="px-1.5 py-0.5 rounded text-xs bg-green-100 text-green-700">{cert}</span>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-4 mt-2 text-xs">
                      {vendor.sla_documented && <span className="text-green-600">✓ SLA Documented</span>}
                      {vendor.business_continuity_plan && <span className="text-green-600">✓ BCP/DR Confirmed</span>}
                    </div>
                    {vendor.supply_chain_risk_notes && (
                      <p className="text-xs text-muted-foreground mt-2 italic">{vendor.supply_chain_risk_notes}</p>
                    )}
                  </div>
                )}
                {(vendor.contacts || []).length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Contacts</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                      {vendor.contacts.map((c, i) => (
                        <div key={i} className="bg-card border border-border rounded-lg p-3">
                          <div className="flex items-center gap-2 mb-1.5">
                            <User className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                            <span className="text-sm font-medium text-foreground">{c.name || "Unnamed"}</span>
                            {c.role && (
                              <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${ROLE_COLORS[c.role] || "bg-muted text-muted-foreground"}`}>
                                {c.role}
                              </span>
                            )}
                          </div>
                          <div className="space-y-0.5">
                            {c.email && (
                             <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 text-xs text-primary hover:underline">
                                <Mail className="h-3 w-3" /> {c.email}
                              </a>
                            )}
                            {c.phone && (
                              <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 text-xs text-foreground">
                                <Phone className="h-3 w-3 text-muted-foreground" /> {c.phone}
                              </a>
                            )}
                            {c.mobile && (
                              <a href={`tel:${c.mobile}`} className="flex items-center gap-1.5 text-xs text-foreground">
                                <Phone className="h-3 w-3 text-muted-foreground" /> {c.mobile} (mobile)
                              </a>
                            )}
                            {c.notes && <p className="text-xs text-muted-foreground mt-1 italic">{c.notes}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {showModal && (
        <VendorFormModal
          vendor={editing}
          onClose={() => setShowModal(false)}
          onSave={() => { setShowModal(false); load(); }}
        />
      )}
      {labelVendor && (
        <AddressLabelModal
          entity={labelVendor}
          entityType="vendor"
          contacts={labelVendor.contacts || []}
          onClose={() => setLabelVendor(null)}
        />
      )}
      {showExport && (
        <ExportModal
          title="Suppliers"
          columns={EXPORT_COLUMNS}
          rows={vendors}
          includeAllFields
          entity={base44.entities.Vendor}
          onClose={() => setShowExport(false)}
        />
      )}
      {showImport && (
        <ImportEntityModal entityName="Vendor" onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); load(); }} />
      )}
    </div>
  );
}