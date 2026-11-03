import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { FileText, Plus, Search, ChevronUp, ChevronDown, Mail, LayoutTemplate, Trash2, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ContractFormModal from "@/components/contracts/ContractFormModal";
import ExportModal from "@/components/shared/ExportModal";
import ImportEntityModal from "@/components/shared/ImportEntityModal";
import ContractTemplateManager from "@/components/contracts/ContractTemplateManager";
import { formatDate } from "@/lib/utils";
import { companyFor } from "@/lib/company";

export default function Contracts() {
  const [contracts, setContracts] = useState([]);
  const [clients, setClients] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortField, setSortField] = useState("start_date");
  const [sortDir, setSortDir] = useState("desc"); // newest/latest first by default
  const [showModal, setShowModal] = useState(false);
  const [editContract, setEditContract] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("contracts");
  const [showExport, setShowExport] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const EXPORT_COLUMNS = [
    { key: "contract_number", label: "Contract #" },
    { key: "title", label: "Title" },
    { key: "client_id", label: "Client" },
    { key: "status", label: "Status" },
    { key: "start_date", label: "Start Date" },
    { key: "end_date", label: "End Date" },
    { key: "value", label: "Value" },
    { key: "billing_period", label: "Billing Period" },
  ];

  const load = () => {
    Promise.all([
      base44.entities.Contract.list("-start_date"),
      base44.entities.Client.list(),
      base44.entities.ContractTemplate.list()
    ]).then(([co, cl, t]) => { setContracts(co); setClients(cl); setTemplates(t); setLoading(false); });
  };
  useEffect(load, []);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const handleSort = (f) => {
    if (sortField === f) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(f); setSortDir("asc"); }
  };

  const filtered = contracts
    .filter(c => c.title?.toLowerCase().includes(search.toLowerCase()) || c.contract_number?.includes(search) || getClientName(c.client_id).toLowerCase().includes(search.toLowerCase()))
    .filter(c => statusFilter === "All" || c.status === statusFilter)
    .sort((a, b) => {
      const av = a[sortField] || ""; const bv = b[sortField] || "";
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const statusColors = { Draft: "slate", Active: "green", Expired: "red", Cancelled: "slate", "Pending Renewal": "yellow" };

  const deleteContract = async (c) => {
    if (!window.confirm(`Delete contract "${c.title}"? This cannot be undone.`)) return;
    await base44.entities.Contract.delete(c.id);
    setContracts(prev => prev.filter(x => x.id !== c.id));
  };

  const emailContract = async (c) => {
    const client = clients.find(cl => cl.id === c.client_id);
    if (!client?.email) { alert("Client has no email address on record."); return; }
    if (!window.confirm(`Send contract details to ${client.email}?`)) return;
    try {
      const co = await companyFor(c);
      const res = await base44.functions.invoke('sendInvoiceEmail', {
        to: client.email,
        from_name: co.company_trading_name,
        subject: `Contract #${c.contract_number} - ${c.title}`,
        body: `Dear ${client.company_name},\n\nPlease find your service contract details below:\n\nContract: ${c.title}\nContract #: ${c.contract_number}\nStart Date: ${c.start_date || 'N/A'}\nEnd Date: ${c.end_date || 'N/A'}\nValue: £${(c.value || 0).toFixed(2)} (${c.billing_cycle || 'N/A'})\nStatus: ${c.status}\n\nIf you have any questions, please don't hesitate to get in touch.\n\nThank you.\n\n${co.company_trading_name}`,
      });
      if (res.data?.success) {
        alert("Contract email sent successfully!");
      } else {
        alert("Failed to send email: " + (res.data?.error || "Unknown error"));
      }
    } catch (err) {
      alert("Error sending email: " + err.message);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><FileText className="h-6 w-6 text-primary" /> Contracts</h1>
        {tab === "contracts" && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowImport(true)}><Upload className="h-4 w-4 mr-1" /> Import</Button>
            <Button variant="outline" size="sm" onClick={() => setShowExport(true)}><Download className="h-4 w-4 mr-1" /> Export</Button>
            <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => { setEditContract(null); setShowModal(true); }}>
              <Plus className="h-4 w-4 mr-1" /> New Contract
            </Button>
          </div>
        )}
      </div>

      <div className="flex gap-1 border-b border-border">
        {[["contracts", FileText, "Contracts"], ["templates", LayoutTemplate, "Templates"]].map(([k, Icon, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`flex items-center gap-2 px-4 py-2 text-sm border-b-2 transition-colors ${tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <Icon className="h-4 w-4" />{l}
          </button>
        ))}
      </div>
      </div>
      <div className="flex-1 overflow-auto px-6 pb-6 pt-4">
      {tab === "templates" && <ContractTemplateManager templates={templates} setTemplates={setTemplates} />}

      {tab === "contracts" && (
        <>
          <div className="flex gap-3 flex-wrap">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search contracts..." className="pl-9" />
            </div>
            {["All", "Draft", "Active", "Expired", "Cancelled", "Pending Renewal"].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"}`}>{s}</button>
            ))}
          </div>

          <div className="bg-card border border-border rounded-xl">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b border-border bg-muted">
                  {[["contract_number", "#"], ["title", "Title"], ["client_id", "Client"], ["billing_cycle", "Billing"], ["value", "Value"], ["start_date", "Start"], ["end_date", "End"], ["status", "Status"]].map(([f, l]) => (
                    <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort(f)}>
                      <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                    </th>
                  ))}
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={9} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
                  : filtered.length === 0 ? <tr><td colSpan={9} className="text-center py-12 text-muted-foreground">No contracts found</td></tr>
                    : filtered.map(c => (
                      <tr key={c.id} onDoubleClick={() => { setEditContract(c); setShowModal(true); }}
                        className="border-b border-border hover:bg-muted/50 transition-colors cursor-pointer">
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.contract_number}</td>
                        <td className="px-4 py-3 font-medium text-foreground">{c.title}</td>
                        <td className="px-4 py-3 text-muted-foreground">{getClientName(c.client_id)}</td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{c.billing_cycle}</span></td>
                        <td className="px-4 py-3 font-medium text-foreground">£{(c.value || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">{formatDate(c.start_date)}</td>
                        <td className="px-4 py-3 text-xs">
                          {c.end_date ? <span className={new Date(c.end_date) < new Date() && c.status === "Active" ? "text-red-500" : "text-muted-foreground"}>{formatDate(c.end_date)}</span> : "-"}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[c.status] || "slate"}-500/20 text-${statusColors[c.status] || "slate"}-600`}>{c.status}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => emailContract(c)}><Mail className="h-3.5 w-3.5" /></Button>
                            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { setEditContract(c); setShowModal(true); }}>Edit</Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400 hover:text-red-600 hover:bg-red-50" onClick={() => deleteContract(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      </div>
      {showModal && <ContractFormModal key={editContract?.id || "new"} contract={editContract} clients={clients} templates={templates} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
      {showExport && (
        <ExportModal
          title="Contracts"
          columns={EXPORT_COLUMNS}
          rows={contracts}
          clients={clients}
          includeAllFields
          entity={base44.entities.Contract}
          onClose={() => setShowExport(false)}
        />
      )}
      {showImport && (
        <ImportEntityModal entityName="Contract" onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); load(); }} />
      )}
    </div>
  );
}