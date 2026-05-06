import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Save, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function TillModeSettings() {
  const [isTill, setIsTill] = useState(false);
  const [setting, setSetting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "till_mode", category: "printer_config" }).then(rows => {
      if (rows.length > 0) {
        setSetting(rows[0]);
        setIsTill(rows[0].value === "true");
      }
      setLoading(false);
    });
  }, []);

  const save = async () => {
    setSaving(true);
    const value = isTill ? "true" : "false";
    if (setting?.id) {
      await base44.entities.AppSetting.update(setting.id, { value });
    } else {
      const created = await base44.entities.AppSetting.create({ key: "till_mode", category: "printer_config", value });
      setSetting(created);
    }
    // Apply/remove the till-mode class immediately without reload
    document.body.classList.toggle("till-mode", isTill);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  if (loading) return <div className="flex justify-center py-8"><div className="h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Till Mode</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Configure this PC as a Point of Sale till with receipt and label printer support.</p>
        </div>
        <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white gap-2">
          <Save className="h-4 w-4" />
          {saved ? "Saved!" : saving ? "Saving..." : "Save"}
        </Button>
      </div>

      <div className={`border rounded-xl p-5 ${isTill ? "bg-blue-50 border-blue-200" : "bg-card border-border"}`}>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isTill}
            onChange={e => setIsTill(e.target.checked)}
            className="mt-1"
          />
          <div>
            <p className="text-sm font-medium text-foreground">Enable Till Mode on this PC</p>
            <p className="text-xs text-muted-foreground mt-1">When enabled, you can configure a receipt printer (Epson TM-88V) and label printer (DYMO LabelWriter 450) for POS operations.</p>
          </div>
        </label>
      </div>

      {isTill && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex gap-3">
          <CheckCircle2 className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-blue-700">
            <p className="font-medium mb-1">Till Mode Enabled</p>
            <p>Receipt and label printer settings are now available in the print configuration. Default printers have been set to "Epson TM-88V Receipt" and "DYMO LabelWriter 450".</p>
          </div>
        </div>
      )}

      {!isTill && setting && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 flex gap-3">
          <AlertCircle className="h-5 w-5 text-yellow-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-yellow-700">
            <p className="font-medium mb-1">Till Mode Disabled</p>
            <p>Receipt and label printer configuration is currently hidden. Enable Till Mode to set up printer integration.</p>
          </div>
        </div>
      )}
    </div>
  );
}