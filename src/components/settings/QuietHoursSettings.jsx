import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, Moon } from "lucide-react";

export default function QuietHoursSettings() {
  const [enabled, setEnabled] = useState(false);
  const [quietFrom, setQuietFrom] = useState("22:00");
  const [quietUntil, setQuietUntil] = useState("06:00");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [existingRecords, setExistingRecords] = useState({});

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "quiet_hours" }).then(settings => {
      const map = {};
      settings.forEach(s => { map[s.key] = s; });
      setExistingRecords(map);
      setEnabled(map["quiet_hours_enabled"]?.value === "true");
      if (map["quiet_hours_from"]?.value) setQuietFrom(map["quiet_hours_from"].value);
      if (map["quiet_hours_until"]?.value) setQuietUntil(map["quiet_hours_until"].value);
    }).catch(() => {});
  }, []);

  const upsert = async (key, value) => {
    if (existingRecords[key]) {
      await base44.entities.AppSetting.update(existingRecords[key].id, { value });
    } else {
      const created = await base44.entities.AppSetting.create({ key, value, category: "quiet_hours" });
      setExistingRecords(prev => ({ ...prev, [key]: created }));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    await upsert("quiet_hours_enabled", String(enabled));
    await upsert("quiet_hours_from", quietFrom);
    await upsert("quiet_hours_until", quietUntil);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-1 flex items-center gap-2">
          <Moon className="h-5 w-5 text-primary" /> Quiet Hours
        </h2>
        <p className="text-sm text-muted-foreground mb-5">
          When enabled, emails and SMS sent outside working hours are queued and automatically delivered at the start of the next working morning.
        </p>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-5">
        {/* Toggle */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Enable Quiet Hours</p>
            <p className="text-xs text-muted-foreground mt-0.5">Queue messages sent after the quiet-hours start time</p>
          </div>
          <button
            onClick={() => setEnabled(e => !e)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${enabled ? "bg-primary" : "bg-muted"}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </div>

        {enabled && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Quiet from</label>
              <Input type="time" value={quietFrom} onChange={e => setQuietFrom(e.target.value)} className="bg-background" />
              <p className="text-xs text-muted-foreground mt-1">Messages sent at or after this time are queued</p>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Send from (next working day)</label>
              <Input type="time" value={quietUntil} onChange={e => setQuietUntil(e.target.value)} className="bg-background" />
              <p className="text-xs text-muted-foreground mt-1">Queued messages are released at this time</p>
            </div>
          </div>
        )}

        {enabled && (
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
            <p className="text-xs text-blue-700 dark:text-blue-300">
              <strong>How it works:</strong> Any email or SMS triggered after <strong>{quietFrom}</strong> will be queued. 
              A background job runs every 5 minutes and dispatches queued messages once the clock reaches <strong>{quietUntil}</strong> the next working day.
            </p>
          </div>
        )}
      </div>

      <Button onClick={handleSave} disabled={saving} className="gap-1.5">
        <Save className="h-4 w-4" />
        {saving ? "Saving..." : saved ? "Saved ✓" : "Save Quiet Hours"}
      </Button>
    </div>
  );
}