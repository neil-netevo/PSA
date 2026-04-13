import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ClipboardList, Plus, Search, ChevronUp, ChevronDown, Mail, Copy, Download, Trash2 } from "lucide-react";
import ExportModal from "@/components/shared/ExportModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import QuoteFormModal from "@/components/quotes/QuoteFormModal";

export default function Quotes() {
  const [quotes, setQuotes] = useState([]);
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortField, setSortField] = useState("quote_date");
  const [sortDir, setSortDir] = useState("desc");
  const [showModal, setShowModal] = useState(false);
  const [editQuote, setEditQuote] = useState(null);
  const [duplicateQuote, setDuplicateQuote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showExport, setShowExport] = useState(false);
  const [selected, setSelected] = useState([]);

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === filtered.length ? [] : filtered.map(q => q.id));

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} quotes?`)) return;
    await Promise.all(selected.map(id => base44.entities.Quote.delete(id)));
    setSelected([]); load();
  };

  const bulkUpdateStatus = async (status) => {
    await Promise.all(selected.map(id => base44.entities.Quote.update(id, { status })));
    setSelected([]); load();
  };

  const EXPORT_COLUMNS = [
    { key: "quote_number", label: "Quote #" }, { key: "title", label: "Title" },
    { key: "client_id", label: "Client" }, { key: "quote_date", label: "Date" },
    { key: "expiry_date", label: "Expiry" }, { key: "subtotal", label: "Subtotal" },
    { key: "vat_amount", label: "VAT" }, { key: "total", label: "Total" },
    { key: "status", label: "Status" }
  ];

  const load = () => {
    Promise.all([
      base44.entities.Quote.list("-quote_date"),
      base44.entities.Client.list()
    ]).then(([q, c]) => { setQuotes(q); setClients(c); setLoading(false); });
  };
  useEffect(load, []);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const handleSort = (f) => {
    if (sortField === f) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(f); setSortDir("asc"); }
  };

  const filtered = quotes
    .filter(q => q.quote_number?.includes(search) || q.title?.toLowerCase().includes(search.toLowerCase()) || getClientName(q.client_id).toLowerCase().includes(search.toLowerCase()))
    .filter(q => statusFilter === "All" || q.status === statusFilter)
    .sort((a, b) => {
      const av = a[sortField] || ""; const bv = b[sortField] || "";
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const statusColors = { Draft: "slate", Sent: "blue", Accepted: "green", Rejected: "red", Expired: "slate", Converted: "purple" };

  const duplicate = (q) => {
    setDuplicateQuote({ ...q, id: undefined, quote_number: `QT${Date.now().toString().slice(-6)}`, status: "Draft", parent_quote_id: q.id });
    setEditQuote(null);
    setShowModal(true);
  };

  const convertToInvoice = async (q) => {
    const inv = await base44.entities.Invoice.create({
      invoice_number: `INV${Date.now().toString().slice(-6)}`,
      client_id: q.client_id,
      invoice_date: new Date().toISOString().split("T")[0],
      status: "Draft",
      items: q.items,
      subtotal: q.subtotal,
      vat_amount: q.vat_amount,
      total: q.total,
      notes: q.notes,
      source_type: "Quote",
      quote_id: q.id
    });
    await base44.entities.Quote.update(q.id, { status: "Converted", invoice_id: inv.id });
    load();
    alert(`Invoice created: INV${inv.invoice_number}`);
  };

  const emailQuote = async (q) => {
    const client = clients.find(c => c.id === q.client_id);
    if (!client?.email) { alert("Client has no email"); return; }
    await base44.integrations.Core.SendEmail({
      to: client.email,
      subject: `Quote #${q.quote_number} from ClickIT Services`,
      body: `Dear ${client.contact_name || client.company_name},\n\nPlease find your quote #${q.quote_number} - ${q.title}\n\nTotal: £${(q.total || 0).toFixed(2)}\nValid until: ${q.expiry_date || "N/A"}\n\nThank you.\n\nClickIT Services`
    });
    await base44.entities.Quote.update(q.id, { status: "Sent" });
    load();
    alert("Quote sent!");
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><ClipboardList className="h-6 w-6 text-blue-400" /> Quotes</h1>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowExport(true)}><Download className="h-4 w-4 mr-1" /> Export</Button>
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setEditQuote(null); setDuplicateQuote(null); setShowModal(true); }}>
            <Plus className="h-4 w-4 mr-1" /> New Quote
          </Button>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 bg-blue-600/10 border border-blue-600/30 rounded-lg flex-wrap">
          <span className="text-sm font-medium text-blue-600">{selected.length} selected</span>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => bulkUpdateStatus("Sent")}>Mark Sent</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => bulkUpdateStatus("Accepted")}>Mark Accepted</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => bulkUpdateStatus("Expired")}>Mark Expired</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs text-red-500 border-red-300 hover:bg-red-50" onClick={bulkDelete}><Trash2 className="h-3.5 w-3.5 mr-1" /> Delete</Button>
          <button className="ml-auto text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search quotes..." className="pl-9" />
        </div>
        {["All", "Draft", "Sent", "Accepted", "Rejected", "Expired", "Converted"].map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-accent"}`}>{s}</button>
        ))}
      </div>
      </div>
      <div className="flex-1 overflow-auto px-6 pb-6 pt-4">
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-border bg-muted/50">
              <th className="px-4 py-3 w-10"><input type="checkbox" checked={filtered.length > 0 && selected.length === filtered.length} onChange={toggleAll} className="rounded" /></th>
              {[["quote_number", "Quote #"],
               ["title", "Title"], ["client_id", "Client"], ["quote_date", "Date"], ["expiry_date", "Expires"], ["total", "Total"], ["status", "Status"]].map(([f, l]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort(f)}>
                  <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                </th>
              ))}
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={8} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
              : filtered.length === 0 ? <tr><td colSpan={8} className="text-center py-12 text-muted-foreground">No quotes found</td></tr>
                : filtered.map(q => (
                  <tr key={q.id} onDoubleClick={() => { setEditQuote(q); setDuplicateQuote(null); setShowModal(true); }}
                    className={`border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selected.includes(q.id) ? "bg-blue-50 dark:bg-blue-900/10" : ""}`}>
                    <td className="px-4 py-2.5" onClick={e => { e.stopPropagation(); toggleSelect(q.id); }}>
                      <input type="checkbox" checked={selected.includes(q.id)} onChange={() => toggleSelect(q.id)} className="rounded" />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">{q.quote_number}</td>
                    <td className="px-4 py-3 text-foreground">{q.title}</td>
                    <td className="px-4 py-3 text-muted-foreground">{getClientName(q.client_id)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{q.quote_date}</td>
                    <td className="px-4 py-3 text-xs">
                      {q.expiry_date ? <span className={new Date(q.expiry_date) < new Date() ? "text-red-500" : "text-muted-foreground"}>{q.expiry_date}</span> : "-"}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">£{(q.total || 0).toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[q.status] || "slate"}-500/20 text-${statusColors[q.status] || "slate"}-600`}>{q.status}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => emailQuote(q)} title="Email"><Mail className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => duplicate(q)} title="Duplicate"><Copy className="h-3.5 w-3.5" /></Button>
                        {q.status === "Accepted" && (
                          <Button variant="ghost" size="sm" className="h-7 text-xs text-green-400 hover:text-green-300" onClick={() => convertToInvoice(q)}>Invoice</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      </div>
      {showExport && (
        <ExportModal title="Quotes" columns={EXPORT_COLUMNS} rows={quotes} clients={clients} onClose={() => setShowExport(false)} />
      )}
      {showModal && <QuoteFormModal quote={duplicateQuote || editQuote} clients={clients} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
    </div>
  );
}