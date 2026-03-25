import { useState } from "react";
import { X, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// columns: [{ key, label }]
// rows: all data rows
// clients: optional array for client lookup
export default function ExportModal({ title, columns, rows, clients = [], onClose }) {
  const today = new Date().toISOString().split("T")[0];
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState(today);
  const [clientFilter, setClientFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [format, setFormat] = useState("csv");

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || id || "-";

  // Detect date field
  const dateField = rows[0] ? (
    ["invoice_date", "quote_date", "created_date", "date"].find(f => rows[0][f] !== undefined)
  ) : null;
  const statusField = rows[0] ? (
    ["status"].find(f => rows[0][f] !== undefined)
  ) : null;
  const clientField = rows[0] ? (
    ["client_id"].find(f => rows[0][f] !== undefined)
  ) : null;

  const uniqueStatuses = statusField ? [...new Set(rows.map(r => r[statusField]).filter(Boolean))] : [];
  const uniqueClients = clientField ? [...new Set(rows.map(r => r[clientField]).filter(Boolean))] : [];

  const filtered = rows.filter(r => {
    if (dateField && dateFrom && r[dateField] < dateFrom) return false;
    if (dateField && dateTo && r[dateField] > dateTo) return false;
    if (clientFilter !== "All" && clientField && r[clientField] !== clientFilter) return false;
    if (statusFilter !== "All" && statusField && r[statusField] !== statusFilter) return false;
    return true;
  });

  const getValue = (row, col) => {
    const v = row[col.key];
    if (col.key === "client_id") return getClientName(v);
    if (typeof v === "number") return v.toFixed(2);
    return v ?? "";
  };

  const exportData = () => {
    if (format === "csv") {
      const headers = columns.map(c => c.label);
      const rowsData = filtered.map(r => columns.map(c => `"${String(getValue(r, c)).replace(/"/g, '""')}"`).join(","));
      const blob = new Blob([headers.join(",") + "\n" + rowsData.join("\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = `${title.toLowerCase().replace(/\s+/g, "_")}_export_${today}.csv`; a.click();
    } else {
      // Print/HTML export
      const w = window.open("", "_blank");
      w.document.write(`<html><head><title>${title} Export</title>
        <style>body{font-family:Arial,sans-serif;padding:30px;color:#333}h1{color:#1e40af;margin-bottom:5px}p{color:#666;margin:0 0 20px}table{width:100%;border-collapse:collapse;font-size:12px}th{background:#1e40af;color:white;padding:8px;text-align:left}td{padding:7px 8px;border-bottom:1px solid #e5e7eb}tr:nth-child(even){background:#f9fafb}.footer{margin-top:20px;font-size:11px;color:#9ca3af;text-align:right}</style>
      </head><body>
        <h1>${title} Export</h1>
        <p>Generated: ${new Date().toLocaleString()} &nbsp;|&nbsp; ${filtered.length} records</p>
        <table>
          <thead><tr>${columns.map(c => `<th>${c.label}</th>`).join("")}</tr></thead>
          <tbody>${filtered.map(r => `<tr>${columns.map(c => `<td>${getValue(r, c)}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
        <div class="footer">ClickIT ServiceDesk Pro</div>
      </body></html>`);
      w.document.close(); w.print();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-md">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2"><Download className="h-5 w-5 text-blue-400" /> Export {title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-5 space-y-4">
          {/* Date range */}
          {dateField && (
            <div>
              <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2">Date Range</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">From</label>
                  <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">To</label>
                  <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
              </div>
            </div>
          )}

          {/* Client filter */}
          {uniqueClients.length > 0 && (
            <div>
              <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2 block">Client</label>
              <select value={clientFilter} onChange={e => setClientFilter(e.target.value)} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                <option value="All">All Clients</option>
                {uniqueClients.map(id => <option key={id} value={id}>{getClientName(id)}</option>)}
              </select>
            </div>
          )}

          {/* Status filter */}
          {uniqueStatuses.length > 0 && (
            <div>
              <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2 block">Status</label>
              <div className="flex flex-wrap gap-2">
                {["All", ...uniqueStatuses].map(s => (
                  <button key={s} onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1 rounded-lg text-xs transition-colors ${statusFilter === s ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"}`}>{s}</button>
                ))}
              </div>
            </div>
          )}

          {/* Format */}
          <div>
            <label className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2 block">Format</label>
            <div className="flex gap-2">
              {[["csv", "CSV File"], ["pdf", "Print / PDF"]].map(([v, l]) => (
                <button key={v} onClick={() => setFormat(v)}
                  className={`flex-1 py-2 rounded-lg text-sm flex items-center justify-center gap-2 transition-colors border ${format === v ? "bg-blue-600 border-blue-600 text-white" : "bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700"}`}>
                  {v === "csv" ? <FileText className="h-4 w-4" /> : <Download className="h-4 w-4" />}{l}
                </button>
              ))}
            </div>
          </div>

          {/* Summary */}
          <div className="bg-slate-800 rounded-lg p-3 text-sm">
            <span className="text-slate-400">Records to export: </span>
            <span className="text-white font-semibold">{filtered.length}</span>
            <span className="text-slate-500 ml-2">of {rows.length} total</span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
            <Button onClick={exportData} disabled={filtered.length === 0} className="bg-blue-600 hover:bg-blue-700">
              <Download className="h-4 w-4 mr-1" /> Export {filtered.length} Records
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}