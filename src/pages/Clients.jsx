import { customerFor, customerForShort, customerSinceDate } from "@/lib/customerSince";
import { useMobileFold, FoldBar } from "@/components/layout/MobileFold";
import { Users } from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { nlAll, tenantName } from "@/lib/netlock";
import { useRowHeight } from "@/hooks/useRowHeight";
import { Plus, Search, ChevronUp, ChevronDown, Download, Upload, Eye, Pencil, Archive, RotateCcw, Link2, Trash2, ExternalLink } from "lucide-react";
import { recordWindowStore } from "@/lib/recordWindowStore";
import BulkActionBar from "@/components/shared/BulkActionBar";
import ImportCSVModal from "@/components/shared/ImportCSVModal";
import ImportProspectsModal from "@/components/clients/ImportProspectsModal";
import MergeClientsModal from "@/components/clients/MergeClientsModal";
import AssignTenantModal from "@/components/clients/AssignTenantModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientFormModal from "@/components/clients/ClientFormModal";
import { useColumnConfig } from "@/hooks/useColumnConfig";
import ColumnCustomizer from "@/components/shared/ColumnCustomizer";
import ResizableTh from "@/components/shared/ResizableTh";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { useAuth } from "@/lib/AuthContext";
import { logOutboundCall } from "@/lib/logOutboundCall";

const DEFAULT_CLIENT_COLUMNS = [
  { key: "company_name", label: "Client Name", width: 200 },
  { key: "contact", label: "Contact", width: 140 },
  { key: "email", label: "Email", width: 180 },
  { key: "phone", label: "Phone", width: 130 },
  { key: "client_category", label: "Category", width: 110 },
  { key: "client_type", label: "Type", width: 120 },
  { key: "status", label: "Status", width: 100 },
  { key: "netlock_tenant_id", label: "NetLock Tenant", width: 140 },
  { key: "city", label: "City", width: 120 },
  { key: "customer_since", label: "Customer Since", width: 150 },
  { key: "created_date", label: "Date Created", width: 130, visible: false },
  { key: "updated_date", label: "Date Modified", width: 130, visible: false },
  { key: "postcode", label: "Postcode", width: 100, visible: false },
  { key: "client_ref", label: "Client ID", width: 90, visible: false },
  { key: "payment_terms", label: "Payment Terms", width: 130, visible: false },
  { key: "account_number", label: "Account #", width: 100, visible: false },
];

const statusColors = { Active: "green", Inactive: "slate", Prospect: "blue", "On Hold": "yellow" };
const CLIENT_TYPES = ["Managed Services", "Break/Fix", "Retail", "Internal", "Prospect"];
const CLIENT_CATEGORIES = ["Business", "Residential", "Both"];
const categoryColors = { Business: "bg-blue-100 text-blue-700", Residential: "bg-purple-100 text-purple-700", Both: "bg-teal-100 text-teal-700" };

export default function Clients() {
  const fold = useMobileFold("clients");
  const navigate = useNavigate();
  const { user } = useAuth();

  const _sf = (() => { try { return JSON.parse(sessionStorage.getItem("clients_filters") || "{}"); } catch { return {}; } })();

  const [clients, setClients] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [search, setSearch] = useState(_sf.search || "");
  const [sortField, setSortField] = useState(_sf.sortField || "company_name");
  const [sortDir, setSortDir] = useState(_sf.sortDir || "asc");
  const [showModal, setShowModal] = useState(false);
  const [editClient, setEditClient] = useState(null);
  const [filterType, setFilterType] = useState(_sf.filterType || "All");
  const [filterCategory, setFilterCategory] = useState(_sf.filterCategory === "Domestic" ? "Residential" : (_sf.filterCategory || "All"));
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);
  const [showProspectImport, setShowProspectImport] = useState(false);
  const [importKey, setImportKey] = useState(0);
  const [showArchived, setShowArchived] = useState(_sf.showArchived || false);
  const [showMerge, setShowMerge] = useState(false);
  const [tagFilter, setTagFilter] = useState(_sf.tagFilter || "");

  // Persist client filters
  useEffect(() => {
    sessionStorage.setItem("clients_filters", JSON.stringify({ search, sortField, sortDir, filterType, filterCategory, showArchived, tagFilter }));
  }, [search, sortField, sortDir, filterType, filterCategory, showArchived, tagFilter]);
  const [availableClientTags, setAvailableClientTags] = useState([]);
  const [selected, setSelected] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [showTenantModal, setShowTenantModal] = useState(false);
  const [tenantClientId, setTenantClientId] = useState(null);
  const { columns: clientCols, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns } = useColumnConfig("clients_columns", DEFAULT_CLIENT_COLUMNS, user?.id);
  const { py } = useRowHeight();

  const load = async () => {
    // Load clients first
    const c = await base44.entities.Client.list();
    setClients(c);
    setLoading(false);
    // Load problem-map data sequentially with longer delays to avoid rate limits
    await new Promise(res => setTimeout(res, 1000));
    const t = await base44.entities.Ticket.list("-created_date", 500);
    setTickets(t);
    await new Promise(res => setTimeout(res, 1500));
    const inv = await base44.entities.Invoice.list("-invoice_date", 500);
    setInvoices(inv);
  };

  // Lazy-load tenants only when the tenant modal is opened
  const loadTenants = () => {
    if (tenants.length > 0) return;
    nlAll("/v1/tenants")
      .then(list => setTenants(list.filter(t => !t.pendingDeletion).map(t => ({ id: t.id, name: tenantName(t) }))))
      .catch(() => {});
  };
  
  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "tags_client" }).then(r => {
      if (r[0]) { try { setAvailableClientTags(JSON.parse(r[0].value || "[]")); } catch {} }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const unsubscribe = base44.entities.Client.subscribe((event) => {
      if (event.type === 'create') setClients(prev => [event.data, ...prev]);
      else if (event.type === 'update') setClients(prev => prev.map(c => c.id === event.id ? event.data : c));
      else if (event.type === 'delete') setClients(prev => prev.filter(c => c.id !== event.id));
    });
    return () => unsubscribe();
  }, []);

  // Build last-activity map per client (from loaded tickets + invoices)
  const lastActivityMap = {};
  tickets.forEach(t => {
    const d = t.custom_fields?.created_date_override || t.custom_fields?.syncro_created_at || t.created_date;
    if (d && (!lastActivityMap[t.client_id] || d > lastActivityMap[t.client_id])) lastActivityMap[t.client_id] = d;
  });
  invoices.forEach(i => {
    const d = i.invoice_date || i.created_date;
    if (d && (!lastActivityMap[i.client_id] || d > lastActivityMap[i.client_id])) lastActivityMap[i.client_id] = d;
  });

  const getEngagementBadge = (clientId) => {
    const last = lastActivityMap[clientId];
    if (!last) return null;
    const diffDays = (new Date() - new Date(last)) / (1000 * 60 * 60 * 24);
    const lastStr = new Date(last).toLocaleDateString('en-GB');
    if (diffDays > 730) return { label: "Dormant", color: "bg-gray-100 text-gray-600 border border-gray-300", title: `Last contact: ${lastStr}` };
    if (diffDays > 180) return { label: "Alive", color: "bg-yellow-100 text-yellow-700 border border-yellow-300", title: `Last contact: ${lastStr}` };
    return { label: "Active", color: "bg-green-100 text-green-700 border border-green-300", title: `Last contact: ${lastStr}` };
  };

  // Build problem map per client
  const problemMap = {};
  tickets.filter(t => !["Closed", "Resolved", "Completed"].includes(t.status) && ["Critical", "High"].includes(t.priority))
    .forEach(t => { if (t.client_id) problemMap[t.client_id] = true; });
  invoices.filter(i => ["Overdue"].includes(i.status) || (!["Paid", "Cancelled"].includes(i.status) && i.due_date && new Date(i.due_date) < new Date()))
    .forEach(i => { if (i.client_id) problemMap[i.client_id] = true; });

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return clients
      .filter(c => showArchived ? c.archived : !c.archived)
      .filter(c => {
        if (!q) return true;
        const contact = `${c.first_name || ""} ${c.last_name || ""}`.toLowerCase();
        return (c.company_name?.toLowerCase().includes(q) || contact.includes(q) || c.email?.toLowerCase().includes(q) || c.phone?.includes(q));
      })
      // "Prospect" covers both the client type and the sales status.
      .filter(c => filterType === "All" || c.client_type === filterType || (filterType === "Prospect" && c.status === "Prospect"))
      .filter(c => filterCategory === "All" || c.client_category === filterCategory)
      .filter(c => !tagFilter || (c.tags || []).includes(tagFilter))
      .sort((a, b) => {
        const val = (c) => sortField === "customer_since" ? String(c.customer_since || c.created_date || "").slice(0, 10) : c[sortField] || "";
        const av = val(a); const bv = val(b);
        return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      });
  }, [clients, search, filterType, filterCategory, tagFilter, showArchived, sortField, sortDir]);

  const [page, setPage] = useState(0);
  const PAGE_SIZE = 100;

  // Reset to first page when search/filter changes
  useEffect(() => { setPage(0); }, [search, filterType, showArchived, sortField, sortDir]);

  const paginatedClients = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(c => c.id));

  const bulkArchive = async () => {
    if (!confirm(`Archive ${selected.length} clients?`)) return;
    await Promise.all(selected.map(id => base44.entities.Client.update(id, { archived: true })));
    setSelected([]); load();
  };

  const bulkDelete = async () => {
    if (!confirm(`Permanently delete ${selected.length} clients? This cannot be undone.`)) return;
    await Promise.all(selected.map(id => base44.entities.Client.delete(id)));
    setSelected([]); load();
  };

  const bulkSetStatus = async (status) => {
    await Promise.all(selected.map(id => base44.entities.Client.update(id, { status })));
    setSelected([]); load();
  };

  const bulkSetClientType = async (clientType) => {
    await Promise.all(selected.map(id => base44.entities.Client.update(id, { client_type: clientType })));
    setSelected([]); load();
  };

  const getParentName = (parentId) => clients.find(c => c.id === parentId)?.company_name;

  const handleArchive = async (client, e) => {
    e.stopPropagation();
    if (!confirm(`Archive "${client.company_name}"?`)) return;
    await base44.entities.Client.update(client.id, { archived: true });
    load();
  };

  const handleUnarchive = async (client, e) => {
    e.stopPropagation();
    await base44.entities.Client.update(client.id, { archived: false });
    load();
  };

  const handleRemoveDuplicates = async () => {
    const groups = {};
    clients.forEach(c => {
      const key = c.client_ref ? `ref:${c.client_ref}` : `name:${(c.company_name || "").toLowerCase().trim()}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(c);
    });
    const toDelete = [];
    Object.values(groups).forEach(group => {
      if (group.length < 2) return;
      group.sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date));
      toDelete.push(...group.slice(1));
    });
    if (toDelete.length === 0) { alert("No duplicates found!"); return; }
    if (!confirm(`Found ${toDelete.length} duplicate record(s). Delete them and keep the most recently updated copy of each?`)) return;
    for (const c of toDelete) await base44.entities.Client.delete(c.id);
    load();
    alert(`Removed ${toDelete.length} duplicate(s).`);
  };

  const handleImport = async (rows, onProgress) => {
    const existing = await base44.entities.Client.list('-updated_date', 50000);
    const refToClient = {};
    existing.forEach(c => { if (c.client_ref) refToClient[String(c.client_ref)] = c; });
    const maxRef = existing.reduce((max, c) => {
      const n = parseInt(c.client_ref);
      return isNaN(n) ? max : Math.max(max, n);
    }, 0);
    let nextRef = maxRef + 1;

    const parseBool = v => v === "true" || v === "1" || v === "yes" || v === "TRUE" || v === "Yes";
    const sleep = ms => new Promise(res => setTimeout(res, ms));

    const toCreate = [];
    const toUpdate = [];

    for (const r of rows) {
      const email_opt_in = r.no_email_raw !== undefined ? !parseBool(r.no_email_raw) : parseBool(r.email_opt_in);
      const gdpr_consent = r.opt_out_raw !== undefined ? !parseBool(r.opt_out_raw) : parseBool(r.gdpr_consent);

      const data = {
        company_name: r.company_name || "",
        first_name: r.first_name || "",
        last_name: r.last_name || "",
        email: r.email || "",
        mobile: r.mobile || "",
        home_phone: r.home_phone || "",
        phone: r.phone || "",
        address_line1: r.address_line1 || "",
        address_line2: r.address_line2 || "",
        city: r.city || "",
        county: r.county || "",
        postcode: r.postcode || "",
        country: r.country || "UK",
        location: r.location || "",
        client_type: r.client_type || "Break/Fix",
        status: r.status || "Active",
        website: r.website || "",
        vat_number: r.vat_number || "",
        company_number: r.company_number || "",
        account_number: r.account_number || "",
        credit_limit: r.credit_limit ? parseFloat(r.credit_limit) : undefined,
        payment_terms: r.payment_terms || "",
        tax_rate: r.tax_rate ? parseFloat(r.tax_rate) : undefined,
        notes: r.notes || "",
        custom_notes: r.custom_notes || "",
        caller_id: r.caller_id || "",
        netlock_tenant_id: r.netlock_tenant_id || "",
        netlock_location: r.netlock_location || "",
        parent_client_id: r.parent_client_id || "",
        tags: r.tags ? r.tags.split("|").map(t => t.trim()).filter(Boolean) : [],
        sms_opt_in: parseBool(r.sms_opt_in),
        email_opt_in,
        newsletter_opt_in: parseBool(r.newsletter_opt_in),
        gdpr_consent,
        is_walk_in: parseBool(r.is_walk_in),
      };

      const existingClient = r.client_ref ? refToClient[String(r.client_ref)] : null;
      if (existingClient) {
        toUpdate.push({ id: existingClient.id, data });
      } else {
        const ref = r.client_ref ? String(r.client_ref) : String(nextRef++);
        refToClient[ref] = true;
        toCreate.push({ ...data, client_ref: ref });
      }
    }

    const total = toCreate.length + toUpdate.length;
    let done = 0;
    const chunkSize = 200;
    const delay = 300;

    for (let i = 0; i < toCreate.length; i += chunkSize) {
      await base44.functions.invoke('importClients', { records: toCreate.slice(i, i + chunkSize), updates: [] });
      done += Math.min(chunkSize, toCreate.length - i);
      if (onProgress) onProgress(done, total);
      if (i + chunkSize < toCreate.length) await sleep(delay);
    }

    for (let i = 0; i < toUpdate.length; i += chunkSize) {
      await base44.functions.invoke('importClients', { records: [], updates: toUpdate.slice(i, i + chunkSize) });
      done += Math.min(chunkSize, toUpdate.length - i);
      if (onProgress) onProgress(done, total);
      if (i + chunkSize < toUpdate.length) await sleep(delay);
    }

    load();
  };

  const exportCSV = () => {
    const headers = ["Client ID", "Client Name", "First Name", "Last Name", "Email", "Mobile", "Home No.", "Business No.",
      "Address 1", "Address 2", "Town", "County", "Postcode", "Country", "Location",
      "Type", "Status", "Website", "VAT Number", "Company Number", "Account Number",
      "Credit Limit", "Payment Terms", "Tax Rate", "Notes", "Custom Notes",
      "Caller ID", "Walk-in", "SMS Opt-in", "Email Opt-in", "Newsletter", "GDPR Consent",
      "NetLock Tenant ID", "NetLock Location", "Parent Client ID", "Tags"];
    const fields = ["client_ref", "company_name", "first_name", "last_name", "email", "mobile", "home_phone", "phone",
      "address_line1", "address_line2", "city", "county", "postcode", "country", "location",
      "client_type", "status", "website", "vat_number", "company_number", "account_number",
      "credit_limit", "payment_terms", "tax_rate", "notes", "custom_notes",
      "caller_id", "is_walk_in", "sms_opt_in", "email_opt_in", "newsletter_opt_in", "gdpr_consent",
      "netlock_tenant_id", "netlock_location", "parent_client_id", "tags"];
    const escape = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map(c => fields.map(f => escape(Array.isArray(c[f]) ? c[f].join("|") : c[f])).join(","));
    const blob = new Blob([headers.map(escape).join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "clients.csv"; a.click();
  };

  const CLIENT_FIELD_MAP = {
    "Client ID": "client_ref", "id": "client_ref",
    "Client Name": "company_name", "business_name": "company_name",
    "First Name": "first_name", "firstname": "first_name",
    "Last Name": "last_name", "lastname": "last_name",
    "Email": "email",
    "Mobile": "mobile", "mobile_phone": "mobile",
    "Home No.": "home_phone", "home_phone": "home_phone",
    "Business No.": "phone", "office_phone": "phone",
    "Address 1": "address_line1", "address": "address_line1",
    "Address 2": "address_line2", "address_2": "address_line2",
    "Town": "city", "city": "city",
    "County": "county", "state": "county",
    "Postcode": "postcode", "zip": "postcode",
    "Country": "country",
    "Location": "location", "location_id": "location",
    "Type": "client_type",
    "Status": "status",
    "Website": "website",
    "VAT Number": "vat_number",
    "Company Number": "company_number", "Company No.": "company_number",
    "Account Number": "account_number", "Account No.": "account_number",
    "Credit Limit": "credit_limit",
    "Payment Terms": "payment_terms",
    "Tax Rate": "tax_rate",
    "Notes": "notes",
    "Custom Notes": "custom_notes",
    "Caller ID": "caller_id",
    "NetLock Tenant ID": "netlock_tenant_id",
    "NetLock Location": "netlock_location",
    "Parent Client ID": "parent_client_id",
    "Tags": "tags",
    "SMS Opt-in": "sms_opt_in", "get_sms": "sms_opt_in",
    "Email Opt-in": "email_opt_in", "no_email": "no_email_raw",
    "Newsletter": "newsletter_opt_in",
    "GDPR Consent": "gdpr_consent", "opt_out": "opt_out_raw",
    "Walk-in": "is_walk_in",
    "Contact First Name": "contact_first_name", "Contact Last Name": "contact_last_name",
    "Contact Job Title": "contact_job_title", "Contact Email": "contact_email",
    "Contact Phone": "contact_phone", "Contact Mobile": "contact_mobile",
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4">
      {fold.compact && (
        <FoldBar fold={fold} icon={Users} count={filtered.length} search={search} onSearch={setSearch} placeholder="Search clients…"
          onNew={() => { setEditClient(null); setShowModal(true); }} newTitle="Add Client"
          active={[filterType !== "All", filterCategory !== "All", showArchived, !!tagFilter].filter(Boolean).length} />
      )}
      {!fold.folded && (
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <span className="h-6 w-6 text-primary">👥</span> Clients
          <span className="ml-2 text-sm font-normal text-muted-foreground">({filtered.length})</span>
        </h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowMerge(true)} className="text-purple-600 border-purple-300 hover:bg-purple-50"><span className="mr-1">⇄</span> Merge</Button>
          <Button variant="outline" size="sm" onClick={handleRemoveDuplicates} className="text-orange-500 border-orange-300 hover:bg-orange-50"><Trash2 className="h-4 w-4 mr-1" /> Deduplicate</Button>
          <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button variant="outline" size="sm" onClick={() => { setImportKey(k => k + 1); setShowImport(true); }}><Upload className="h-4 w-4 mr-1" /> Import</Button>
          <Button variant="outline" size="sm" onClick={() => setShowProspectImport(true)} className="text-violet-700 border-violet-300 hover:bg-violet-50"><Upload className="h-4 w-4 mr-1" /> Import prospects</Button>
          <ColumnCustomizer columns={clientCols} onToggle={toggleColumn} onReset={resetColumns} onReorder={reorderColumns} />
          <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => { setEditClient(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> Add Client
          </Button>
        </div>
      </div>
      )}

      <BulkActionBar count={selected.length} onClear={() => setSelected([])} actions={[
        { label: "Open in Taskbar", icon: ExternalLink, onClick: () => {
          const sel = clients.filter(c => selected.includes(c.id));
          sel.forEach(c => { recordWindowStore.open("Client", c); recordWindowStore.minimizeLatest(); });
          setSelected([]);
        }},
        { label: "Set Active", onClick: () => bulkSetStatus("Active") },
        { label: "Set Inactive", onClick: () => bulkSetStatus("Inactive") },
        { label: "Set Type", submenu: CLIENT_TYPES.map(t => ({ label: t, onClick: () => bulkSetClientType(t) })) },
        { label: "Archive", icon: Archive, onClick: bulkArchive },
        { label: "Delete", icon: Trash2, onClick: bulkDelete, className: "text-red-500 border-red-300 hover:bg-red-50" },
      ]} />

      {!fold.folded && (
      <div className="flex gap-3 flex-wrap items-center">
        {!fold.compact && <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients..." className="pl-9" />
        </div>}
        {["All", "Managed Services", "Break/Fix", "Retail", "Internal", "Prospect"].map(t => (
          <button key={t} onClick={() => setFilterType(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterType === t ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>{t}</button>
        ))}
        <span className="text-muted-foreground text-xs">|</span>
        {["All", ...CLIENT_CATEGORIES].map(t => (
          <button key={t} onClick={() => setFilterCategory(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterCategory === t ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>{t}</button>
        ))}
        <button onClick={() => setShowArchived(v => !v)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${showArchived ? "bg-orange-500 text-white" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
          {showArchived ? "Archived" : "Active"}
        </button>
        {availableClientTags.length > 0 && (
          <select value={tagFilter} onChange={e => setTagFilter(e.target.value)}
            className={`rounded-lg bg-muted border border-border text-foreground text-xs px-3 py-1.5 h-9 ${tagFilter ? "border-primary text-primary" : ""}`}>
            <option value="">All Tags</option>
            {availableClientTags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
      </div>
      )}
      </div>
      <div className={`flex-1 overflow-auto px-6 pb-6 ${fold.compact ? "pt-1" : "pt-4"}`}>
      <div className="bg-card border border-border rounded-xl">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border bg-muted">
              <th className="px-4 py-3 w-10"><input type="checkbox" checked={filtered.length > 0 && selected.length === filtered.length} onChange={toggleAll} className="rounded" /></th>
              {visibleColumns.map(col => (
                <ResizableTh key={col.key} width={col.width} onWidthChange={w => setWidth(col.key, w)} onClick={() => handleSort(col.key)} className="cursor-pointer hover:text-foreground">
                  <span className="flex items-center gap-1">{col.label} <SortIcon field={col.key} /></span>
                </ResizableTh>
              ))}
              <th className="px-4 py-3 w-24 text-left text-xs font-medium text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={visibleColumns.length + 2} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={visibleColumns.length + 2} className="text-center py-12 text-muted-foreground">No clients found</td></tr>
            ) : paginatedClients.map(c => {
              const hasProblem = problemMap[c.id];
              const parentName = c.parent_client_id ? getParentName(c.parent_client_id) : null;
              const handleOpenClient = () => {
                if (clients.find(x => x.id === c.id)) navigate(`/clients/${c.id}`);
                else alert("Client record has been deleted or is no longer accessible.");
              };
              return (
                <tr key={c.id}
                  onClick={e => { if (!e.defaultPrevented) navigate(`/clients/${c.id}`); }}
                  className={`border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selected.includes(c.id) ? "bg-primary/5" : ""} ${hasProblem ? "border-l-2 border-l-red-500 bg-red-50/30 dark:bg-red-950/10" : ""}`}>
                  <td className={`px-4 ${py}`} onClick={e => { e.stopPropagation(); toggleSelect(c.id); }}>
                    <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggleSelect(c.id)} className="rounded" />
                  </td>
                  {visibleColumns.map(col => {
                    const style = col.width ? { width: col.width, minWidth: col.width, maxWidth: col.width } : {};
                    if (col.key === "company_name") return (
                      <td key={col.key} style={style} className={`px-4 ${py} truncate`}>
                        <div className="font-medium text-foreground truncate">{c.company_name}</div>
                        {parentName && <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5 truncate"><Link2 className="h-2.5 w-2.5 flex-shrink-0" />{parentName}</div>}
                      </td>
                    );
                    if (col.key === "contact") return <td key={col.key} style={style} className={`px-4 ${py} text-foreground truncate`}>{[c.first_name, c.last_name].filter(Boolean).join(" ") || "-"}</td>;
                    if (col.key === "email") return (
                      <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>
                        {c.email && <a href={`mailto:${c.email}`} onClick={e => e.stopPropagation()} className="hover:text-primary truncate">{c.email}</a>}
                      </td>
                    );
                    if (col.key === "phone") return (
                      <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>
                        {c.phone && <a href={`tel:${c.phone}`} onClick={e => { e.stopPropagation(); logOutboundCall(c.id, c.phone); }} className="hover:text-green-500">{c.phone}</a>}
                      </td>
                    );
                    if (col.key === "client_category") return (
                      <td key={col.key} style={style} className={`px-4 ${py} truncate`}>
                        {c.client_category ? (
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${categoryColors[c.client_category] || "bg-muted text-muted-foreground"}`}>{c.client_category}</span>
                        ) : <span className="text-xs text-muted-foreground">—</span>}
                      </td>
                    );
                    if (col.key === "client_type") return <td key={col.key} style={style} className={`px-4 ${py} truncate`}><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{c.client_type}</span></td>;
                    if (col.key === "status") return (
                       <td key={col.key} style={style} className={`px-4 ${py}`}>
                         <div className="flex flex-col gap-0.5">
                           <StatusBadge status={c.status} />
                           {(() => { const eng = getEngagementBadge(c.id); return eng ? (
                             <span className={`text-xs px-1.5 py-0 rounded-full w-fit ${eng.color}`} title={eng.title}>{eng.label}</span>
                           ) : null; })()}
                         </div>
                       </td>
                     );
                    if (col.key === "netlock_tenant_id") {
                      const isManagedServices = c.client_type === "Managed Services";
                      return (
                        <td key={col.key} style={style} className={`px-4 ${py} truncate`}>
                          {isManagedServices ? (
                            <button onClick={e => { e.stopPropagation(); loadTenants(); setTenantClientId(c.id); setShowTenantModal(true); }}
                              className="px-2 py-0.5 rounded text-xs bg-primary/10 text-primary hover:bg-primary/20 truncate">
                              {c.netlock_tenant_id || "Assign Tenant"}
                            </button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                      );
                    }
                    if (col.key === "city") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>{c.city || "-"}</td>;
                    if (col.key === "customer_since") { const d = customerSinceDate(c); return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`} title={d ? `Customer ${customerFor(c)}` : ""}>{d ? `${d.toLocaleDateString("en-GB", { month: "short", year: "numeric" })} · ${customerForShort(c)}` : "-"}</td>; }
                    if (col.key === "created_date") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{c.created_date ? new Date(c.created_date).toLocaleDateString("en-GB") : "-"}</td>;
                    if (col.key === "updated_date") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{c.updated_date ? new Date(c.updated_date).toLocaleDateString("en-GB") : "-"}</td>;
                    if (col.key === "postcode") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground truncate`}>{c.postcode || "-"}</td>;
                    if (col.key === "client_ref") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground font-mono text-xs truncate`}>{c.client_ref || "-"}</td>;
                    if (col.key === "payment_terms") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground text-xs truncate`}>{c.payment_terms || "-"}</td>;
                    if (col.key === "account_number") return <td key={col.key} style={style} className={`px-4 ${py} text-muted-foreground font-mono text-xs truncate`}>{c.account_number || "-"}</td>;
                    return <td key={col.key} style={style} className={`px-4 ${py} text-xs text-muted-foreground truncate`}>{String(c[col.key] ?? "-")}</td>;
                  })}
                  <td className={`px-4 ${py} w-24`}>
                    <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="h-7 w-7" title="Open" onClick={() => {
                         if (clients.find(x => x.id === c.id)) navigate(`/clients/${c.id}`);
                         else alert("Client record has been deleted or is no longer accessible.");
                       }}>
                         <Eye className="h-3.5 w-3.5" />
                       </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit" onClick={() => { setEditClient(c); setShowModal(true); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {showArchived ? (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-green-500" onClick={(e) => handleUnarchive(c, e)}>
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-orange-500" onClick={(e) => handleArchive(c, e)}>
                          <Archive className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-card">
          <span className="text-xs text-muted-foreground">
            Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, filtered.length)} of {filtered.length}
          </span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(0)}>«</Button>
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>‹</Button>
            {Array.from({ length: Math.min(totalPages, 10) }, (_, i) => {
              const p = totalPages <= 10 ? i : Math.max(0, Math.min(page - 4, totalPages - 10)) + i;
              return (
                <Button key={p} variant={p === page ? "default" : "outline"} size="sm" onClick={() => setPage(p)}
                   className={p === page ? "bg-primary text-primary-foreground" : ""}>{p + 1}</Button>
              );
            })}
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}>›</Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage(totalPages - 1)}>»</Button>
          </div>
        </div>
      )}
      </div>
      {showMerge && (
        <MergeClientsModal clients={clients} onClose={() => setShowMerge(false)} onSave={() => { setShowMerge(false); load(); }} />
      )}

      {showProspectImport && (
        <ImportProspectsModal onClose={() => setShowProspectImport(false)} onDone={() => load()} />
      )}
      {showImport && (
        <ImportCSVModal key={importKey} title="Clients" fieldMap={CLIENT_FIELD_MAP} requiredFields={["company_name"]}
          sampleRow={{ client_ref: "1001", company_name: "Acme Ltd", email: "info@acme.com", phone: "01234567890", client_type: "Break/Fix", status: "Active" }}
          onImport={handleImport} onClose={() => setShowImport(false)} />
      )}

      {showModal && (
        <ClientFormModal
          client={editClient}
          allClients={clients}
          onClose={() => setShowModal(false)}
          onSave={(created, opts) => {
            if (opts?.andClose === false) {
              load();
              return;
            }
            setShowModal(false);
            load();
            if (opts?.openNewTicket && created?.id) {
              navigate(`/tickets/new?client_id=${created.id}`);
            }
          }}
        />
      )}

      {showTenantModal && tenantClientId && (
        <AssignTenantModal
          client={clients.find(c => c.id === tenantClientId)}
          tenants={tenants}
          onClose={() => setShowTenantModal(false)}
          onSave={() => { setShowTenantModal(false); load(); }}
        />
      )}
    </div>
  );
}