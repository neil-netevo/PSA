import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, Check, Loader2, LayoutGrid, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { TICKET_SECTION_DEFINITIONS, ALL_SECTION_IDS } from "@/lib/ticketSections";

export default function TicketSectionConfigModal({ ticketType, onClose, onSaved }) {
  const [config, setConfig] = useState(null);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "ticket_type_sections_config" })
      .then(settings => {
        const raw = settings[0]?.value;
        const parsed = raw ? JSON.parse(raw) : {};
        setConfig(parsed);
        setSelected(parsed[ticketType] || [...ALL_SECTION_IDS]);
        setLoading(false);
      })
      .catch(() => {
        setConfig({});
        setSelected([...ALL_SECTION_IDS]);
        setLoading(false);
      });
  }, [ticketType]);

  const toggle = (id) => {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const resetToAll = () => setSelected([...ALL_SECTION_IDS]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = { ...(config || {}), [ticketType]: selected };
      const existing = await base44.entities.AppSetting.filter({ key: "ticket_type_sections_config" }).catch(() => []);
      if (existing[0]) {
        await base44.entities.AppSetting.update(existing[0].id, { value: JSON.stringify(updated) });
      } else {
        await base44.entities.AppSetting.create({ key: "ticket_type_sections_config", value: JSON.stringify(updated), category: "tickets" });
      }
      setConfig(updated);
      toast.success(`Sections updated for ${ticketType || "this ticket type"}`);
      if (onSaved) onSaved(updated);
      onClose();
    } catch (err) {
      toast.error("Failed to save section config: " + (err?.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[85vh]" style={{ colorScheme: "light" }}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <LayoutGrid className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="text-lg font-bold text-slate-900">Ticket Sections</h3>
              <p className="text-xs text-slate-500">Choose which sections appear for: <span className="font-semibold text-slate-700">{ticketType || "All types"}</span></p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            </div>
          ) : (
            <div className="space-y-2">
              {TICKET_SECTION_DEFINITIONS.map(section => {
                const checked = selected.includes(section.id);
                return (
                  <label key={section.id} className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${checked ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggle(section.id)} className="mt-1 rounded" />
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-slate-900">{section.title}</p>
                      <p className="text-xs text-slate-500">{section.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <p className="text-xs text-slate-500">{selected.length} of {TICKET_SECTION_DEFINITIONS.length} sections</p>
            <button onClick={resetToAll} disabled={loading} className="text-xs text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Reset to all
            </button>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving} className="text-slate-700 border-slate-300">Cancel</Button>
            <Button onClick={handleSave} disabled={saving || loading} className="bg-blue-600 hover:bg-blue-700 gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Save
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}