import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ThirdPartyRepairSection({ ticket }) {
  const [repairs, setRepairs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({});

  useEffect(() => {
    if (!ticket?.id) return;
    loadRepairs();
  }, [ticket?.id]);

  const loadRepairs = async () => {
    setLoading(true);
    const data = await base44.entities.ThirdPartyRepair.filter({ ticket_id: ticket.id }).catch(() => []);
    setRepairs(data);
    setLoading(false);
  };

  const startNew = () => {
    setForm({
      ticket_id: ticket.id,
      sent_date: new Date().toISOString().split("T")[0],
      status: "sent",
    });
    setEditingId("new");
  };

  const startEdit = (repair) => {
    setForm({ ...repair });
    setEditingId(repair.id);
  };

  const save = async () => {
    if (!form.vendor_name?.trim()) return;
    if (editingId === "new") {
      const created = await base44.entities.ThirdPartyRepair.create(form);
      setRepairs(prev => [...prev, created]);
    } else {
      await base44.entities.ThirdPartyRepair.update(editingId, form);
      setRepairs(prev => prev.map(r => r.id === editingId ? { ...r, ...form } : r));
    }
    setEditingId(null);
    setForm({});
  };

  const remove = async (id) => {
    if (!confirm("Delete this third-party repair record?")) return;
    await base44.entities.ThirdPartyRepair.delete(id);
    setRepairs(prev => prev.filter(r => r.id !== id));
  };

  const totalThirdPartyCost = repairs.reduce((sum, r) => sum + (parseFloat(r.cost) || 0), 0);

  if (loading) return <div className="text-xs text-muted-foreground">Loading repairs...</div>;

  return (
    <div className="space-y-3 max-h-96 overflow-y-auto pr-2">
      {editingId && (
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/30 rounded-lg p-4 space-y-3">
          <h4 className="text-sm font-semibold text-foreground">
            {editingId === "new" ? "Add Third-Party Repair" : "Edit Repair"}
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Vendor Name *"
              value={form.vendor_name || ""}
              onChange={e => setForm(f => ({ ...f, vendor_name: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <input
              type="text"
              placeholder="Contact Info"
              value={form.vendor_contact || ""}
              onChange={e => setForm(f => ({ ...f, vendor_contact: e.target.value }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <input
              type="date"
              value={form.sent_date || ""}
              onChange={e => setForm(f => ({ ...f, sent_date: e.target.value }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <textarea
              placeholder="Equipment Description"
              value={form.equipment_description || ""}
              onChange={e => setForm(f => ({ ...f, equipment_description: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none h-16"
            />
            <textarea
              placeholder="Repair Issue"
              value={form.repair_issue || ""}
              onChange={e => setForm(f => ({ ...f, repair_issue: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none h-16"
            />
            <input
              type="date"
              placeholder="Expected Return"
              value={form.expected_return_date || ""}
              onChange={e => setForm(f => ({ ...f, expected_return_date: e.target.value }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <input
              type="number"
              placeholder="Cost (£)"
              step="0.01"
              value={form.cost || ""}
              onChange={e => setForm(f => ({ ...f, cost: parseFloat(e.target.value) || 0 }))}
              className="bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <select
              value={form.status || "sent"}
              onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="sent">Sent</option>
              <option value="in_repair">In Repair</option>
              <option value="returned">Returned</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <input
              type="text"
              placeholder="Tracking Number"
              value={form.tracking_number || ""}
              onChange={e => setForm(f => ({ ...f, tracking_number: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <textarea
              placeholder="Notes"
              value={form.notes || ""}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              className="col-span-2 bg-background border border-input rounded px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none h-12"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => { setEditingId(null); setForm({}); }} className="h-7 text-xs">
              Cancel
            </Button>
            <Button size="sm" onClick={save} disabled={!form.vendor_name?.trim()} className="h-7 text-xs bg-blue-600 hover:bg-blue-700">
              Save Repair
            </Button>
          </div>
        </div>
      )}

      {repairs.length === 0 && !editingId ? (
        <div className="text-center py-6 text-sm text-muted-foreground">
          No third-party repairs tracked yet.
          <Button size="sm" variant="ghost" onClick={startNew} className="gap-1 h-6 text-xs ml-2">
            <Plus className="h-3 w-3" /> Add One
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {repairs.map(repair => (
            <div key={repair.id} className="border border-border rounded-lg p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <p className="text-sm font-semibold text-foreground">{repair.vendor_name}</p>
                    <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                      repair.status === "returned" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                      repair.status === "cancelled" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                      repair.status === "in_repair" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                      "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                    }`}>{repair.status}</span>
                  </div>
                  {repair.equipment_description && <p className="text-xs text-muted-foreground mb-1">{repair.equipment_description}</p>}
                  {repair.vendor_contact && <p className="text-xs text-muted-foreground mb-1">Contact: {repair.vendor_contact}</p>}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    {repair.sent_date && <span>Sent: {new Date(repair.sent_date).toLocaleDateString("en-GB")}</span>}
                    {repair.expected_return_date && <span>Expected: {new Date(repair.expected_return_date).toLocaleDateString("en-GB")}</span>}
                    {repair.tracking_number && <span>Tracking: {repair.tracking_number}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <span className="text-sm font-bold text-foreground">£{(repair.cost || 0).toFixed(2)}</span>
                  <button onClick={() => startEdit(repair)} className="text-muted-foreground hover:text-blue-500 transition-colors p-1">
                    ✏️
                  </button>
                  <button onClick={() => remove(repair.id)} className="text-muted-foreground hover:text-red-500 transition-colors p-1">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {repairs.length > 0 && !editingId && (
        <Button size="sm" variant="outline" onClick={startNew} className="gap-1 text-xs h-7 w-full">
          <Plus className="h-3.5 w-3.5" /> Add Another Repair
        </Button>
      )}

      {repairs.length > 0 && (
        <div className="flex justify-end gap-4 text-sm border-t border-border pt-2">
          <span className="text-muted-foreground">Total Third-Party Cost: <span className="font-bold text-foreground">£{totalThirdPartyCost.toFixed(2)}</span></span>
        </div>
      )}
    </div>
  );
}