import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { FileText, Plus, Search, ChevronUp, ChevronDown, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ContractFormModal from "@/components/contracts/ContractFormModal";

export default function Contracts() {
  const [contracts, setContracts] = useState([]);
  const [clients, setClients] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortField, setSortField] = useState("start_date");
  const [sortDir, setSortDir] = useState("desc");
  const [showModal, setShowModal] = useState(false);
  const [editContract, setEditContract] = useState(null);
  const [loading, setLoading] = useState(true);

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

  const emailContract = async (c) => {
    const client = clients.find(cl => cl.id === c.client_id);
    if (!client?.email) { alert("Client has no email"); return; }
    await base44.integrations.Core.SendEmail({
      to: client.email,
      subject: `Contract #${c.contract_number} - ${c.title}`,
      body: `Dear ${client.contact_name || client.company_name},\n\nPlease find your service contract details:\n\nContract: ${c.title}\nStart: ${c.start_date}\nEnd: ${c.end_date}\nValue: £${c.value}/month\n\nThank you.\n\nClickIT Services`
    });
    alert("Contract email sent!");
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2"><FileText className="h-6 w-6 text-blue-400" /> Contracts</h1>
        <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={() => { setEditContract(null); setShowModal(true); }}>
          <Plus className="h-4 w-4 mr-1" /> New Contract
        </Button>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search contracts..." className="pl-9 bg-slate-900 border-slate-700 text-white" />
        </div>
        {["All", "Draft", "Active", "Expired", "Cancelled", "Pending Renewal"].map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"}`}>{s}</button>
        ))}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-800">
              {[["contract_number", "#"], ["title", "Title"], ["client_id", "Client"], ["billing_cycle", "Billing"], ["value", "Value"], ["start_date", "Start"], ["end_date", "End"], ["status", "Status"]].map(([f, l]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-slate-400 cursor-pointer hover:text-white" onClick={() => handleSort(f)}>
                  <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                </th>
              ))}
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={9} className="text-center py-12 text-slate-500">Loading...</td></tr>
              : filtered.length === 0 ? <tr><td colSpan={9} className="text-center py-12 text-slate-500">No contracts found</td></tr>
                : filtered.map(c => (
                  <tr key={c.id} onDoubleClick={() => { setEditContract(c); setShowModal(true); }}
                    className="border-b border-slate-800/50 hover:bg-slate-800/50 transition-colors cursor-pointer">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{c.contract_number}</td>
                    <td className="px-4 py-3 font-medium text-white">{c.title}</td>
                    <td className="px-4 py-3 text-slate-400">{getClientName(c.client_id)}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300 text-xs">{c.billing_cycle}</span></td>
                    <td className="px-4 py-3 font-medium text-white">£{(c.value || 0).toFixed(2)}</td>
                    <td className="px-4 py-3 text-slate-400 text-xs">{c.start_date}</td>
                    <td className="px-4 py-3 text-xs">
                      {c.end_date ? <span className={new Date(c.end_date) < new Date() && c.status === "Active" ? "text-red-400" : "text-slate-400"}>{c.end_date}</span> : "-"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[c.status] || "slate"}-500/20 text-${statusColors[c.status] || "slate"}-400`}>{c.status}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-white" onClick={() => emailContract(c)}><Mail className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" className="h-7 text-xs text-slate-400 hover:text-white" onClick={() => { setEditContract(c); setShowModal(true); }}>Edit</Button>
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showModal && <ContractFormModal contract={editContract} clients={clients} templates={templates} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
    </div>
  );
}