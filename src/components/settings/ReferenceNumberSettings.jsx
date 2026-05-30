import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, Hash } from "lucide-react";

const COUNTERS = [
  { key: "ticket_counter", label: "Ticket Number", prefix: "", description: "Next ticket number to be issued (e.g. 24001)" },
  { key: "invoice_counter", label: "Invoice Number (shared)", prefix: "INV", description: "Shared invoice counter used by ALL sources — Tickets, EPOS, Manual, Recurring, etc. Next invoice will be INV001, INV002, etc." },
  { key: "receipt_counter", label: "EPOS Receipt/Sale Number", prefix: "EPOS", description: "Internal EPOS sale reference only (e.g. EPOS000001). This is separate from the invoice number — EPOS invoices use the shared Invoice Number counter above." },
  { key: "parts_order_counter", label: "Parts Order Number", prefix: "PO", description: "Parts order reference number (e.g. PO00121, PO00122). Used for supplier parts ordering." },
];

export default function ReferenceNumberSettings() {
  const [records, setRecords] = useState({});
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const load = async () => {
      const settings = await base44.entities.AppSetting.list();
      const map = {};
      const vals = {};
      for (const c of COUNTERS) {
        const rec = settings.find(s => s.key === c.key);
        map[c.key] = rec || null;
        vals[c.key] = rec ? parseInt(rec.value) || 0 : "";
      }
      setRecords(map);
      setValues(vals);
    };
    load();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    for (const c of COUNTERS) {
      const newVal = String(parseInt(values[c.key]) || 0);
      if (records[c.key]) {
        await base44.entities.AppSetting.update(records[c.key].id, { value: newVal });
      } else {
        const rec = await base44.entities.AppSetting.create({ key: c.key, value: newVal, category: "counters" });
        setRecords(prev => ({ ...prev, [c.key]: rec }));
      }
    }
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const preview = (c) => {
    const n = parseInt(values[c.key]) || 0;
    if (c.prefix === "INV") return `INV${String(n).padStart(3, "0")}`;
    if (c.prefix === "EPOS") return `EPOS${String(n).padStart(6, "0")}`;
    if (c.prefix === "PO") return `PO${String(n).padStart(5, "0")}`;
    if (c.key === "ticket_counter") return `T${String(n).padStart(5, "0")}`;
    return String(n);
  };

  return (
    <div className="max-w-xl">
      <h2 className="text-lg font-semibold text-foreground mb-1">Reference Numbers</h2>
      <p className="text-sm text-muted-foreground mb-6">
        Set the <strong>next</strong> number to be issued for each reference type. All modules use these counters — changes take effect immediately.
      </p>

      <div className="space-y-4">
        {COUNTERS.map(c => (
          <div key={c.key} className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <Hash className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium text-sm text-foreground">{c.label}</span>
                </div>
                <p className="text-xs text-muted-foreground mb-3">{c.description}</p>
                <div className="flex items-center gap-3">
                  <Input
                    type="number"
                    value={values[c.key] ?? ""}
                    onChange={e => setValues(prev => ({ ...prev, [c.key]: e.target.value }))}
                    className="w-36 h-8 text-sm"
                    min={0}
                  />
                  <span className="text-xs text-muted-foreground">
                    Next issued: <span className="font-mono font-semibold text-foreground">{preview(c)}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Button onClick={handleSave} disabled={saving} className="mt-6 bg-primary hover:bg-primary/90">
        <Save className="h-4 w-4 mr-1" />
        {saving ? "Saving..." : saved ? "Saved!" : "Save Reference Numbers"}
      </Button>
    </div>
  );
}