import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, GripVertical, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const SETTING_KEY = "ticket_types";

const DEFAULT_TYPES = [
  "Managed Services",
  "Break/Fix Onsite",
  "Workshop Repair",
  "Internal IT",
  "Projects",
  "Onboarding",
  "Incident",
  "Refurbish",
];

// System-defined types that cannot be removed (tied to NIS2 compliance)
const SYSTEM_TYPES = ["Incident"];

export default function TicketTypeManager() {
  const [types, setTypes] = useState([]);
  const [newType, setNewType] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settingId, setSettingId] = useState(null);

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    const settings = await base44.entities.AppSetting.filter({ key: SETTING_KEY });
    if (settings.length > 0) {
      setSettingId(settings[0].id);
      const parsed = JSON.parse(settings[0].value || "[]");
      // Ensure system types are always present
      const merged = [...parsed];
      SYSTEM_TYPES.forEach(t => { if (!merged.includes(t)) merged.push(t); });
      // Ensure standard Refurbish type is present
      if (!merged.includes("Refurbish")) merged.push("Refurbish");
      setTypes(merged);
    } else {
      setTypes(DEFAULT_TYPES);
    }
    setLoading(false);
  };

  const save = async () => {
    setSaving(true);
    const value = JSON.stringify(types);
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, { key: SETTING_KEY, value, category: "tickets" });
    } else {
      const created = await base44.entities.AppSetting.create({ key: SETTING_KEY, value, category: "tickets" });
      setSettingId(created.id);
    }
    setSaving(false);
    alert("Ticket types saved!");
  };

  const addType = () => {
    const trimmed = newType.trim();
    if (!trimmed || types.includes(trimmed)) return;
    setTypes(prev => [...prev, trimmed]);
    setNewType("");
  };

  const removeType = (type) => {
    setTypes(prev => prev.filter(t => t !== type));
  };

  const moveUp = (idx) => {
    if (idx === 0) return;
    const next = [...types];
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    setTypes(next);
  };

  const moveDown = (idx) => {
    if (idx === types.length - 1) return;
    const next = [...types];
    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
    setTypes(next);
  };

  if (loading) return <div className="text-sm text-muted-foreground">Loading…</div>;

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-semibold text-foreground mb-1">Ticket Types</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Manage the ticket type options shown when creating or editing tickets.
        Changes apply to new tickets — existing tickets keep their current type.
      </p>

      <div className="bg-card border border-border rounded-xl overflow-hidden mb-4">
        {types.length === 0 && (
          <div className="px-4 py-6 text-center text-sm text-muted-foreground">No ticket types defined.</div>
        )}
        {types.map((type, idx) => (
          <div key={type} className="flex items-center gap-2 px-4 py-2.5 border-b border-border last:border-0 hover:bg-muted/30">
            <div className="flex flex-col gap-0.5">
              <button onClick={() => moveUp(idx)} disabled={idx === 0}
                className="text-muted-foreground hover:text-foreground disabled:opacity-20 leading-none text-xs">▲</button>
              <button onClick={() => moveDown(idx)} disabled={idx === types.length - 1}
                className="text-muted-foreground hover:text-foreground disabled:opacity-20 leading-none text-xs">▼</button>
            </div>
            <GripVertical className="h-4 w-4 text-muted-foreground/40 flex-shrink-0" />
            <span className="flex-1 text-sm text-foreground">{type}</span>
            {SYSTEM_TYPES.includes(type) ? (
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium px-1.5 py-0.5 rounded bg-muted">System</span>
            ) : (
              <button onClick={() => removeType(type)}
                className="text-muted-foreground hover:text-red-500 transition-colors">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="flex gap-2 mb-4">
        <Input
          value={newType}
          onChange={e => setNewType(e.target.value)}
          onKeyDown={e => e.key === "Enter" && addType()}
          placeholder="New ticket type name…"
          className="flex-1"
        />
        <Button onClick={addType} size="sm" variant="outline" className="gap-1.5 flex-shrink-0">
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>

      <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
        <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save Ticket Types"}
      </Button>
    </div>
  );
}