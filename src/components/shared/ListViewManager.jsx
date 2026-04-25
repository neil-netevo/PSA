import { useState } from "react";
import { Save, Star, Trash2, ChevronDown, Check, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ListViewManager({ currentConfig, savedViews, onApplyView, onSaveView, onDeleteView, onSetDefault, defaultViewId }) {
  const [open, setOpen] = useState(false);
  const [savingName, setSavingName] = useState("");
  const [showSaveForm, setShowSaveForm] = useState(false);

  const handleSave = () => {
    if (!savingName.trim()) return;
    onSaveView(savingName.trim());
    setSavingName("");
    setShowSaveForm(false);
  };

  return (
    <div className="relative">
      <Button variant="outline" size="sm" onClick={() => setOpen(o => !o)} className="gap-1.5">
        <Save className="h-3.5 w-3.5" />
        Views
        <ChevronDown className="h-3 w-3 opacity-60" />
      </Button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-40 w-64 bg-card border border-border rounded-xl shadow-xl overflow-hidden">
            {savedViews.length > 0 && (
              <div className="p-2 border-b border-border">
                <p className="text-xs font-medium text-muted-foreground px-2 mb-1">Saved Views</p>
                {savedViews.map(v => (
                  <div key={v.id} className="flex items-center gap-1 rounded-lg hover:bg-muted px-2 py-1.5 group">
                    <button className="flex-1 text-left text-sm text-foreground flex items-center gap-2"
                      onClick={() => { onApplyView(v); setOpen(false); }}>
                      {v.id === defaultViewId && <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 flex-shrink-0" />}
                      <span className="truncate">{v.name}</span>
                    </button>
                    <button onClick={() => onSetDefault(v.id)} title="Set as default"
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:text-yellow-500 transition-all">
                      <Star className={`h-3.5 w-3.5 ${v.id === defaultViewId ? "fill-yellow-500 text-yellow-500" : "text-muted-foreground"}`} />
                    </button>
                    <button onClick={() => onDeleteView(v.id)} title="Delete view"
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:text-red-500 transition-all">
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-red-500" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="p-2">
              {showSaveForm ? (
                <div className="flex gap-1.5">
                  <Input value={savingName} onChange={e => setSavingName(e.target.value)}
                    placeholder="View name..." className="h-7 text-xs"
                    onKeyDown={e => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") setShowSaveForm(false); }}
                    autoFocus />
                  <Button size="sm" className="h-7 px-2 bg-blue-600 hover:bg-blue-700 text-white" onClick={handleSave}>
                    <Check className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <button onClick={() => setShowSaveForm(true)}
                  className="w-full flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground px-2 py-1.5 rounded-lg hover:bg-muted transition-colors">
                  <Plus className="h-3.5 w-3.5" />
                  Save current view...
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}