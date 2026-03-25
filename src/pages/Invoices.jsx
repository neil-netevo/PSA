import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Receipt, Plus, Search, ChevronUp, ChevronDown, Printer, Mail, Download } from "lucide-react";
import ExportModal from "@/components/shared/ExportModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";

export default function Invoices() {
  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortField, setSortField] = useState("invoice_date");
  const [sortDir, setSortDir] = useState("desc");
  const [showModal, setShowModal] = useState(false);
  const [editInvoice, setEditInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showExport, setShowExport] = useState(false);

  const EXPORT_COLUMNS = [
    { key: "invoice_number", label: "Invoice #" }, { key: "client_id", label: "Client" },
    { key: "invoice_date", label: "Date" }, { key: "due_date", label: "Due Date" },
    { key: "subtotal", label: "Subtotal" }, { key: "vat_amount", label: "VAT" },
    { key: "total", label: "Total" }, { key: "amount_paid", label: "Paid" },
    { key: "status", label: "Status" }
  ];

  const load = () => {
    Promise.all([
      base44.entities.Invoice.list("-invoice_date"),
      base44.entities.Client.list()
    ]).then(([inv, cl]) => { setInvoices(inv); setClients(cl); setLoading(false); });
  };
  useEffect(load, []);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const handleSort = (f) => {
    if (sortField === f) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortField(f); setSortDir("asc"); }
  };

  const filtered = invoices
    .filter(i => i.invoice_number?.includes(search) || getClientName(i.client_id).toLowerCase().includes(search.toLowerCase()))
    .filter(i => statusFilter === "All" || i.status === statusFilter)
    .sort((a, b) => {
      const av = a[sortField] || ""; const bv = b[sortField] || "";
      return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });

  const SortIcon = ({ field }) => sortField === field
    ? (sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)
    : <ChevronUp className="h-3 w-3 opacity-20" />;

  const statusColors = { Draft: "slate", Sent: "blue", Paid: "green", Overdue: "red", Cancelled: "slate", Partial: "yellow" };

  const printInvoice = (inv) => {
    const client = clients.find(c => c.id === inv.client_id);
    const w = window.open("", "_blank");
    w.document.write(`<html><head><title>Invoice ${inv.invoice_number}</title>
      <style>body{font-family:Arial,sans-serif;padding:40px;color:#333}table{width:100%;border-collapse:collapse}th,td{padding:8px;text-align:left;border-bottom:1px solid #ddd}th{background:#f5f5f5}.total{font-size:18px;font-weight:bold}</style>
    </head><body>
      <div style="display:flex;justify-content:space-between;margin-bottom:30px">
        <div><h1>INVOICE</h1><h2 style="color:#2563eb">#${inv.invoice_number}</h2></div>
        <div style="text-align:right"><h3>ClickIT Services</h3><p>Date: ${inv.invoice_date}</p><p>Due: ${inv.due_date || ""}</p></div>
      </div>
      <div style="margin-bottom:20px"><strong>Bill To:</strong><br>${client?.company_name || ""}<br>${client?.address_line1 || ""}<br>${client?.city || ""} ${client?.postcode || ""}</div>
      <table><tr><th>Description</th><th>Qty</th><th>Price</th><th>VAT%</th><th>Total</th></tr>
        ${(inv.items || []).map(item => `<tr><td>${item.name || item.description || ""}</td><td>${item.qty || 1}</td><td>£${(item.price || 0).toFixed(2)}</td><td>${item.vat_rate || 20}%</td><td>£${((item.price || 0) * (item.qty || 1)).toFixed(2)}</td></tr>`).join("")}
      </table>
      <div style="text-align:right;margin-top:20px">
        <p>Subtotal: £${(inv.subtotal || 0).toFixed(2)}</p>
        <p>VAT: £${(inv.vat_amount || 0).toFixed(2)}</p>
        <p class="total">Total: £${(inv.total || 0).toFixed(2)}</p>
        ${inv.amount_paid ? `<p>Paid: £${inv.amount_paid.toFixed(2)}</p><p>Balance: £${((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</p>` : ""}
      </div>
      ${inv.notes ? `<div style="margin-top:30px;padding-top:20px;border-top:1px solid #ddd"><p><strong>Notes:</strong> ${inv.notes}</p></div>` : ""}
    </body></html>`);
    w.document.close(); w.print();
  };

  const emailInvoice = async (inv) => {
    const client = clients.find(c => c.id === inv.client_id);
    if (!client?.email) { alert("Client has no email address"); return; }
    await base44.integrations.Core.SendEmail({
      to: client.email,
      subject: `Invoice #${inv.invoice_number} from ClickIT Services`,
      body: `Dear ${client.contact_name || client.company_name},\n\nPlease find attached your invoice #${inv.invoice_number} for £${(inv.total || 0).toFixed(2)}.\n\nDue date: ${inv.due_date || "Immediate"}\n\nThank you for your business.\n\nClickIT Services`
    });
    alert("Invoice email sent!");
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2"><Receipt className="h-6 w-6 text-blue-400" /> Invoices</h1>
        <Button variant="outline" size="sm" onClick={() => setShowExport(true)} className="border-slate-700 text-slate-300"><Download className="h-4 w-4 mr-1" /> Export</Button>
        <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={() => { setEditInvoice(null); setShowModal(true); }}>
          <Plus className="h-4 w-4 mr-1" /> New Invoice
        </Button>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search invoices..." className="pl-9 bg-slate-900 border-slate-700 text-white" />
        </div>
        {["All", "Draft", "Sent", "Paid", "Overdue", "Partial", "Cancelled"].map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${statusFilter === s ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"}`}>{s}</button>
        ))}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-800">
              {[["invoice_number", "Invoice #"], ["client_id", "Client"], ["invoice_date", "Date"], ["due_date", "Due Date"], ["total", "Total"], ["amount_paid", "Paid"], ["status", "Status"]].map(([f, l]) => (
                <th key={f} className="px-4 py-3 text-left text-xs font-medium text-slate-400 cursor-pointer hover:text-white" onClick={() => handleSort(f)}>
                  <span className="flex items-center gap-1">{l} <SortIcon field={f} /></span>
                </th>
              ))}
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={8} className="text-center py-12 text-slate-500">Loading...</td></tr>
              : filtered.length === 0 ? <tr><td colSpan={8} className="text-center py-12 text-slate-500">No invoices found</td></tr>
                : filtered.map(inv => (
                  <tr key={inv.id} onDoubleClick={() => { setEditInvoice(inv); setShowModal(true); }}
                    className="border-b border-slate-800/50 hover:bg-slate-800/50 transition-colors cursor-pointer">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-white">{inv.invoice_number}</td>
                    <td className="px-4 py-3 text-slate-300">{getClientName(inv.client_id)}</td>
                    <td className="px-4 py-3 text-slate-400">{inv.invoice_date}</td>
                    <td className="px-4 py-3 text-slate-400">{inv.due_date || "-"}</td>
                    <td className="px-4 py-3 font-medium text-white">£{(inv.total || 0).toFixed(2)}</td>
                    <td className="px-4 py-3 text-green-400">£{(inv.amount_paid || 0).toFixed(2)}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs bg-${statusColors[inv.status] || "slate"}-500/20 text-${statusColors[inv.status] || "slate"}-400`}>{inv.status}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-white" onClick={() => printInvoice(inv)} title="Print"><Printer className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-white" onClick={() => emailInvoice(inv)} title="Email"><Mail className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" className="text-slate-400 hover:text-white text-xs h-7" onClick={() => { setEditInvoice(inv); setShowModal(true); }}>Edit</Button>
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {showExport && (
        <ExportModal title="Invoices" columns={EXPORT_COLUMNS} rows={invoices} clients={clients} onClose={() => setShowExport(false)} />
      )}
      {showModal && <InvoiceFormModal invoice={editInvoice} clients={clients} onClose={() => setShowModal(false)} onSave={() => { setShowModal(false); load(); }} />}
    </div>
  );
}