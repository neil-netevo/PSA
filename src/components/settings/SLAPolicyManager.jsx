import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Save, Pencil, X, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const PRIORITIES = ["critical", "high", "medium", "low"];

const EMPTY_POLICY = {
  name: "",
  response_time_critical: 1,
  response_time_high: 4,
  response_time_medium: 8,
  response_time_low: 24,
  resolution_time_critical: 4,
  resolution_time_high: 8,
  resolution_time_medium: 24,
  resolution_time_low: 48,
  business_hours_only: true,
};

export default function SLAPolicyManager({ policies, setPolicies }) {
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  const [newForm, setNewForm] = useState({ ...EMPTY_POLICY });

  const startEdit = (policy) => {
    setEditingId(policy.id);
    setEditForm({ ...policy });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(null);
  };

  const saveEdit = async () => {
    setSaving(true);
    const updated = await base44.entities.SLAPolicy.update(editingId, editForm);
    setPolicies(prev => prev.map(p => p.id === editingId ? { ...p, ...editForm } : p));
    setEditingId(null);
    setEditForm(null);
    setSaving(false);
  };

  const deletePolicy = async (id) => {
    if (!confirm("Delete this SLA policy?")) return;
    await base44.entities.SLAPolicy.delete(id);
    setPolicies(prev => prev.filter(p => p.id !== id));
  };

  const createPolicy = async () => {
    if (!newForm.name.trim()) return;
    setSaving(true);
    const created = await base44.entities.SLAPolicy.create(newForm);
    setPolicies(prev => [...prev, created]);
    setAddingNew(false);
    setNewForm({ ...EMPTY_POLICY });
    setSaving(false);
  };

  const PolicyForm = ({ form, setForm }) => (
    <div className="space-y-4">
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Policy Name *</label>
        <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Standard SLA" className="max-w-xs" />
      </div>
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-2 block">Response Times (hours)</label>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {PRIORITIES.map(p => (
            <div key={p}>
              <label className="text-xs text-muted-foreground capitalize mb-1 block">{p}</label>
              <Input
                type="number" min="0" step="0.5"
                value={form[`response_time_${p}`] ?? ""}
                onChange={e => setForm(f => ({ ...f, [`response_time_${p}`]: parseFloat(e.target.value) || 0 }))}
                className="h-8 text-sm"
              />
            </div>
          ))}
        </div>
      </div>
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-2 block">Resolution Times (hours)</label>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {PRIORITIES.map(p => (
            <div key={p}>
              <label className="text-xs text-muted-foreground capitalize mb-1 block">{p}</label>
              <Input
                type="number" min="0" step="0.5"
                value={form[`resolution_time_${p}`] ?? ""}
                onChange={e => setForm(f => ({ ...f, [`resolution_time_${p}`]: parseFloat(e.target.value) || 0 }))}
                className="h-8 text-sm"
              />
            </div>
          ))}
        </div>
      </div>
      <div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.business_hours_only || false}
            onChange={e => setForm(f => ({ ...f, business_hours_only: e.target.checked }))}
            className="h-4 w-4 rounded border-input"
          />
          <span className="text-sm text-foreground">Business hours only</span>
        </label>
      </div>
    </div>
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-foreground">SLA Policies</h2>
        {!addingNew && (
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => { setAddingNew(true); setNewForm({ ...EMPTY_POLICY }); }}>
            <Plus className="h-4 w-4 mr-1" /> Add Policy
          </Button>
        )}
      </div>

      {/* New policy form */}
      {addingNew && (
        <div className="bg-card border border-blue-300 dark:border-blue-700 rounded-xl p-5 mb-4 shadow-sm">
          <h3 className="text-sm font-semibold text-foreground mb-4">New Policy</h3>
          <PolicyForm form={newForm} setForm={setNewForm} />
          <div className="flex gap-2 mt-4">
            <Button size="sm" onClick={createPolicy} disabled={saving || !newForm.name.trim()} className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
              <Check className="h-3.5 w-3.5" /> {saving ? "Creating..." : "Create Policy"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setAddingNew(false)}>
              <X className="h-3.5 w-3.5 mr-1" /> Cancel
            </Button>
          </div>
        </div>
      )}

      {policies.length === 0 && !addingNew && (
        <p className="text-sm text-muted-foreground bg-muted rounded-xl p-4">No SLA policies configured yet.</p>
      )}

      <div className="space-y-3">
        {policies.map(policy => (
          <div key={policy.id} className="bg-card border border-border rounded-xl p-4">
            {editingId === policy.id ? (
              <>
                <PolicyForm form={editForm} setForm={setEditForm} />
                <div className="flex gap-2 mt-4">
                  <Button size="sm" onClick={saveEdit} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
                    <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={cancelEdit}>
                    <X className="h-3.5 w-3.5 mr-1" /> Cancel
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-foreground">{policy.name}</h3>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => startEdit(policy)} className="h-7 gap-1.5 text-xs">
                      <Pencil className="h-3 w-3" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => deletePolicy(policy.id)} className="h-7 text-red-500 hover:text-red-600 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2">Response Times</p>
                    <div className="grid grid-cols-2 gap-2">
                      {PRIORITIES.map(p => (
                        <div key={p} className="bg-muted rounded-lg px-3 py-2">
                          <p className="text-[10px] text-muted-foreground capitalize">{p}</p>
                          <p className="text-sm font-bold text-foreground">{policy[`response_time_${p}`] ?? "—"}h</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2">Resolution Times</p>
                    <div className="grid grid-cols-2 gap-2">
                      {PRIORITIES.map(p => (
                        <div key={p} className="bg-muted rounded-lg px-3 py-2">
                          <p className="text-[10px] text-muted-foreground capitalize">{p}</p>
                          <p className="text-sm font-bold text-foreground">{policy[`resolution_time_${p}`] ?? "—"}h</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${policy.business_hours_only ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" : "bg-muted text-muted-foreground"}`}>
                    {policy.business_hours_only ? "Business Hours Only" : "24/7"}
                  </span>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}