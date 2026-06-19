import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, Hash } from "lucide-react";

const COUNTERS = [
  {
    key: "ticket_counter",
    label: "Ticket Number",
    prefixKey: "ticket_number_prefix",
    defaultPrefix: "",
    description: "Next ticket number to be issued. All sources (UI, email, SMS, booking) use this counter.",
  },
  {
    key: "invoice_counter",
    label: "Invoice Number (shared)",
    prefixKey: "invoice_number_prefix",
    defaultPrefix: "INV",
    paddingKey: "invoice_number_padding",
    defaultPadding: 3,
    description: "Shared counter used by ALL sources — Tickets, EPOS, Manual, Recurring, etc.",
  },
  {
    key: "receipt_counter",
    label: "EPOS Receipt/Sale Number",
    staticPrefix: "EPOS",
    staticPadding: 6,
    description: "Internal EPOS sale reference only (e.g. EPOS000001). Separate from the invoice number.",
  },
  {
    key: "parts_order_counter",
    label: "Parts Order Number",
    staticPrefix: "PO",
    staticPadding: 5,
    description: "Parts order reference number (e.g. PO00121). Used for supplier parts ordering.",
  },
];

export default function ReferenceNumberSettings() {
  const [records, setRecords] = useState({});
  const [values, setValues] = useState({});    // counter numeric values
  const [prefixes, setPrefixes] = useState({}); // prefix string values
  const [paddings, setPaddings] = useState({}); // padding numeric values
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const load = async () => {
      const settings = await base44.entities.AppSetting.list();
      const map = {};
      const vals = {};
      const prefs = {};
      const pads = {};
      for (const c of COUNTERS) {
        const rec = settings.find(s => s.key === c.key);
        map[c.key] = rec || null;
        vals[c.key] = rec ? parseInt(rec.value) || 0 : "";

        if (c.prefixKey) {
          const prefRec = settings.find(s => s.key === c.prefixKey);
          map[c.prefixKey] = prefRec || null;
          prefs[c.prefixKey] = prefRec ? prefRec.value : c.defaultPrefix ?? "";
        }
        if (c.paddingKey) {
          const padRec = settings.find(s => s.key === c.paddingKey);
          map[c.paddingKey] = padRec || null;
          pads[c.paddingKey] = padRec ? parseInt(padRec.value) || c.defaultPadding : c.defaultPadding;
        }
      }
      setRecords(map);
      setValues(vals);
      setPrefixes(prefs);
      setPaddings(pads);
    };
    load();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    const upsert = async (key, val, category) => {
      if (records[key]) {
        await base44.entities.AppSetting.update(records[key].id, { value: String(val) });
      } else {
        const rec = await base44.entities.AppSetting.create({ key, value: String(val), category });
        setRecords(prev => ({ ...prev, [key]: rec }));
      }
    };

    for (const c of COUNTERS) {
      await upsert(c.key, String(parseInt(values[c.key]) || 0), "counters");
      if (c.prefixKey) await upsert(c.prefixKey, prefixes[c.prefixKey] ?? c.defaultPrefix, "counters");
      if (c.paddingKey) await upsert(c.paddingKey, String(parseInt(paddings[c.paddingKey]) || c.defaultPadding), "counters");
    }

    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const preview = (c) => {
    const n = parseInt(values[c.key]) || 0;
    if (c.staticPrefix) return `${c.staticPrefix}${String(n).padStart(c.staticPadding, "0")}`;
    const prefix = c.prefixKey ? (prefixes[c.prefixKey] ?? c.defaultPrefix) : "";
    const padding = c.paddingKey ? (parseInt(paddings[c.paddingKey]) || c.defaultPadding) : 0;
    if (padding > 0) return `${prefix}${String(n).padStart(padding, "0")}`;
    return `${prefix}${n}`;
  };

  return (
    <div className="max-w-xl">
      <h2 className="text-lg font-semibold text-foreground mb-1">Reference Numbers</h2>
      <p className="text-sm text-muted-foreground mb-6">
        Set the <strong>next</strong> number and prefix for each reference type. All modules use these — changes take effect immediately.
      </p>

      <div className="space-y-4">
        {COUNTERS.map(c => (
          <div key={c.key} className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-center gap-2 mb-1">
              <Hash className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium text-sm text-foreground">{c.label}</span>
            </div>
            <p className="text-xs text-muted-foreground mb-3">{c.description}</p>

            <div className="flex flex-wrap items-end gap-3">
              {c.prefixKey && (
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Prefix</label>
                  <Input
                    value={prefixes[c.prefixKey] ?? ""}
                    onChange={e => setPrefixes(prev => ({ ...prev, [c.prefixKey]: e.target.value }))}
                    className="w-20 h-8 text-sm font-mono"
                    placeholder={c.defaultPrefix || "none"}
                  />
                </div>
              )}
              {c.paddingKey && (
                <div>
                  <label className="text-xs text-muted-foreground block mb-1">Zero-pad digits</label>
                  <Input
                    type="number"
                    min={1}
                    max={9}
                    value={paddings[c.paddingKey] ?? c.defaultPadding}
                    onChange={e => setPaddings(prev => ({ ...prev, [c.paddingKey]: e.target.value }))}
                    className="w-20 h-8 text-sm"
                  />
                </div>
              )}
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Next number</label>
                <Input
                  type="number"
                  value={values[c.key] ?? ""}
                  onChange={e => setValues(prev => ({ ...prev, [c.key]: e.target.value }))}
                  className="w-36 h-8 text-sm"
                  min={0}
                />
              </div>
              <div className="pb-1">
                <span className="text-xs text-muted-foreground">
                  Preview: <span className="font-mono font-semibold text-foreground">{preview(c)}</span>
                </span>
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