import { useState, useRef } from "react";
import { X, Upload, CheckCircle2, AlertCircle, Loader2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

// fieldMap: { csvHeader: entityField } — used to map CSV columns to entity fields
// requiredFields: array of entity field names that must be present
// onImport(rows): called with array of mapped objects to create
export default function ImportCSVModal({ title, fieldMap, requiredFields = [], sampleRow, onImport, onClose }) {
  const [rows, setRows] = useState(null);
  const [errors, setErrors] = useState([]);
  const [importing, setImporting] = useState(false);
  const [done, setDone] = useState(false);
  const [importCount, setImportCount] = useState(0);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [fileKey, setFileKey] = useState(0);
  const [resumeFrom, setResumeFrom] = useState(2400);
  const fileRef = useRef();

  const downloadSample = () => {
    const headers = Object.keys(fieldMap);
    const sample = sampleRow ? [Object.keys(fieldMap).map(h => sampleRow[fieldMap[h]] ?? "").join(",")] : [];
    const blob = new Blob([headers.join(",") + (sample.length ? "\n" + sample.join("\n") : "")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "sample_import.csv"; a.click();
  };

  const parseCSV = (text) => {
    const rows = [];
    let current = "";
    let inQuotes = false;
    let fields = [];

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (ch === '"') {
        if (inQuotes && next === '"') { current += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        fields.push(current.trim()); current = "";
      } else if ((ch === '\n' || (ch === '\r' && next === '\n')) && !inQuotes) {
        if (ch === '\r') i++;
        fields.push(current.trim());
        rows.push(fields);
        fields = []; current = "";
      } else if (ch === '\r' && !inQuotes) {
        // skip bare \r
      } else {
        current += ch;
      }
    }
    // push last field/row
    if (current || fields.length) {
      fields.push(current.trim());
      if (fields.some(f => f)) rows.push(fields);
    }
    return rows;
  };

  const handleFile = (e) => {
    const file = e.target.files[0]; if (!file) return;
    // Reset all previous state before parsing new file
    setRows(null);
    setErrors([]);
    setDone(false);
    setImportCount(0);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target.result;
      const allRows = parseCSV(text);
      if (!allRows.length) { setErrors(["Empty file"]); return; }
      const headers = allRows[0];
      const errs = [];
      const parsed = allRows.slice(1).filter(values => values.some(v => v)).map((values, idx) => {
        const obj = {};
        headers.forEach((h, i) => {
          const entityField = fieldMap[h.trim()];
          if (entityField) obj[entityField] = values[i] || "";
        });
        requiredFields.forEach(f => {
          if (!obj[f]) errs.push(`Row ${idx + 2}: missing required field "${f}"`);
        });
        return obj;
      });
      setErrors(errs);
      setRows(parsed);
      // Force input to remount so same file can be re-selected next time
      setFileKey(k => k + 1);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!rows || errors.length > 0) return;
    const startIdx = Math.max(0, (resumeFrom || 1) - 1);
    const rowsToImport = rows.slice(startIdx);
    setImporting(true);
    setProgress({ current: 0, total: rowsToImport.length });
    await onImport(rowsToImport, (current, total) => setProgress({ current, total }));
    setImportCount(rows.length);
    setImporting(false);
    setDone(true);
    // Reset file input so the same file can be re-selected
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-lg">
        <div className="flex items-center justify-between p-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2"><Upload className="h-5 w-5 text-blue-400" /> Import {title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="p-5 space-y-4">
          {done ? (
            <div className="text-center py-6">
              <CheckCircle2 className="h-12 w-12 text-green-400 mx-auto mb-3" />
              <p className="text-white font-semibold text-lg">{importCount} records imported!</p>
              <Button className="mt-4 bg-blue-600 hover:bg-blue-700" onClick={onClose}>Done</Button>
            </div>
          ) : (
            <>
              <div>
                <p className="text-sm text-slate-400 mb-3">Upload a CSV file with the following columns:</p>
                <div className="bg-slate-800 rounded-lg p-3 flex flex-wrap gap-2 mb-3">
                  {(() => {
                    const seen = new Set();
                    return Object.entries(fieldMap)
                      .filter(([, v]) => { if (seen.has(v)) return false; seen.add(v); return true; })
                      .map(([h, v]) => (
                        <span key={h} className={`px-2 py-0.5 rounded text-xs font-mono ${requiredFields.includes(v) ? "bg-blue-600/30 text-blue-300 border border-blue-600/50" : "bg-slate-700 text-slate-300"}`}>{h}</span>
                      ));
                  })()}
                </div>
                <button onClick={downloadSample} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1">
                  <Download className="h-3 w-3" /> Download sample CSV
                </button>
              </div>

              <div
                className="border-2 border-dashed border-slate-700 rounded-xl p-6 text-center cursor-pointer hover:border-blue-500 transition-colors"
                onClick={() => fileRef.current?.click()}
              >
                <input key={fileKey} ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleFile} />
                <Upload className="h-8 w-8 text-slate-500 mx-auto mb-2" />
                <p className="text-sm text-slate-400">Click to select CSV file</p>
              </div>

              {rows && (
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <p className="text-sm text-slate-300 font-medium">{rows.length} rows parsed</p>
                    <div className="flex items-center gap-2 ml-auto">
                      <label className="text-xs text-slate-400">Start from row:</label>
                      <input type="number" min={1} max={rows.length} value={resumeFrom} onChange={e => setResumeFrom(parseInt(e.target.value) || 1)}
                        className="w-20 px-2 py-1 text-xs bg-slate-700 border border-slate-600 rounded text-white" />
                    </div>
                  </div>
                  {errors.length > 0 && (
                    <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 mb-3 max-h-32 overflow-y-auto">
                      {errors.map((e, i) => (
                        <p key={i} className="text-xs text-red-400 flex items-start gap-1"><AlertCircle className="h-3 w-3 mt-0.5 flex-shrink-0" />{e}</p>
                      ))}
                    </div>
                  )}
                  <div className="bg-slate-800 rounded-lg overflow-hidden max-h-40 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead><tr className="border-b border-slate-700">{Object.values(fieldMap).map(f => <th key={f} className="px-3 py-2 text-left text-slate-400">{f}</th>)}</tr></thead>
                      <tbody>{rows.slice(0, 5).map((r, i) => (
                        <tr key={i} className="border-b border-slate-700/50">{Object.values(fieldMap).map(f => <td key={f} className="px-3 py-1.5 text-slate-300">{r[f] || ""}</td>)}</tr>
                      ))}</tbody>
                    </table>
                    {rows.length > 5 && <p className="text-xs text-slate-500 px-3 py-2">...and {rows.length - 5} more rows</p>}
                  </div>
                </div>
              )}

              {importing && progress.total > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Creating &amp; updating records (no duplicates)...</span>
                    <span>{progress.current} / {progress.total} ({Math.round(progress.current / progress.total * 100)}%)</span>
                  </div>
                  <div className="w-full bg-slate-700 rounded-full h-2">
                    <div className="bg-blue-500 h-2 rounded-full transition-all duration-300" style={{ width: `${Math.round(progress.current / progress.total * 100)}%` }} />
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={onClose} className="border-slate-700 text-slate-300">Cancel</Button>
                <Button onClick={handleImport} disabled={!rows || errors.length > 0 || importing} className="bg-blue-600 hover:bg-blue-700">
                  {importing ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Importing {progress.current}/{progress.total}...</> : `Import ${rows ? rows.slice(Math.max(0,(resumeFrom||1)-1)).length : ""} Records${resumeFrom > 1 ? ` (from row ${resumeFrom})` : ""}`}
              </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}