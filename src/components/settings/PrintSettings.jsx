import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { moduleOn } from "@/lib/modules";
import { Printer, Save, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import TillModeSettings from "./TillModeSettings";

const PRINT_JOBS = [
  { key: "labels", label: "Device / Repair Labels", description: "Printed on check-in or from ticket" },
  { key: "invoices", label: "Invoices", description: "Customer invoice documents" },
  { key: "quotes", label: "Quotes", description: "Customer quote documents" },
  { key: "receipts", label: "Receipts / EPOS", description: "POS till receipts" },
  { key: "reports", label: "Reports", description: "System & management reports" },
  { key: "diagnosis", label: "Diagnosis Reports", description: "Device diagnostic printouts" },
  { key: "contracts", label: "Contracts", description: "Contract & agreement documents" },
  { key: "delivery_notes", label: "Delivery Notes", description: "Delivery / packing slips" },
];

const PAPER_SIZES = ["A4", "A5", "Letter", "DYMO 30334 (57 x 32mm)", "4x6 Label", "62mm Label", "80mm Receipt", "Custom"];
const ORIENTATIONS = ["Portrait", "Landscape"];

export default function PrintSettings() {
  const [settings, setSettings] = useState({});
  const [printers, setPrinters] = useState([]);
  const [newPrinter, setNewPrinter] = useState("");
  const [printersSettingId, setPrintersSettingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isTill, setIsTill] = useState(false);

  useEffect(() => {
    Promise.all([
      base44.entities.AppSetting.filter({ category: "print_defaults" }),
      base44.entities.AppSetting.filter({ key: "till_mode", category: "printer_config" })
    ]).then(([rows, tillRows]) => {
      const printerRow = rows.find(r => r.key === "__printer_list");
      if (printerRow) {
        setPrintersSettingId(printerRow.id);
        try { setPrinters(JSON.parse(printerRow.value) || []); } catch (_) {}
      }
      const map = {};
      rows.filter(r => r.key !== "__printer_list").forEach(r => {
        try { map[r.key] = JSON.parse(r.value); } catch (_) { map[r.key] = {}; }
      });
      setSettings(map);
      setIsTill(moduleOn("till_mode") && tillRows.length > 0 && tillRows[0].value === "true");
      setLoading(false);
    });
  }, []);

  const update = (key, field, value) => {
    setSettings(prev => ({ ...prev, [key]: { ...(prev[key] || {}), [field]: value } }));
  };

  const addPrinter = () => {
    const name = newPrinter.trim();
    if (!name || printers.includes(name)) return;
    setPrinters(prev => [...prev, name]);
    setNewPrinter("");
  };

  const removePrinter = (name) => {
    setPrinters(prev => prev.filter(p => p !== name));
  };

  const save = async () => {
    setSaving(true);
    const printerVal = JSON.stringify(printers);
    if (printersSettingId) {
      await base44.entities.AppSetting.update(printersSettingId, { value: printerVal });
    } else {
      const r = await base44.entities.AppSetting.create({ key: "__printer_list", category: "print_defaults", value: printerVal });
      setPrintersSettingId(r.id);
    }
    for (const job of PRINT_JOBS) {
      const val = JSON.stringify(settings[job.key] || {});
      const existing = await base44.entities.AppSetting.filter({ key: job.key, category: "print_defaults" });
      if (existing[0]) {
        await base44.entities.AppSetting.update(existing[0].id, { value: val });
      } else {
        await base44.entities.AppSetting.create({ key: job.key, category: "print_defaults", value: val });
      }
    }
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  if (loading) return <div className="flex justify-center py-8"><div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <TillModeSettings />
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Default Print Settings</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Configure default printer, paper size and orientation for each document type.</p>
        </div>
        <Button onClick={save} disabled={saving} className="bg-primary hover:bg-primary/90 gap-2">
          <Save className="h-4 w-4" />
          {saved ? "Saved!" : saving ? "Saving..." : "Save All"}
        </Button>
      </div>

      {/* Printer List Manager */}
      <div className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
            <Printer className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">Available Printers</h3>
          </div>
        <p className="text-xs text-muted-foreground mb-1">Add your local and network printer names here — <strong>use the exact printer name</strong> as it appears in your OS (Windows: Devices & Printers, Mac: System Preferences → Printers). When printing, the browser print dialog will open pre-targeted to that printer.</p>
        <p className="text-xs text-muted-foreground mb-3">Paper size and orientation are applied automatically via CSS.</p>
        <div className="flex gap-2 mb-3">
          <input
            value={newPrinter}
            onChange={e => setNewPrinter(e.target.value)}
            onKeyDown={e => e.key === "Enter" && addPrinter()}
            placeholder="e.g. HP LaserJet 401dn"
            className="flex-1 rounded-md border border-input bg-background text-sm px-3 py-2 focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <Button variant="outline" size="sm" onClick={addPrinter} className="gap-1">
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
        {printers.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {printers.map(p => (
              <div key={p} className="flex items-center gap-1.5 bg-muted rounded-lg px-3 py-1.5 text-sm">
                <Printer className="h-3.5 w-3.5 text-muted-foreground" />
                <span>{p}</span>
                <button onClick={() => removePrinter(p)} className="text-muted-foreground hover:text-red-500 ml-1">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">No printers added yet.</p>
        )}
      </div>

      {/* Per-document settings */}
      <div className="space-y-3">
        {PRINT_JOBS.map(job => {
          // Hide receipts and labels if Till Mode is disabled
          if (!isTill && job.key === "receipts") return null;
          
          let cfg = settings[job.key] || {};
          
          // Set defaults for till printers when Till Mode is enabled
          if (isTill) {
            if (job.key === "receipts" && !cfg.printer_name) {
              cfg = { ...cfg, printer_name: "Epson TM-88V Receipt", paper_size: "80mm Receipt", orientation: "Portrait", copies: 1 };
            }
            if (job.key === "labels" && !cfg.printer_name) {
              cfg = { ...cfg, printer_name: "DYMO LabelWriter 450", paper_size: "DYMO 30334 (57 x 32mm)", orientation: "Portrait", copies: 1 };
            }
          }
          
          return (
            <div key={job.key} className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-start gap-3 mb-3">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Printer className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">{job.label}</p>
                  <p className="text-xs text-muted-foreground">{job.description}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-11">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Printer</label>
                  <select
                    value={cfg.printer_name || ""}
                    onChange={e => update(job.key, "printer_name", e.target.value)}
                    className="w-full rounded-md border border-input bg-background text-sm px-3 py-2"
                  >
                    <option value="">— Use system default —</option>
                    {printers.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Paper Size</label>
                  <select
                    value={cfg.paper_size || "A4"}
                    onChange={e => update(job.key, "paper_size", e.target.value)}
                    className="w-full rounded-md border border-input bg-background text-sm px-3 py-2"
                  >
                    {PAPER_SIZES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Orientation</label>
                  <select
                    value={cfg.orientation || "Portrait"}
                    onChange={e => update(job.key, "orientation", e.target.value)}
                    className="w-full rounded-md border border-input bg-background text-sm px-3 py-2"
                  >
                    {ORIENTATIONS.map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-muted-foreground mb-1 block">Copies</label>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={cfg.copies || 1}
                    onChange={e => update(job.key, "copies", parseInt(e.target.value) || 1)}
                    className="text-sm w-24"
                  />
                </div>
                {job.key === "labels" && <DirectLabelPrinter cfg={cfg} onChange={v => update("labels", "direct_printer_uri", v)} />}
                <div className="flex items-end">
                  <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfg.auto_print || false}
                      onChange={e => update(job.key, "auto_print", e.target.checked)}
                      className="rounded"
                    />
                    Auto-print on create
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
// Labels can go straight to a shared label printer (CUPS/IPP) from the server,
// skipping the browser print window.
function DirectLabelPrinter({ cfg, onChange }) {
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState(null);
  const uri = cfg.direct_printer_uri || "";
  const test = async () => {
    setTesting(true); setMsg(null);
    try {
      const r = await base44.functions.invoke("labelPrint", { action: "test", printer_uri: uri });
      setMsg(r.data?.success ? { ok: true, text: `Test label sent${r.data.job_id ? ` (job ${r.data.job_id})` : ""}.` } : { ok: false, text: r.data?.error || "No reply" });
    } catch (e) {
      setMsg({ ok: false, text: e?.response?.data?.error || e.message });
    } finally { setTesting(false); }
  };
  return (
    <div className="sm:col-span-3 border-t border-border pt-3">
      <label className="text-xs text-muted-foreground mb-1 block">Print directly to (skips the browser print window)</label>
      <div className="flex flex-col sm:flex-row gap-2">
        <Input
          value={uri}
          onChange={e => onChange(e.target.value.trim())}
          placeholder="ipp://100.68.14.93:631/printers/DYMO-LabelWriter-450"
          className="text-sm flex-1 font-mono"
        />
        <Button variant="outline" size="sm" onClick={test} disabled={!uri || testing}>
          {testing ? "Sending…" : "Send test label"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground mt-1">Ticket labels are built as a 2¼ × 1¼ in (DYMO 30334) label and sent straight to this printer. Leave blank to use the browser print window. Remember to Save All.</p>
      {msg && <p className={`text-xs mt-1 ${msg.ok ? "text-green-600" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}
