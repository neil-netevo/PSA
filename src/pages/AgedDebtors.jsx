import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, ChevronUp, ChevronDown, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import BulkAmendStatusModal from "@/components/invoices/BulkAmendStatusModal";
import { fetchAllInvoices } from "@/lib/fetchAllInvoices";
import { fetchAllClients } from "@/lib/fetchAllClients";
import { formatDate } from "@/lib/utils";
import CompanyScopeSwitch, { useCompanyScope } from "@/components/clickit/CompanyScopeSwitch";
import { companyKey } from "@/lib/company";

export default function AgedDebtors({ range = null, periodLabel = null }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [data, setData] = useState([]);
  const { scope, setScope, match } = useCompanyScope();
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState({ field: "days_overdue", dir: "desc" });
  const [selected, setSelected] = useState([]);
  const [showBulkAmend, setShowBulkAmend] = useState(false);
  const [userPermission, setUserPermission] = useState(null);

  // Load user's permission record
  useEffect(() => {
    if (!user?.email) return;
    base44.entities.UserPermission.filter({ user_email: user.email })
      .then(results => setUserPermission(results[0] || null))
      .catch(() => {});
  }, [user?.email]);

  // Permission check — allow if admin/manager role OR specific permission granted
  const canBulkAmend = (() => {
    const role = userPermission?.role || user?.role || "";
    if (["Super Admin", "Admin", "Manager", "admin"].includes(role)) return true;
    const perms = userPermission?.permissions || {};
    return !!perms.aged_debtors_bulk_amend;
  })();

  const load = async () => {
    setLoading(true);
    try {
      const [allClients, allInvoices] = await Promise.all([
        fetchAllClients(),
        fetchAllInvoices(),
      ]);

      const isWriteOff = (status) => {
        const s = (status || "").toLowerCase().trim().replace(/[-\s]+/g, "");
        return s === "writeoff";
      };

      const debtors = allInvoices
        .filter(inv => {
          const status = (inv.status || "").toLowerCase().trim().replace(/\s+/g, "");
          return !["paid", "cancelled", "writeoff"].includes(status) && !isWriteOff(inv.status);
        })
        .map(inv => {
          const client = allClients.find(c => c.id === inv.client_id);
          const outstanding = (inv.total || 0) - (inv.amount_paid || 0);
          const dueDate = inv.due_date ? new Date(inv.due_date) : null;
          const today = new Date();
          const daysOverdue = dueDate ? Math.floor((today - dueDate) / (1000 * 60 * 60 * 24)) : 0;
          return {
            id: inv.id,
            invoice_number: inv.invoice_number,
            company: companyKey(inv),
            client_name: client?.company_name || "Unknown",
            client_id: inv.client_id,
            outstanding,
            due_date: inv.due_date,
            invoice_date: inv.invoice_date,
            amount_total: inv.total || 0,
            amount_paid: inv.amount_paid || 0,
            days_overdue: Math.max(0, daysOverdue),
            status: inv.status,
            payment_terms: client?.payment_terms || "-",
          };
        })
        .filter(d => d.outstanding > 0 && !isWriteOff(d.status));

      setData(debtors);
    } catch (err) {
      console.error("Error loading debtors:", err);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  // Apply period range filter (by invoice date) when provided
  const inRange = (dateStr) => {
    if (!range || !dateStr) return true;
    const d = new Date(dateStr);
    return d >= range.start && d <= range.end;
  };
  const rangedData = data.filter(d => (!range || inRange(d.invoice_date)) && match(d.company));

  const handleSort = (field) => {
    setSort(s => s.field === field ? { field, dir: s.dir === "asc" ? "desc" : "asc" } : { field, dir: "desc" });
  };

  const sorted = [...rangedData].sort((a, b) => {
    const av = a[sort.field] ?? "";
    const bv = b[sort.field] ?? "";
    const numFields = ["outstanding", "amount_total", "amount_paid", "days_overdue"];
    if (numFields.includes(sort.field)) {
      const diff = (parseFloat(av) || 0) - (parseFloat(bv) || 0);
      return sort.dir === "asc" ? diff : -diff;
    }
    const cmp = String(av).localeCompare(String(bv));
    return sort.dir === "asc" ? cmp : -cmp;
  });

  const SortIcon = ({ field }) => {
    if (sort.field !== field) return <ChevronUp className="h-3 w-3 opacity-20 inline ml-0.5" />;
    return sort.dir === "asc" ? <ChevronUp className="h-3 w-3 inline ml-0.5" /> : <ChevronDown className="h-3 w-3 inline ml-0.5" />;
  };

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === sorted.length ? [] : sorted.map(r => r.id));

  const totalOutstanding = rangedData.reduce((s, d) => s + d.outstanding, 0);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="p-6 space-y-4 max-w-7xl mx-auto">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-2xl font-bold text-foreground">Aged Debtors Report</h1>
        {periodLabel && <span className="text-xs px-3 py-1 rounded-full bg-muted text-muted-foreground">{periodLabel}</span>}
        <CompanyScopeSwitch scope={scope} setScope={setScope} className="ml-auto" />
      </div>

      <div className="grid grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-lg p-4">
          <p className="text-xs text-muted-foreground">Total Outstanding</p>
          <p className="text-2xl font-bold text-orange-600">£{totalOutstanding.toFixed(2)}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-4">
          <p className="text-xs text-muted-foreground">Number of Debtors</p>
          <p className="text-2xl font-bold text-blue-600">{rangedData.length}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-4">
          <p className="text-xs text-muted-foreground">Average Outstanding</p>
          <p className="text-2xl font-bold text-slate-600">£{(totalOutstanding / (rangedData.length || 1)).toFixed(2)}</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-4">
          <p className="text-xs text-muted-foreground">Over 30 Days</p>
          <p className="text-2xl font-bold text-red-600">{rangedData.filter(d => d.days_overdue > 30).length}</p>
        </div>
      </div>

      {/* Bulk action bar */}
      {selected.length > 0 && canBulkAmend && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-orange-50 border border-orange-200 rounded-xl">
          <span className="text-sm font-medium text-orange-800">{selected.length} invoice{selected.length !== 1 ? "s" : ""} selected</span>
          <Button
            size="sm"
            className="bg-orange-600 hover:bg-orange-700 text-white h-8 gap-1.5"
            onClick={() => setShowBulkAmend(true)}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Bulk Amend Status
          </Button>
          <button onClick={() => setSelected([])} className="ml-auto text-xs text-orange-600 hover:text-orange-800 underline">
            Clear selection
          </button>
        </div>
      )}

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {canBulkAmend && (
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={sorted.length > 0 && selected.length === sorted.length}
                    onChange={toggleAll}
                    className="rounded cursor-pointer"
                  />
                </th>
              )}
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("client_name")}>Client <SortIcon field="client_name" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("invoice_number")}>Invoice # <SortIcon field="invoice_number" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("invoice_date")}>Invoice Date <SortIcon field="invoice_date" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("due_date")}>Due Date <SortIcon field="due_date" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("days_overdue")}>Days Overdue <SortIcon field="days_overdue" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("amount_total")}>Total <SortIcon field="amount_total" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("amount_paid")}>Paid <SortIcon field="amount_paid" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("outstanding")}>Outstanding <SortIcon field="outstanding" /></th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none" onClick={() => handleSort("status")}>Status <SortIcon field="status" /></th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr><td colSpan={canBulkAmend ? 10 : 9} className="text-center py-10 text-muted-foreground">No outstanding invoices</td></tr>
            ) : sorted.map((row) => (
              <tr
                key={row.id}
                onDoubleClick={() => navigate(`/invoices/${row.id}`)}
                className={`border-b border-border hover:bg-muted/50 cursor-pointer ${row.days_overdue > 30 ? "bg-red-50/50 dark:bg-red-950/10" : ""} ${selected.includes(row.id) ? "bg-orange-50/40" : ""}`}
              >
                {canBulkAmend && (
                  <td className="px-4 py-2.5" onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selected.includes(row.id)}
                      onChange={() => toggleSelect(row.id)}
                      className="rounded cursor-pointer"
                    />
                  </td>
                )}
                <td className="px-4 py-2.5 font-medium cursor-pointer" onClick={e => { e.stopPropagation(); navigate(`/clients/${row.client_id}`); }}>{row.client_name}</td>
                <td className="px-4 py-2.5 font-mono text-xs underline decoration-dotted">{row.invoice_number}{row.company === "clickit" && <span className="ml-1.5 no-underline inline-block px-1.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 text-[10px] font-sans">ClickIT</span>}</td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">{formatDate(row.invoice_date)}</td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">{formatDate(row.due_date) || "-"}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded text-xs font-semibold ${row.days_overdue > 30 ? "bg-red-500/20 text-red-600" : row.days_overdue > 7 ? "bg-orange-500/20 text-orange-600" : "bg-muted text-muted-foreground"}`}>
                    {row.days_overdue} days
                  </span>
                </td>
                <td className="px-4 py-2.5 font-medium">£{row.amount_total.toFixed(2)}</td>
                <td className="px-4 py-2.5 text-green-600 font-medium">£{row.amount_paid.toFixed(2)}</td>
                <td className="px-4 py-2.5 font-bold text-orange-600">£{row.outstanding.toFixed(2)}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded text-xs ${row.status === "Overdue" ? "bg-red-500/20 text-red-600" : row.status === "Partial" ? "bg-yellow-500/20 text-yellow-600" : "bg-muted text-muted-foreground"}`}>
                    {row.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showBulkAmend && (
        <BulkAmendStatusModal
          selectedIds={selected}
          currentUser={user}
          onClose={() => setShowBulkAmend(false)}
          onSaved={() => {
            setShowBulkAmend(false);
            setSelected([]);
            load();
          }}
        />
      )}
    </div>
  );
}