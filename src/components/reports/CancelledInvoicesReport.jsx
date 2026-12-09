import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { formatDate } from "@/lib/utils";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { companyScopeFilter } from "@/components/clickit/CompanyScopeSwitch";
import { fetchAll, fetchAllFilter } from "@/lib/fetchAll";

export default function CancelledInvoicesReport() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [clients, setClients] = useState({});
  const [loading, setLoading] = useState(true);
  const [filterPeriod, setFilterPeriod] = useState("all");

  useEffect(() => {
    Promise.all([
      fetchAllFilter("Invoice", { status: "Cancelled" }, "-invoice_date"),
      fetchAll("Client", "company_name"),
    ]).then(([invs, cls]) => {
      setInvoices(companyScopeFilter(invs));
      const map = {};
      for (const c of cls) map[c.id] = c.company_name;
      setClients(map);
      setLoading(false);
    });
  }, []);

  const getPeriodRange = (period) => {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    if (period === "this_month") return [new Date(y, m, 1), new Date(y, m + 1, 0, 23, 59, 59)];
    if (period === "last_month") return [new Date(y, m - 1, 1), new Date(y, m, 0, 23, 59, 59)];
    if (period === "this_year") return [new Date(y, 0, 1), new Date(y, 11, 31, 23, 59, 59)];
    if (period === "last_year") return [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31, 23, 59, 59)];
    return null;
  };

  const filtered = filterPeriod === "all" ? invoices : invoices.filter(inv => {
    if (!inv.invoice_date) return false;
    const range = getPeriodRange(filterPeriod);
    if (!range) return true;
    const d = new Date(inv.invoice_date);
    return d >= range[0] && d <= range[1];
  });

  const totalValue = filtered.reduce((s, i) => s + (i.total || 0), 0);
  const totalPaid = filtered.reduce((s, i) => s + (i.amount_paid || 0), 0);
  const totalLost = filtered.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0);

  const exportCSV = () => {
    const headers = ["Invoice #", "Client", "Date", "Total", "Paid", "Revenue Lost", "Notes"];
    const rows = filtered.map(i => [
      i.invoice_number || "",
      clients[i.client_id] || "",
      i.invoice_date || "",
      (i.total || 0).toFixed(2),
      (i.amount_paid || 0).toFixed(2),
      Math.max(0, (i.total || 0) - (i.amount_paid || 0)).toFixed(2),
      (i.notes || "").replace(/,/g, ";"),
    ]);
    const csv = [headers, ...rows].map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Cancelled-Invoices-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <select value={filterPeriod} onChange={e => setFilterPeriod(e.target.value)}
            className="rounded-lg bg-muted border border-border text-foreground text-xs px-3 py-1.5 h-9">
            <option value="all">All Time</option>
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="this_year">This Year</option>
            <option value="last_year">Last Year</option>
          </select>
        </div>
        <Button size="sm" variant="outline" onClick={exportCSV}>
          <Download className="h-3.5 w-3.5 mr-1" /> Export CSV
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Cancelled Invoices</p>
          <p className="text-2xl font-bold text-foreground">{filtered.length}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Total Value</p>
          <p className="text-2xl font-bold text-foreground">£{totalValue.toFixed(2)}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs text-muted-foreground">Revenue Lost (unpaid)</p>
          <p className="text-2xl font-bold text-red-500">£{totalLost.toFixed(2)}</p>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="text-center py-12 text-muted-foreground text-sm">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">No cancelled invoices found.</div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted border-b border-border">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Invoice #</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Client</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Date</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground">Total</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground">Paid</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground">Revenue Lost</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Notes</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(inv => {
                const lost = Math.max(0, (inv.total || 0) - (inv.amount_paid || 0));
                return (
                  <tr key={inv.id} onDoubleClick={() => navigate(`/invoices/${inv.id}`)} className="border-b border-border hover:bg-muted/40 cursor-pointer">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-foreground underline decoration-dotted">{inv.invoice_number || "—"}</td>
                    <td className="px-4 py-3 text-foreground">{clients[inv.client_id] || "—"}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(inv.invoice_date)}</td>
                    <td className="px-4 py-3 text-right text-foreground">£{(inv.total || 0).toFixed(2)}</td>
                    <td className="px-4 py-3 text-right text-green-600">£{(inv.amount_paid || 0).toFixed(2)}</td>
                    <td className={`px-4 py-3 text-right font-medium ${lost > 0 ? "text-red-500" : "text-muted-foreground"}`}>
                      {lost > 0 ? `£${lost.toFixed(2)}` : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate">{inv.notes || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/50">
                <td colSpan={3} className="px-4 py-2.5 text-xs font-semibold text-muted-foreground text-right">Totals ({filtered.length})</td>
                <td className="px-4 py-2.5 text-right font-bold text-sm text-foreground">£{totalValue.toFixed(2)}</td>
                <td className="px-4 py-2.5 text-right font-bold text-sm text-green-600">£{totalPaid.toFixed(2)}</td>
                <td className="px-4 py-2.5 text-right font-bold text-sm text-red-500">£{totalLost.toFixed(2)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}