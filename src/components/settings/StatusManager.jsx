import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Edit2, Save, X, Sparkles, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const STATUS_CATEGORIES = ["Workshop", "RMM/Service", "Invoice", "Quote", "Contract", "Asset"];

const BLANK = { name: "", category: "RMM/Service", color: "#3b82f6", pauses_sla: false, is_closed: false };

// Standard refurbish process statuses (match the Refurbish workflow template)
const REFURBISH_STATUSES = [
  { name: "Purchase Agreed", category: "Workshop", color: "#f59e0b", pauses_sla: true, is_closed: false },
  { name: "Item Collected", category: "Workshop", color: "#f97316", pauses_sla: false, is_closed: false },
  { name: "Assessed", category: "Workshop", color: "#eab308", pauses_sla: false, is_closed: false },
  { name: "Refurbishing", category: "Workshop", color: "#a855f7", pauses_sla: false, is_closed: false },
  { name: "Testing", category: "Workshop", color: "#6366f1", pauses_sla: false, is_closed: false },
  { name: "Ready for Resale", category: "Workshop", color: "#22c55e", pauses_sla: false, is_closed: false },
  { name: "Listed", category: "Workshop", color: "#14b8a6", pauses_sla: false, is_closed: false },
  { name: "Sold", category: "Workshop", color: "#16a34a", pauses_sla: false, is_closed: true },
];

export default function StatusManager({ statuses, setStatuses }) {
  const [newStatus, setNewStatus] = useState({ ...BLANK });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [seeding, setSeeding] = useState(false);

  const seedRefurbishStatuses = async () => {
    setSeeding(true);
    const existing = new Set(statuses.map(s => s.name));
    const toCreate = REFURBISH_STATUSES.filter(s => !existing.has(s.name));
    if (toCreate.length === 0) {
      alert("All refurbish statuses already exist.");
      setSeeding(false);
      return;
    }
    const created = await base44.entities.StatusConfig.bulkCreate(toCreate);
    setStatuses(prev => [...prev, ...created]);
    setSeeding(false);
    alert(`Created ${created.length} refurbish status${created.length !== 1 ? "es" : ""}.`);
  };

  const addStatus = async () => {
    if (!newStatus.name.trim()) return;
    const s = await base44.entities.StatusConfig.create(newStatus);
    setStatuses(prev => [...prev, s]);
    setNewStatus({ ...BLANK });
  };

  const startEdit = (s) => {
    setEditingId(s.id);
    setEditForm({ ...s });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({});
  };

  const saveEdit = async () => {
    const updated = await base44.entities.StatusConfig.update(editingId, editForm);
    setStatuses(prev => prev.map(s => s.id === editingId ? { ...s, ...editForm } : s));
    setEditingId(null);
    setEditForm({});
  };

  const deleteStatus = async (id) => {
    if (!confirm("Delete this status?")) return;
    await base44.entities.StatusConfig.delete(id);
    setStatuses(prev => prev.filter(s => s.id !== id));
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 className="text-lg font-semibold text-foreground">Ticket & System Statuses</h2>
        <Button onClick={seedRefurbishStatuses} disabled={seeding} size="sm" variant="outline" className="gap-1.5">
          {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {seeding ? "Seeding…" : "Add Standard Refurbish Statuses"}
        </Button>
      </div>

      {/* Add new status */}
      <div className="bg-card border border-border rounded-xl p-4 mb-6">
        <p className="text-sm font-medium text-foreground mb-3">Add New Status</p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Name</label>
            <Input value={newStatus.name} onChange={e => setNewStatus(s => ({ ...s, name: e.target.value }))} placeholder="Status name" className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Category</label>
            <select value={newStatus.category} onChange={e => setNewStatus(s => ({ ...s, category: e.target.value }))}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
              {STATUS_CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Color</label>
            <input type="color" value={newStatus.color} onChange={e => setNewStatus(s => ({ ...s, color: e.target.value }))}
              className="h-9 w-full rounded-md border border-input cursor-pointer" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
              <input type="checkbox" checked={newStatus.pauses_sla} onChange={e => setNewStatus(s => ({ ...s, pauses_sla: e.target.checked }))} /> Pauses SLA
            </label>
            <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
              <input type="checkbox" checked={newStatus.is_closed} onChange={e => setNewStatus(s => ({ ...s, is_closed: e.target.checked }))} /> Closed
            </label>
          </div>
          <Button onClick={addStatus} size="sm" className="bg-primary hover:bg-primary/90">
            <Plus className="h-4 w-4 mr-1" /> Add
          </Button>
        </div>
      </div>

      {/* Existing statuses grouped by category */}
      {STATUS_CATEGORIES.map(cat => {
        const catStatuses = statuses.filter(s => s.category === cat);
        if (catStatuses.length === 0) return null;
        return (
          <div key={cat} className="mb-5">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{cat}</h3>
            <div className="space-y-2">
              {catStatuses.map(s => (
                <div key={s.id} className="bg-card border border-border rounded-xl overflow-hidden">
                  {editingId === s.id ? (
                    /* Edit mode */
                    <div className="p-3 grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Name</label>
                        <Input value={editForm.name || ""} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} className="text-sm h-8" />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Category</label>
                        <select value={editForm.category || ""} onChange={e => setEditForm(f => ({ ...f, category: e.target.value }))}
                          className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2 py-1.5">
                          {STATUS_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Color</label>
                        <input type="color" value={editForm.color || "#3b82f6"} onChange={e => setEditForm(f => ({ ...f, color: e.target.value }))}
                          className="h-8 w-full rounded-md border border-input cursor-pointer" />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
                          <input type="checkbox" checked={editForm.pauses_sla || false} onChange={e => setEditForm(f => ({ ...f, pauses_sla: e.target.checked }))} /> Pauses SLA
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
                          <input type="checkbox" checked={editForm.is_closed || false} onChange={e => setEditForm(f => ({ ...f, is_closed: e.target.checked }))} /> Closed
                        </label>
                      </div>
                      <div className="flex gap-1">
                        <Button size="sm" onClick={saveEdit} className="bg-primary hover:bg-primary/90 h-8 px-3">
                          <Save className="h-3.5 w-3.5 mr-1" /> Save
                        </Button>
                        <Button size="sm" variant="outline" onClick={cancelEdit} className="h-8 px-2">
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    /* View mode */
                    <div className="flex items-center gap-3 p-3">
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                      <span className="text-sm text-foreground flex-1">{s.name}</span>
                      {s.pauses_sla && <span className="px-2 py-0.5 rounded text-xs bg-yellow-500/20 text-yellow-600">Pauses SLA</span>}
                      {s.is_closed && <span className="px-2 py-0.5 rounded text-xs bg-muted text-muted-foreground">Closed</span>}
                      <button onClick={() => startEdit(s)} className="text-muted-foreground hover:text-primary p-1 rounded hover:bg-muted transition-colors">
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button onClick={() => deleteStatus(s.id)} className="text-muted-foreground hover:text-red-500 p-1 rounded hover:bg-muted transition-colors">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}