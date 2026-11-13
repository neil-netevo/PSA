import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, Check, Loader2, LayoutGrid, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { TICKET_SECTION_DEFINITIONS, ALL_SECTION_IDS } from "@/lib/ticketSections";

export default function TicketSectionConfigModal({ workflow, onClose, onSaved }) {
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(workflow?.visible_sections?.length ? workflow.visible_sections : [...ALL_SECTION_IDS]);
  }, [workflow?.id]);

  const toggle = (id) => {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const resetToAll = () => setSelected([...ALL_SECTION_IDS]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await base44.entities.WorkflowTemplate.update(workflow.id, { visible_sections: selected });
      const merged = { ...workflow, visible_sections: selected };
      toast.success(`Sections updated for "${workflow.name}"`);
      if (onSaved) onSaved(merged);
      onClose();
    } catch (err) {
      toast.error("Failed to save sections: " + (err?.message || "Unknown error"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="keep-light bg-white rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[85vh]" style={{ colorScheme: "light" }}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <LayoutGrid className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="text-lg font-bold text-slate-900">Ticket Sections</h3>
              <p className="text-xs text-slate-500">Sections shown for: <span className="font-semibold text-slate-700">{workflow?.name || "this workflow"}</span></p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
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
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <p className="text-xs text-slate-500">{selected.length} of {TICKET_SECTION_DEFINITIONS.length} sections</p>
            <button onClick={resetToAll} className="text-xs text-blue-600 hover:text-blue-800 hover:underline flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Reset to all
            </button>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving} className="text-slate-700 border-slate-300">Cancel</Button>
            <Button onClick={handleSave} disabled={saving} className="bg-blue-600 hover:bg-blue-700 gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Save
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}