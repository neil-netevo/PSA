import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { X, Upload, CheckCircle2, AlertCircle, Loader2, Download, Database } from "lucide-react";
import { Button } from "@/components/ui/button";

// Schema-driven generic CSV import.
// Props:
//   entityName: e.g. "Vendor"  (must match base44.entities[entityName])
//   onClose, onDone
// Reads the live entity schema, auto-maps CSV headers to schema fields,
// coerces values to the declared types, and upserts by id.
const BUILTINS = new Set(["id", "created_date", "updated_date", "created_by_id"]);

function parseCSV(text) {
  const rows = [];
  let cur = "", inQ = false, fields = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (ch === '"') { if (inQ && next === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (ch === ',' && !inQ) { fields.push(cur); cur = ""; }
    else if ((ch === '\n' || (ch === '\r' && next === '\n')) && !inQ) { if (ch === '\r') i++; fields.push(cur); rows.push(fields); fields = []; cur = ""; }
    else if (ch === '\r' && !inQ) { /* skip */ }
    else cur += ch;
  }
  if (cur || fields.length) { fields.push(cur); if (fields.some(f => f.trim())) rows.push(fields); }
  return rows;
}

const norm = (s) => String(s || "").toLowerCase().replace(/[\s_\-]+/g, "");

function coerce(val, prop) {
  if (val === "" || val == null) return null;
  if (!prop) return val;
  const t = Array.isArray(prop.type) ? prop.type[0] : prop.type;
  switch (t) {
    case "number": { const n = parseFloat(val); return isNaN(n) ? null : n; }
    case "boolean": { const s = String(val).toLowerCase(); return ["true", "1", "yes", "y"].includes(s) ? true : ["false", "0", "no", "n"].includes(s) ? false : null; }
    case "array":
    case "object": {
      if (typeof val === "object") return val;
      try { return JSON.parse(val); } catch { return t === "array" ? String(val).split("|").map(x => x).filter(Boolean) : val; }
    }
    default: return val;
  }
}

export default function ImportEntityModal({ entityName, onClose, onDone }) {
  const entity = base44.entities[entityName];
  const [schema, setSchema] = useState(null);
  const [schemaLoading, setSchemaLoading] = useState(true);
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [mapping, setMapping] = useState({}); // schemaField -> csvHeader | ""
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const fileRef = useRef();

  useEffect(() => {
    entity.schema().then(s => {
      setSchema(s);
      // default mapping: empty
      const m = {};
      Object.keys(s.properties || {}).forEach(f => { m[f] = ""; });
      setMapping(m);
    }).catch(e => setError(e.message)).finally(() => setSchemaLoading(false));
  }, [entityName]);

  const schemaFields = schema ? Object.entries(schema.properties || {}).filter(([k]) => !BUILTINS.has(k)) : [];
  const requiredFields = (schema?.required || []).filter(f => !BUILTINS.has(f));

  // Auto-map on file load: match csv header to schema field name or title
  const autoMap = (csvHeaders) => {
    const m = { ...mapping };
    const byNorm = {};
    schemaFields.forEach(([f, prop]) => {
      byNorm[norm(f)] = f;
      if (prop?.title) byNorm[norm(prop.title)] = f;
    });
    csvHeaders.forEach(h => {
      const target = byNorm[norm(h)];
      if (target && !m[target]) m[target] = h;
    });
    // also map id if present
    if (csvHeaders.includes("id")) m.id = "id";
    setMapping(m);
  };

  const handleFile = (e) => {
    const file = e.target.files[0]; if (!file) return;
    setError(null); setResult(null); setRows([]); setHeaders([]);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const all = parseCSV(ev.target.result);
      if (!all.length) { setError("Empty file"); return; }
      const hs = all[0].map(h => h.trim());
      setHeaders(hs);
      const data = all.slice(1).filter(vals => vals.some(v => v && v.trim()));
      setRows(data);
      autoMap(hs);
    };
    reader.readAsText(file);
  };

  const downloadSample = () => {
    if (!schema) return;
    const cols = ["id", ...schemaFields.map(([f]) => f)];
    const blob = new Blob([cols.join(",") + "\n" + cols.map(() => "").join(",")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${entityName}_import_sample.csv`; a.click();
  };

  const mappedFields = schemaFields.filter(([f]) => mapping[f]);
  const missingRequired = requiredFields.filter(f => !mapping[f]);

  const doImport = async () => {
    if (missingRequired.length) { setError(`Required fields not mapped: ${missingRequired.join(", ")}`); return; }
    setImporting(true); setError(null); setResult(null);
    const toCreate = [];
    const toUpdate = [];
    const colIdx = (h) => headers.indexOf(h);
    for (const vals of rows) {
      const obj = {};
      for (const [f, prop] of schemaFields) {
        const h = mapping[f];
        if (!h) continue;
        const idx = colIdx(h);
        if (idx < 0) continue;
        const raw = vals[idx] ?? "";
        const v = coerce(raw, prop);
        if (v !== null) obj[f] = v;
      }
      // id (optional, for updates)
      const idIdx = colIdx(mapping.id || "id");
      const id = idIdx >= 0 ? vals[idIdx]?.trim() : "";
      if (id) toUpdate.push({ id, ...obj });
      else toCreate.push(obj);
    }

    let created = 0, updated = 0, failed = 0;
    const errors = [];
    const total = toCreate.length + toUpdate.length;
    setProgress({ current: 0, total });

    // Updates in batches of 100
    for (let i = 0; i < toUpdate.length; i += 100) {
      const batch = toUpdate.slice(i, i + 100);
      try {
        await entity.bulkUpdate(batch);
        updated += batch.length;
      } catch (e) { errors.push(`Update batch: ${e.message}`); failed += batch.length; }
      setProgress({ current: Math.min(i + 100, toUpdate.length) + toCreate.length, total });
    }
    // Creates in batches of 100
    for (let i = 0; i < toCreate.length; i += 100) {
      const batch = toCreate.slice(i, i + 100);
      try {
        await entity.bulkCreate(batch);
        created += batch.length;
      } catch (e) { errors.push(`Create batch: ${e.message}`); failed += batch.length; }
      setProgress({ current: toUpdate.length + Math.min(i + 100, toCreate.length), total });
    }

    setResult({ created, updated, failed, errors: errors.slice(0, 10) });
    setImporting(false);
    if (onDone && failed === 0) setTimeout(() => onDone(), 600);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl shadow-xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Upload className="h-5 w-5 text-blue-500" /> Import {entityName}
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {schemaLoading ? (
            <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : error && !rows.length ? (
            <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
              <AlertCircle className="h-4 w-4" /> {error}
            </div>
          ) : result ? (
            <div className="text-center py-6 space-y-2">
              <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto" />
              <p className="text-foreground font-semibold text-lg">Import complete</p>
              <p className="text-sm text-muted-foreground">{result.created} created · {result.updated} updated{result.failed ? ` · ${result.failed} failed` : ""}</p>
              {result.errors?.length > 0 && (
                <div className="text-xs text-destructive text-left bg-destructive/10 rounded-lg p-2 max-h-32 overflow-y-auto">
                  {result.errors.map((e, i) => <p key={i}>{e}</p>)}
                </div>
              )}
              <Button className="mt-2" onClick={onClose}>Done</Button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Database className="h-3.5 w-3.5" />
                Schema-driven: columns are mapped to the live <strong className="text-foreground">{entityName}</strong> schema fields. Fields not in the schema are ignored.
              </div>

              <div className="border-2 border-dashed border-border rounded-xl p-6 text-center cursor-pointer hover:border-primary transition-colors" onClick={() => fileRef.current?.click()}>
                <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleFile} />
                <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-foreground">{fileName || "Click to select CSV file"}</p>
                {fileName && <p className="text-xs text-muted-foreground mt-1">{rows.length} rows · {headers.length} columns</p>}
              </div>

              <button onClick={downloadSample} className="text-xs text-primary hover:underline flex items-center gap-1">
                <Download className="h-3 w-3" /> Download schema template (all fields)
              </button>

              {rows.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-foreground">Field Mapping ({mappedFields.length}/{schemaFields.length})</p>
                  <p className="text-xs text-muted-foreground">Auto-matched from CSV headers. Adjust any mismatched column.</p>
                  <div className="border border-border rounded-lg max-h-64 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 sticky top-0">
                        <tr className="border-b border-border">
                          <th className="px-3 py-2 text-left text-muted-foreground">Schema Field</th>
                          <th className="px-3 py-2 text-left text-muted-foreground">CSV Column</th>
                          <th className="px-3 py-2 text-left text-muted-foreground">Type</th>
                        </tr>
                      </thead>
                      <tbody>
                        {schemaFields.map(([f, prop]) => {
                          const req = requiredFields.includes(f);
                          return (
                            <tr key={f} className="border-b border-border/50">
                              <td className="px-3 py-1.5 text-foreground font-medium">
                                {f}{req && <span className="text-destructive ml-0.5">*</span>}
                              </td>
                              <td className="px-3 py-1.5">
                                <select value={mapping[f] || ""} onChange={e => setMapping(m => ({ ...m, [f]: e.target.value }))}
                                  className="w-full bg-background border border-input rounded px-2 py-1 text-xs">
                                  <option value="">— skip —</option>
                                  {headers.map(h => <option key={h} value={h}>{h}</option>)}
                                </select>
                              </td>
                              <td className="px-3 py-1.5 text-muted-foreground">{Array.isArray(prop?.type) ? prop.type[0] : prop?.type}{prop?.enum ? " (enum)" : ""}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {missingRequired.length > 0 && (
                    <p className="text-xs text-destructive">Required fields unmapped: {missingRequired.join(", ")}</p>
                  )}
                </div>
              )}

              {importing && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Importing…</span>
                    <span>{progress.current} / {progress.total}</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div className="bg-primary h-2 rounded-full transition-all" style={{ width: `${progress.total ? Math.round(progress.current / progress.total * 100) : 0}%` }} />
                  </div>
                </div>
              )}

              {error && (
                <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
                  <AlertCircle className="h-4 w-4" /> {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" onClick={onClose}>Cancel</Button>
                <Button onClick={doImport} disabled={!rows.length || importing || missingRequired.length > 0} className="bg-primary hover:bg-primary/90">
                  {importing ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Importing…</> : `Import ${rows.length || ""} Records`}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}