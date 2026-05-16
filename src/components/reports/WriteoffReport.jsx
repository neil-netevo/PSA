import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { AlertCircle, TrendingDown } from "lucide-react";

export default function WriteoffReport() {
  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortField, setSortField] = useState("invoice_date");
  const [sortDir, setSortDir] = useState("desc");

  useEffect(() => {
    Promise.all([
      base44.entities.Invoice.list(),
      base44.entities.Client.list(),
    ]).then(([inv, cl]) => {
      setInvoices(inv);
      setClients(cl);
      setLoading(false);
    });
  }, []);

  const writeoffInvoices = invoices.filter(i => {
    const status = (i.status || "").toLowerCase().trim().replace(/\s+/g, "");
    return status === "writeoff";
  });
  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const totalWriteoff = writeoffInvoices.reduce((s, i) => s + (i.total || 0), 0);
  const writeoffCount = writeoffInvoices.length;

  const sorted = [...writeoffInvoices].sort((a, b) => {
    if (sortField === "client_id") {
      const av = getClientName(a.client_id);
      const bv = getClientName(b.client_id);
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    }
    const av = a[sortField] ?? "";
    const bv = b[sortField] ?? "";
    const isNum = ["total", "subtotal", "vat_amount"].includes(sortField);
    if (isNum) {
      return sortDir === "asc" ? (parseFloat(av) || 0) - (parseFloat(bv) || 0) : (parseFloat(bv) || 0) - (parseFloat(av) || 0);
    }
    return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
  });

  const handleSort = (f) => {
    if (sortField === f) {
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setSortField(f);
      setSortDir(["invoice_date", "due_date"].includes(f) ? "desc" : "asc");
    }
  };

  const SortIcon = ({ field }) => sortField === field
    ? <span className="text-xs">{sortDir === "asc" ? "↑" : "↓"}</span>
    : <span className="text-xs opacity-20">↑</span>;

  if (loading) return <div className="flex items-center justify-center h-32"><div className="animate-spin h-6 w-6 border-b-2 border-primary rounded-full" /></div>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown className="h-4 w-4 text-purple-500" />
            <p className="text-muted-foreground text-sm">Total Write-offs</p>
          </div>
          <p className="text-2xl font-bold text-foreground">£{totalWriteoff.toFixed(2)}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="h-4 w-4 text-orange-500" />
            <p className="text-muted-foreground text-sm">Write-off Invoices</p>
          </div>
          <p className="text-2xl font-bold text-foreground">{writeoffCount}</p>
        </div>
      </div>

      {writeoffCount === 0 ? (
        <div className="bg-card border border-border rounded-xl p-8 text-center">
          <p className="text-muted-foreground">No write-off invoices found.</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort("invoice_number")}>
                  Invoice # <SortIcon field="invoice_number" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort("client_id")}>
                  Client <SortIcon field="client_id" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort("invoice_date")}>
                  Invoice Date <SortIcon field="invoice_date" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort("due_date")}>
                  Due Date <SortIcon field="due_date" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort("subtotal")}>
                  Subtotal <SortIcon field="subtotal" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort("vat_amount")}>
                  VAT <SortIcon field="vat_amount" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground" onClick={() => handleSort("total")}>
                  Total <SortIcon field="total" />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Notes</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(inv => (
                <tr key={inv.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">{inv.invoice_number}</td>
                  <td className="px-4 py-3 text-foreground">{getClientName(inv.client_id)}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">{inv.invoice_date || "-"}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">{inv.due_date || "-"}</td>
                  <td className="px-4 py-3 text-foreground">£{(inv.subtotal || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-foreground">£{(inv.vat_amount || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 font-semibold text-red-600">£{(inv.total || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs max-w-xs truncate">{inv.notes || "-"}</td>
                </tr>
              ))}
            </tbody>
            {writeoffCount > 0 && (
              <tfoot>
                <tr className="border-t-2 border-border bg-muted/50">
                  <td colSpan={6} className="px-4 py-3 text-xs font-semibold text-muted-foreground text-right">
                    Total Write-offs:
                  </td>
                  <td className="px-4 py-3 font-bold text-red-600">£{totalWriteoff.toFixed(2)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}