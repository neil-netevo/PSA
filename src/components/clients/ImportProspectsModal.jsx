import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Upload, Loader2, CheckCircle2, AlertTriangle, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

const TEMPLATE_HEADERS = ["Company name", "Company number", "Address", "Town", "Postcode", "Website", "Phone", "Email", "Contact name",
  "Legal form", "SIC codes", "Segment", "Staff count", "Lead score", "Lead source"];
const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";

/** CSV import of sales prospects: check first (nothing saved), then import. */
export default function ImportProspectsModal({ onClose, onDone }) {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [check, setCheck] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  const pick = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name); setCheck(null); setResult(null); setError("");
    const text = await f.text();
    setCsv(text);
    run(text, true);
  };

  const run = async (text, dry) => {
    setBusy(dry ? "check" : "import"); setError("");
    try {
      const r = await base44.functions.invoke("prospects", { action: "import", csv: text, dry_run: dry });
      if (dry) setCheck(r.data); else { setResult(r.data); onDone?.(); }
    } catch (e) { setError(errOf(e)); }
    setBusy(null);
  };

  const template = () => {
    const blob = new Blob([TEMPLATE_HEADERS.join(",") + "\n" + "Example Accountants Ltd,01234567,1 High Street,Stafford,ST16 2AA,example.co.uk,01785 000000,info@example.co.uk,Jane Smith,Ltd,69201,Professional services,12,72,Outbound\n"], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "prospects-template.csv"; a.click();
  };

  const r = result || check;
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground">Import prospects</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
          <p className="text-muted-foreground">
            A CSV with a header row. Columns: {TEMPLATE_HEADERS.join(", ")} (also Address 2, County, Mobile, Current IT provider, Last trigger, Sales stage, Tags, Notes).
            Each row becomes a client with status <b>Prospect</b> at stage <b>Targeted</b>. Rows whose company number or email is already in the PSA (or earlier in the file) are skipped.
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 rounded-md border border-input px-3 py-2 cursor-pointer hover:bg-muted">
              <Upload className="h-4 w-4" /> {fileName || "Choose CSV file"}
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={pick} />
            </label>
            <Button variant="ghost" size="sm" onClick={template}><Download className="h-4 w-4 mr-1" /> Template</Button>
            {busy === "check" && <span className="text-muted-foreground flex items-center gap-1"><Loader2 className="h-4 w-4 animate-spin" /> Checking…</span>}
          </div>
          {error && <p className="text-red-600">{error}</p>}

          {r && (
            <div className="space-y-3">
              {result ? (
                <p className="flex items-center gap-2 text-green-700 font-medium"><CheckCircle2 className="h-4 w-4" /> Imported {result.created} prospect{result.created === 1 ? "" : "s"}.</p>
              ) : (
                <p className="font-medium text-foreground">{check.to_create} prospect{check.to_create === 1 ? "" : "s"} ready to import{check.skipped.length ? `, ${check.skipped.length} skipped` : ""}{check.errors.length ? `, ${check.errors.length} with errors` : ""}.</p>
              )}
              {r.unknown_headers?.length > 0 && <p className="text-amber-700 text-xs">Columns not used: {r.unknown_headers.join(", ")}</p>}
              {r.skipped?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-1">Skipped (already exist)</p>
                  <ul className="text-xs space-y-0.5 max-h-40 overflow-y-auto">{r.skipped.map(s => <li key={s.line}>Line {s.line}: {s.company} · {s.reason}</li>)}</ul>
                </div>
              )}
              {r.errors?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-red-700 mb-1">Not imported</p>
                  <ul className="text-xs space-y-0.5">{r.errors.map(s => <li key={s.line}>Line {s.line}: {s.reason}</li>)}</ul>
                </div>
              )}
              {r.warnings?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-amber-700 mb-1 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Imported with warnings</p>
                  <ul className="text-xs space-y-0.5 max-h-40 overflow-y-auto">{r.warnings.map(w => <li key={w.line}>Line {w.line}: {w.company} · {w.warnings.join("; ")}</li>)}</ul>
                </div>
              )}
              {!result && check.preview?.length > 0 && (
                <div className="overflow-x-auto">
                  <p className="text-xs font-semibold text-muted-foreground mb-1">First {check.preview.length}</p>
                  <table className="text-xs w-full">
                    <thead><tr className="text-left text-muted-foreground"><th className="pr-3">Company</th><th className="pr-3">No.</th><th className="pr-3">Postcode</th><th className="pr-3">Miles</th><th className="pr-3">Segment</th><th className="pr-3">Score</th><th>Email</th></tr></thead>
                    <tbody>{check.preview.map(p => (
                      <tr key={p.line} className="border-t border-border"><td className="pr-3 py-0.5">{p.company_name}</td><td className="pr-3">{p.company_number || ""}</td><td className="pr-3">{p.postcode || ""}</td><td className="pr-3">{p.distance_miles ?? ""}</td><td className="pr-3">{p.segment || ""}</td><td className="pr-3">{p.lead_score ?? ""}</td><td>{p.email || ""}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={onClose}>{result ? "Close" : "Cancel"}</Button>
          {!result && (
            <Button onClick={() => run(csv, false)} disabled={!check || !check.to_create || !!busy}>
              {busy === "import" ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Importing…</> : `Import ${check?.to_create || 0} prospects`}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
