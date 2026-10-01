import { useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { X, Upload, CheckCircle2, AlertCircle, Loader2, FileJson } from "lucide-react";
import { Button } from "@/components/ui/button";

const BUILTINS = new Set(["id", "created_date", "updated_date", "created_by_id"]);

// Imports a settings bundle JSON (produced by SettingsExport) back into the app.
// Each entity's records are upserted by id: update if id present, else create.
export default function ImportSettingsModal({ onClose, onDone }) {
  const [bundle, setBundle] = useState(null);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("upsert"); // upsert | create_only
  const fileRef = useRef();

  const handleFile = (e) => {
    const file = e.target.files[0]; if (!file) return;
    setError(null); setResult(null); setBundle(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed.entities || typeof parsed.entities !== "object") {
          setError("Not a valid settings bundle (missing 'entities').");
          return;
        }
        setBundle(parsed);
      } catch (err) {
        setError("Could not parse JSON: " + err.message);
      }
    };
    reader.readAsText(file);
  };

  const entityNames = bundle ? Object.keys(bundle.entities) : [];
  const totalRecords = bundle ? Object.values(bundle.entities).reduce((a, r) => a + (Array.isArray(r) ? r.length : 0), 0) : 0;

  const doImport = async () => {
    if (!bundle) return;
    setImporting(true); setError(null); setResult(null);
    const summary = {};
    let done = 0;
    setProgress({ current: 0, total: totalRecords, label: "Starting…" });

    try {
      for (const entityName of entityNames) {
        const records = bundle.entities[entityName] || [];
        if (!records.length) { summary[entityName] = { created: 0, updated: 0, failed: 0 }; continue; }
        const entity = base44.entities[entityName];
        if (!entity) { summary[entityName] = { created: 0, updated: 0, failed: records.length, error: "entity not found" }; continue; }

        const toCreate = [];
        const toUpdate = [];
        for (const r of records) {
          const { id, created_date, updated_date, created_by_id, ...fields } = r;
          // clean nulls/empties
          const clean = {};
          for (const [k, v] of Object.entries(fields)) { if (v !== "" && v != null) clean[k] = v; }
          if (id && mode === "upsert") toUpdate.push({ id, ...clean });
          else toCreate.push(clean);
        }

        let created = 0, updated = 0, failed = 0;
        const errs = [];
        for (let i = 0; i < toUpdate.length; i += 100) {
          const batch = toUpdate.slice(i, i + 100);
          try { await entity.bulkUpdate(batch); updated += batch.length; }
          catch (e) { errs.push(`${entityName} update: ${e.message}`); failed += batch.length; }
          done += batch.length; setProgress({ current: done, total: totalRecords, label: entityName });
        }
        for (let i = 0; i < toCreate.length; i += 100) {
          const batch = toCreate.slice(i, i + 100);
          try { await entity.bulkCreate(batch); created += batch.length; }
          catch (e) { errs.push(`${entityName} create: ${e.message}`); failed += batch.length; }
          done += batch.length; setProgress({ current: done, total: totalRecords, label: entityName });
        }
        summary[entityName] = { created, updated, failed, errors: errs.slice(0, 3) };
      }

      const totals = Object.values(summary).reduce((a, s) => ({
        created: a.created + s.created, updated: a.updated + s.updated, failed: a.failed + s.failed,
      }), { created: 0, updated: 0, failed: 0 });
      setResult({ totals, summary });
      if (onDone && totals.failed === 0) setTimeout(() => onDone(), 800);
    } catch (e) {
      setError(e.message);
    }
    setImporting(false);
    setProgress(null);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" /> Import Settings
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {result ? (
            <div className="space-y-3">
              <div className="text-center">
                <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto mb-2" />
                <p className="text-foreground font-semibold text-lg">Import complete</p>
                <p className="text-sm text-muted-foreground">{result.totals.created} created · {result.totals.updated} updated{result.totals.failed ? ` · ${result.totals.failed} failed` : ""}</p>
              </div>
              <div className="border border-border rounded-lg max-h-56 overflow-y-auto text-xs">
                <table className="w-full">
                  <thead className="bg-muted/50 sticky top-0"><tr className="border-b border-border">
                    <th className="px-3 py-2 text-left text-muted-foreground">Entity</th>
                    <th className="px-3 py-2 text-right text-muted-foreground">Created</th>
                    <th className="px-3 py-2 text-right text-muted-foreground">Updated</th>
                    <th className="px-3 py-2 text-right text-muted-foreground">Failed</th>
                  </tr></thead>
                  <tbody>
                    {Object.entries(result.summary).map(([name, s]) => (
                      <tr key={name} className="border-b border-border/50">
                        <td className="px-3 py-1.5 text-foreground">{name}</td>
                        <td className="px-3 py-1.5 text-right text-green-600">{s.created}</td>
                        <td className="px-3 py-1.5 text-right text-blue-600">{s.updated}</td>
                        <td className="px-3 py-1.5 text-right text-destructive">{s.failed || ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Upload a settings bundle JSON file (exported from the Export Settings tab). Records are matched to the live schema by entity name and upserted by id.</p>

              <div className="border-2 border-dashed border-border rounded-xl p-6 text-center cursor-pointer hover:border-primary transition-colors" onClick={() => fileRef.current?.click()}>
                <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleFile} />
                <FileJson className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-foreground">{fileName || "Click to select settings bundle (.json)"}</p>
              </div>

              {bundle && (
                <>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1 block">Import Mode</label>
                    <div className="flex gap-2">
                      <button onClick={() => setMode("upsert")} className={`flex-1 py-2 rounded-lg text-sm border ${mode === "upsert" ? "bg-primary text-white border-primary" : "bg-card border-border text-muted-foreground"}`}>Update existing + create new</button>
                      <button onClick={() => setMode("create_only")} className={`flex-1 py-2 rounded-lg text-sm border ${mode === "create_only" ? "bg-primary text-white border-primary" : "bg-card border-border text-muted-foreground"}`}>Create new only</button>
                    </div>
                  </div>
                  <div className="border border-border rounded-lg p-3 text-xs space-y-1 max-h-40 overflow-y-auto">
                    <p className="font-semibold text-foreground">{entityNames.length} entities · {totalRecords} records</p>
                    {entityNames.map(n => (
                      <div key={n} className="flex justify-between text-muted-foreground">
                        <span>{n}</span><span>{bundle.entities[n].length} records</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {importing && progress && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Importing {progress.label}…</span>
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
                <Button onClick={doImport} disabled={!bundle || importing} className="bg-primary hover:bg-primary/90">
                  {importing ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Importing…</> : `Import ${totalRecords || ""} Records`}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}