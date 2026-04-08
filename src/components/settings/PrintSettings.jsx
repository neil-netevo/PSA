import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Printer, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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

const PAPER_SIZES = ["A4", "A5", "Letter", "4x6 Label", "62mm Label", "80mm Receipt", "Custom"];
const ORIENTATIONS = ["Portrait", "Landscape"];

export default function PrintSettings() {
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "print_defaults" }).then(rows => {
      const map = {};
      rows.forEach(r => {
        try { map[r.key] = JSON.parse(r.value); } catch (_) { map[r.key] = {}; }
      });
      setSettings(map);
      setLoading(false);
    });
  }, []);

  const update = (key, field, value) => {
    setSettings(prev => ({ ...prev, [key]: { ...(prev[key] || {}), [field]: value } }));
  };

  const save = async () => {
    setSaving(true);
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

  if (loading) return <div className="flex justify-center py-8"><div className="h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Default Print Settings</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Configure default printer, paper size and orientation for each document type.</p>
        </div>
        <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white gap-2">
          <Save className="h-4 w-4" />
          {saved ? "Saved!" : saving ? "Saving..." : "Save All"}
        </Button>
      </div>

      <div className="space-y-3">
        {PRINT_JOBS.map(job => {
          const cfg = settings[job.key] || {};
          return (
            <div key={job.key} className="bg-card border border-border rounded-xl p-4">
              <div className="flex items-start gap-3 mb-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Printer className="h-4 w-4 text-blue-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">{job.label}</p>
                  <p className="text-xs text-muted-foreground">{job.description}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-11">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Printer Name</label>
                  <Input
                    value={cfg.printer_name || ""}
                    onChange={e => update(job.key, "printer_name", e.target.value)}
                    placeholder="e.g. HP LaserJet 401"
                    className="text-sm"
                  />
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