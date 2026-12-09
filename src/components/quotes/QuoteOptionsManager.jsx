import { useState } from "react";
import { useVat, quoteGross } from "@/lib/vat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Trash2, Pencil, Star, Check, Package, Square, LayoutGrid, Columns, List, ArrowUp, ArrowDown } from "lucide-react";

export default function QuoteOptionsManager({ quote, editing, onUpdate }) {
  const vat = useVat(quote);
  const sections = quote.sections || [];
  const options = quote.options || [];
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ name: "", description: "", section_ids: [], is_recommended: false, layout: 2 });

  const calcOptionTotal = (sectionIds = []) => {
    return sectionIds.reduce((sum, sid) => {
      const section = sections.find(s => s.id === sid);
      return sum + quoteGross(section?.section_total, section?.section_total_inc_vat, vat, quote);
    }, 0);
  };

  const handleAdd = () => {
    setEditingId("new");
    setDraft({ name: "", description: "", section_ids: [], is_recommended: false, layout: 2 });
  };

  const handleEdit = (option) => {
    setEditingId(option.id);
    setDraft({ description: "", section_ids: [], is_recommended: false, layout: 2, ...option });
  };

  const handleSave = () => {
    if (!draft.name.trim()) return;
    let newOptions;
    if (editingId === "new") {
      const newOption = { ...draft, id: `opt_${Date.now()}` };
      newOptions = [...options, newOption];
    } else {
      newOptions = options.map(o => o.id === editingId ? { ...draft, id: editingId } : o);
    }
    onUpdate({ options: newOptions });
    setEditingId(null);
  };

  const handleDelete = (id) => {
    if (!window.confirm("Delete this option?")) return;
    onUpdate({ options: options.filter(o => o.id !== id) });
  };

  const handleMoveUp = (index) => {
    if (index === 0) return;
    const newOptions = [...options];
    [newOptions[index - 1], newOptions[index]] = [newOptions[index], newOptions[index - 1]];
    onUpdate({ options: newOptions });
  };

  const handleMoveDown = (index) => {
    if (index === options.length - 1) return;
    const newOptions = [...options];
    [newOptions[index], newOptions[index + 1]] = [newOptions[index + 1], newOptions[index]];
    onUpdate({ options: newOptions });
  };

  const toggleSection = (sid) => {
    setDraft(prev => ({
      ...prev,
      section_ids: prev.section_ids.includes(sid)
        ? prev.section_ids.filter(s => s !== sid)
        : [...prev.section_ids, sid]
    }));
  };

  if (options.length === 0 && !editing) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-1 h-5 bg-primary rounded-full" />
          <h3 className="font-bold text-base">Quote Options</h3>
        </div>
        {editing && (
          <Button size="sm" variant="outline" className="gap-2" onClick={handleAdd}>
            <Plus className="w-3.5 h-3.5" /> Add Option
          </Button>
        )}
      </div>

      {editing && (
        <p className="text-xs text-slate-500 mb-4">
          Group sections into selectable packages. Customers choose one option when approving the quote (e.g. "Budget Build" vs "Premium Build").
        </p>
      )}

      {options.length === 0 && editing && editingId !== "new" && (
        <div className="text-center py-6 text-sm text-muted-foreground border-2 border-dashed border-border rounded-xl">
          No options yet. Click "Add Option" to create a package.
        </div>
      )}

      <div className="space-y-3">
        {options.map((option, index) => (
          <div key={option.id}>
            {editingId === option.id ? (
              <OptionEditor draft={draft} sections={sections} setDraft={setDraft} vat={vat} quote={quote}
                toggleSection={toggleSection} onSave={handleSave} onCancel={() => setEditingId(null)} />
            ) : (
              <div className="border border-slate-200 rounded-xl p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Package className="w-4 h-4 text-primary flex-shrink-0" />
                      <h4 className="font-semibold text-sm">{option.name}</h4>
                      {option.is_recommended && (
                        <span className="text-xs bg-amber-100 text-amber-700 border border-amber-300 rounded-full px-2 py-0.5 flex items-center gap-1">
                          <Star className="w-3 h-3" /> Recommended
                        </span>
                      )}
                    </div>
                    {option.description && <p className="text-xs text-slate-500 mt-1">{option.description}</p>}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(option.section_ids || []).map(sid => {
                        const sec = sections.find(s => s.id === sid);
                        return sec ? (
                          <span key={sid} className="text-xs bg-slate-100 text-slate-600 rounded-full px-2 py-0.5">
                            {sec.title}
                          </span>
                        ) : null;
                      })}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs text-slate-500">Total{vat.on ? " inc. VAT" : ""}</p>
                    <p className="font-bold text-primary">£{calcOptionTotal(option.section_ids).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
                  </div>
                </div>
                {editing && (
                  <div className="flex gap-2 mt-3">
                    <Button size="sm" variant="ghost" className="gap-1 text-xs" disabled={index === 0}
                      onClick={() => handleMoveUp(index)}>
                      <ArrowUp className="w-3 h-3" /> Up
                    </Button>
                    <Button size="sm" variant="ghost" className="gap-1 text-xs" disabled={index === options.length - 1}
                      onClick={() => handleMoveDown(index)}>
                      <ArrowDown className="w-3 h-3" /> Down
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1 text-xs ml-auto" onClick={() => handleEdit(option)}>
                      <Pencil className="w-3 h-3" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="gap-1 text-xs text-destructive" onClick={() => handleDelete(option.id)}>
                      <Trash2 className="w-3 h-3" /> Delete
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {editingId === "new" && (
        <div className="mt-3">
          <OptionEditor draft={draft} sections={sections} setDraft={setDraft} vat={vat} quote={quote}
            toggleSection={toggleSection} onSave={handleSave} onCancel={() => setEditingId(null)} />
        </div>
      )}
    </div>
  );
}

function OptionEditor({ draft, sections, setDraft, toggleSection, onSave, onCancel, vat, quote }) {
  return (
    <div className="border-2 border-primary/30 rounded-xl p-4 space-y-3 bg-slate-50">
      <div>
        <Label className="text-xs font-semibold">Option Name *</Label>
        <Input value={draft.name} onChange={e => setDraft(prev => ({ ...prev, name: e.target.value }))}
          placeholder="e.g. Budget Build, Premium Build" className="h-8 mt-1 text-sm" autoFocus />
      </div>
      <div>
        <Label className="text-xs font-semibold">Description (optional)</Label>
        <Input value={draft.description} onChange={e => setDraft(prev => ({ ...prev, description: e.target.value }))}
          placeholder="e.g. Entry-level PC with essential components" className="h-8 mt-1 text-sm" />
      </div>
      <div>
        <Label className="text-xs font-semibold">Included Sections</Label>
        <div className="space-y-1 mt-1">
          {sections.length === 0 && <p className="text-xs text-muted-foreground">No sections yet. Add sections to the quote first.</p>}
          {sections.map(section => (
            <label key={section.id} className="flex items-center gap-2 cursor-pointer p-2 hover:bg-white rounded-lg transition-colors">
              <Checkbox checked={draft.section_ids.includes(section.id)} onCheckedChange={() => toggleSection(section.id)} />
              <span className="text-sm flex-1">{section.title}</span>
              <span className="text-xs text-slate-500">£{quoteGross(section.section_total, section.section_total_inc_vat, vat, quote).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
            </label>
          ))}
        </div>
      </div>
      <div>
        <Label className="text-xs font-semibold">Item Layout</Label>
        <div className="flex items-center gap-1 mt-1 flex-wrap">
          {[
            { n: 1, icon: Square, label: "1 col" },
            { n: 2, icon: LayoutGrid, label: "2 col" },
            { n: 3, icon: Columns, label: "3 col" },
            { n: "lines", icon: List, label: "Lines" },
          ].map(({ n, icon: Icon, label }) => {
            const isSelected = String(draft.layout ?? 2) === String(n);
            return (
              <button key={n} type="button" onClick={() => setDraft(prev => ({ ...prev, layout: n }))} title={label}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs border transition-colors ${isSelected ? "bg-primary text-white border-primary" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>
                <Icon className="w-3 h-3" /> {label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <Checkbox checked={draft.is_recommended} onCheckedChange={() => setDraft(prev => ({ ...prev, is_recommended: !prev.is_recommended }))} />
        <span className="text-sm">Mark as recommended</span>
      </label>
      <div className="flex gap-2 justify-end">
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="sm" className="gap-1" onClick={onSave} disabled={!draft.name.trim()}>
          <Check className="w-3.5 h-3.5" /> Save Option
        </Button>
      </div>
    </div>
  );
}