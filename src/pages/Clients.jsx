import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Search, Phone, Building2, ChevronUp, ChevronDown, Download, Upload, Eye, Pencil, Archive } from "lucide-react";
import ImportCSVModal from "@/components/shared/ImportCSVModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "react-router-dom";
import ClientFormModal from "@/components/clients/ClientFormModal";

export default function Clients() {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState("company_name");
  const [sortDir, setSortDir] = useState("asc");
  const [showModal, setShowModal] = useState(false);
  const [editClient, setEditClient] = useState(null);
  const [filterType, setFilterType] = useState("All");
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);

  const load = () => {
    base44.entities.Client.list().then(data => { setClients(data); setLoading(false); });
  };
  useEffect(load, []);

  const handleSort = (field) => {
    if (sortField === field) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("asc"); }
  };

  const filtered = clients
    .filter(c => !c.archived)
    .filter(c => {
      const q = search.toLowerCase();
      const contact = `${c.first_name || ""} ${c.last_name || ""}`.toLowerCase();
      return (c.company_name?.toLowerCase().includes(q) || contact.includes(q) || c.email?.toLowerCase().includes(q) || c.phone?.includes(q));
    })
    .filter(c => filterType === "All" || c.client_type === filterType)
    .sort((a, b) => {
      const av = a[sortField] || ""; const bv = b[sortField] || "";
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const statusColors = { Active: "green", Inactive: "slate", Prospect: "blue", "On Hold": "yellow" };

  const exportCSV = () => {
    const headers = ["id", "Business Name", "First Name", "Last Name", "Email", "Mobile", "Home No.", "Business No.",
      "Address 1", "Address 2", "Town", "County", "Postcode", "Location",
      "Type", "Status", "Archived", "Tax Rate",
      "SMS", "Email Marketing", "Newsletter", "GDPR",
      "Notes", "Custom Notes", "Date Created", "Date Last Modified"];
    const fields = ["id", "company_name", "first_name", "last_name", "email", "mobile", "home_phone", "phone",
      "address_line1", "address_line2", "city", "county", "postcode", "location",
      "client_type", "status", "archived", "tax_rate",
      "sms_opt_in", "email_opt_in", "newsletter_opt_in", "gdpr_consent",
      "notes", "custom_notes", "created_date", "updated_date"];
    const escape = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map(c => fields.map(f => escape(c[f])).join(","));
    const blob = new Blob([headers.map(escape).join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "clients.csv"; a.click();
  };

  const CLIENT_FIELD_MAP = {
    "Business Name": "company_name", "First Name": "first_name", "Last Name": "last_name",
    "Email": "email", "Mobile": "mobile", "Home No.": "home_phone", "Business No.": "phone",
    "Address 1": "address_line1", "Address 2": "address_line2",
    "Town": "city", "County": "county", "Postcode": "postcode", "Location": "location",
    "Type": "client_type", "Status": "status",
    "Archived": "archived", "Tax Rate": "tax_rate",
    "SMS": "sms_opt_in", "Email Marketing": "email_opt_in",
    "Newsletter": "newsletter_opt_in", "GDPR": "gdpr_consent",
    "Notes": "notes", "Custom Notes": "custom_notes"
  };

  const handleArchive = async (client) => {
    if (!confirm(`Archive "${client.company_name}"? They will be hidden from the list.`)) return;
    await base44.entities.Client.update(client.id, { archived: true });
    load();
  };

  const handleImport = async (rows) => {
    await base44.entities.Client.bulkCreate(rows.map(r => ({ ...r, status: r.status || "Active", client_type: r.client_type || "Break/Fix" })));
    load();
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Building2 className="h-6 w-6 text-blue-500" /> Clients</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button variant="outline" size="sm" onClick={() => setShowImport(true)}><Upload className="h-4 w-4 mr-1" /> Import</Button>
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditClient(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> Add Client
          </Button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients..." className="pl-9" />
        </div>
        {["All", "Managed Services", "Break/Fix", "Retail", "Internal", "Prospect"].map(t => (
          <button key={t} onClick={() => setFilterType(t)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterType === t ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"}`}>{t}</button>
        ))}
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {[["company_name", "Company"], ["first_name", "Contact"], ["email", "Email"], ["phone", "Phone"], ["client_type", "Type"], ["status", "Status"], ["city", "City"]].map(([f, l]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground"
                  onClick={() => handleSort(f)}>
                  <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                </th>
              ))}
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-12 text-muted-foreground">No clients found</td></tr>
            ) : filtered.map(c => (
              <tr key={c.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                <td className="px-4 py-3 font-medium text-foreground">{c.company_name}</td>
                <td className="px-4 py-3 text-foreground">{[c.first_name, c.last_name].filter(Boolean).join(" ") || "-"}</td>
                <td className="px-4 py-3 text-muted-foreground">
                  {c.email && <a href={`mailto:${c.email}`} className="hover:text-blue-500">{c.email}</a>}
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {c.phone && <a href={`tel:${c.phone}`} className="hover:text-green-500 flex items-center gap-1"><Phone className="h-3 w-3" />{c.phone}</a>}
                </td>
                <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{c.client_type}</span></td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[c.status] || "slate"}-500/20 text-${statusColors[c.status] || "slate"}-600`}>{c.status}</span>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{c.city}</td>
                <td className="px-4 py-3">
                  <div className="flex gap-1">
                    <Link to={`/clients/${c.id}`}>
                      <Button variant="ghost" size="icon" className="h-7 w-7"><Eye className="h-3.5 w-3.5" /></Button>
                    </Link>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setEditClient(c); setShowModal(true); }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-orange-500" onClick={() => handleArchive(c)}>
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showImport && (
        <ImportCSVModal title="Clients" fieldMap={CLIENT_FIELD_MAP} requiredFields={["company_name"]}
          sampleRow={{ company_name: "Acme Ltd", first_name: "John", last_name: "Smith", email: "john@acme.com", mobile: "07700900000", home_phone: "", phone: "01234567890", address_line1: "1 High Street", city: "London", county: "Greater London", postcode: "EC1A 1BB", location: "Head Office", client_type: "Managed Services", status: "Active", tax_rate: "20", gdpr_consent: "true" }}
          onImport={handleImport} onClose={() => setShowImport(false)} />
      )}
      {showModal && (
        <ClientFormModal client={editClient} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />
      )}
    </div>
  );
}