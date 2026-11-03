import { useState, useEffect } from "react";
import { X, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCompany } from "@/lib/company";

// columns: [{ key, label }]
// rows: all data rows
// clients: optional array for client lookup
// altRows / altColumns / altTitle: optional second dataset (e.g. payments)
export default function ExportModal({ title, columns, rows, clients = [], onClose, altRows, altColumns, altTitle, includeAllFields = false, entity = null }) {
  const co = useCompany();
  const today = new Date().toISOString().split("T")[0];
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState(today);
  const [clientFilter, setClientFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [format, setFormat] = useState("csv");
  const [dataType, setDataType] = useState("primary"); // "primary" | "alt"

  // When an entity is provided, fetch the FULL record set (cursor-paginated)
  // so exports aren't capped by the page's display limit.
  const [allRecords, setAllRecords] = useState(null);
  const [fetchingAll, setFetchingAll] = useState(false);
  useEffect(() => {
    if (!entity) return;
    let cancelled = false;
    (async () => {
      setFetchingAll(true);
      try {
        let all = []; let cursor;
        do {
          const page = await entity.filter({}, { sort: "-created_date", limit: 1000, cursor });
          all = all.concat(page.items || []);
          cursor = page.next_cursor;
        } while (cursor);
        if (!cancelled) setAllRecords(all);
      } finally {
        if (!cancelled) setFetchingAll(false);
      }
    })();
    return () => { cancelled = true; };
  }, [entity]);

  const primaryRows = entity && allRecords ? allRecords : rows;
  const activeRows = (altRows && dataType === "alt") ? altRows : primaryRows;
  const activeColumns = (altColumns && dataType === "alt") ? altColumns : columns;
  const activeTitle = (altTitle && dataType === "alt") ? altTitle : title;

  // When includeAllFields is set, append every key present in the data that
  // isn't already in the defined columns — so newly added fields are exported
  // automatically without needing a code change here.
  const exportColumns = includeAllFields ? (() => {
    const knownKeys = new Set(activeColumns.map(c => c.key));
    const extraKeys = new Set();
    for (const r of activeRows) {
      for (const k of Object.keys(r)) {
        if (!knownKeys.has(k)) extraKeys.add(k);
      }
    }
    return [...activeColumns, ...[...extraKeys].map(k => ({ key: k, label: k }))];
  })() : activeColumns;

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || id || "-";

  // Detect date field
  const dateField = activeRows[0] ? (
    ["invoice_date", "payment_date", "quote_date", "created_date", "date"].find(f => activeRows[0][f] !== undefined)
  ) : null;
  const statusField = activeRows[0] ? (
    ["status"].find(f => activeRows[0][f] !== undefined)
  ) : null;
  const clientField = activeRows[0] ? (
    ["client_id"].find(f => activeRows[0][f] !== undefined)
  ) : null;

  const uniqueStatuses = statusField ? [...new Set(activeRows.map(r => r[statusField]).filter(Boolean))] : [];
  const uniqueClients = clientField ? [...new Set(activeRows.map(r => r[clientField]).filter(Boolean))] : [];
  const isInvoiceLike = activeRows.some(r => r.total !== undefined && r.amount_paid !== undefined);
  const statusOptions = isInvoiceLike ? ["Outstanding", ...uniqueStatuses.filter(s => s !== "Outstanding")] : uniqueStatuses;

  const filtered = activeRows.filter(r => {
    if (dateField && dateFrom && r[dateField] < dateFrom) return false;
    if (dateField && dateTo && r[dateField] > dateTo) return false;
    if (clientFilter !== "All" && clientField && r[clientField] !== clientFilter) return false;
    if (statusFilter === "Outstanding") {
      if (["Paid", "Cancelled", "Write-off"].includes(r.status)) return false;
      const outstanding = Math.round(((r.total || 0) - (r.amount_paid || 0)) * 100) / 100;
      if (outstanding <= 0) return false;
    } else if (statusFilter !== "All" && statusField && r[statusField] !== statusFilter) return false;
    return true;
  });

  const getValue = (row, col) => {
    const v = row[col.key];
    if (col.key === "client_id") return getClientName(v);
    if (typeof v === "number") return v.toFixed(2);
    if (v && typeof v === "object") return JSON.stringify(v);
    return v ?? "";
  };

  const exportData = () => {
    if (format === "csv") {
      const headers = exportColumns.map(c => c.label);
      const rowsData = filtered.map(r => exportColumns.map(c => `"${String(getValue(r, c)).replace(/"/g, '""')}"`).join(","));
      const blob = new Blob([headers.join(",") + "\n" + rowsData.join("\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = `${activeTitle.toLowerCase().replace(/\s+/g, "_")}_export_${today}.csv`; a.click();
    } else {
      // Print/HTML export
      const w = window.open("", "_blank");
      w.document.write(`<html><head><title>${activeTitle} Export</title>
        <style>body{font-family:Arial,sans-serif;padding:30px;color:#333}h1{color:#1e40af;margin-bottom:5px}p{color:#666;margin:0 0 20px}table{width:100%;border-collapse:collapse;font-size:12px}th{background:#1e40af;color:white;padding:8px;text-align:left}td{padding:7px 8px;border-bottom:1px solid #e5e7eb}tr:nth-child(even){background:#f9fafb}.footer{margin-top:20px;font-size:11px;color:#9ca3af;text-align:right}</style>
      </head><body>
        <h1>${activeTitle} Export</h1>
        <p>Generated: ${new Date().toLocaleString("en-GB")} &nbsp;|&nbsp; ${filtered.length} records</p>
        <table>
          <thead><tr>${exportColumns.map(c => `<th>${c.label}</th>`).join("")}</tr></thead>
          <tbody>${filtered.map(r => `<tr>${exportColumns.map(c => `<td>${getValue(r, c)}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
        <div class="footer">${co.company_trading_name || ""}</div>
      </body></html>`);
      w.document.close(); w.print();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-xl">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2"><Download className="h-5 w-5 text-blue-500" /> Export {activeTitle}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-5 space-y-4">
          {/* Data type toggle (only when alt data provided) */}
          {altRows && altColumns && (
            <div>
              <label className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-2 block">Export Type</label>
              <div className="flex gap-2">
                <button onClick={() => { setDataType("primary"); setStatusFilter("All"); setClientFilter("All"); }}
                  className={`flex-1 py-2 rounded-lg text-sm transition-colors border ${dataType === "primary" ? "bg-blue-600 border-blue-600 text-white" : "bg-muted border-border text-muted-foreground hover:bg-accent"}`}>
                  {title}
                </button>
                <button onClick={() => { setDataType("alt"); setStatusFilter("All"); setClientFilter("All"); }}
                  className={`flex-1 py-2 rounded-lg text-sm transition-colors border ${dataType === "alt" ? "bg-blue-600 border-blue-600 text-white" : "bg-muted border-border text-muted-foreground hover:bg-accent"}`}>
                  {altTitle}
                </button>
              </div>
            </div>
          )}
          {/* Date range */}
          {dateField && (
            <div>
              <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-2">Date Range</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">From</label>
                  <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">To</label>
                  <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="text-sm" />
                </div>
              </div>
            </div>
          )}

          {/* Client filter */}
          {uniqueClients.length > 0 && (
            <div>
              <label className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-2 block">Client</label>
              <select value={clientFilter} onChange={e => setClientFilter(e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                <option value="All">All Clients</option>
                {uniqueClients.map(id => <option key={id} value={id}>{getClientName(id)}</option>)}
              </select>
            </div>
          )}

          {/* Status filter */}
          {uniqueStatuses.length > 0 && (
            <div>
              <label className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-2 block">Status</label>
              <div className="flex flex-wrap gap-2">
                {["All", ...statusOptions].map(s => (
                  <button key={s} onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1 rounded-lg text-xs transition-colors ${statusFilter === s ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-accent"}`}>{s}</button>
                ))}
              </div>
            </div>
          )}

          {/* Format */}
          <div>
            <label className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-2 block">Format</label>
            <div className="flex gap-2">
              {[["csv", "CSV File"], ["pdf", "Print / PDF"]].map(([v, l]) => (
                <button key={v} onClick={() => setFormat(v)}
                  className={`flex-1 py-2 rounded-lg text-sm flex items-center justify-center gap-2 transition-colors border ${format === v ? "bg-blue-600 border-blue-600 text-white" : "bg-muted border-border text-muted-foreground hover:bg-accent"}`}>
                  {v === "csv" ? <FileText className="h-4 w-4" /> : <Download className="h-4 w-4" />}{l}
                </button>
              ))}
            </div>
          </div>

          {/* Summary */}
          <div className="bg-muted rounded-lg p-3 text-sm">
            <span className="text-muted-foreground">Records to export: </span>
            <span className="text-foreground font-semibold">{fetchingAll ? "…" : filtered.length}</span>
            <span className="text-muted-foreground ml-2">of {fetchingAll ? "loading all…" : activeRows.length} total</span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={exportData} disabled={fetchingAll || filtered.length === 0} className="bg-blue-600 hover:bg-blue-700">
              <Download className="h-4 w-4 mr-1" /> {fetchingAll ? "Loading all records…" : `Export ${filtered.length} Records`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}