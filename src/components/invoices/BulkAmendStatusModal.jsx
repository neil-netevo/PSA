import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

const INVOICE_STATUSES = ["Draft", "Sent", "Overdue", "Partial", "Paid", "Cancelled", "Write-Off"];

export default function BulkAmendStatusModal({ selectedIds, onClose, onSaved }) {
  const [newStatus, setNewStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!newStatus) { setError("Please select a new status."); return; }
    setSaving(true);
    try {
      await Promise.all(selectedIds.map(id => base44.entities.Invoice.update(id, { status: newStatus })));
      onSaved(newStatus);
    } catch (err) {
      setError("Failed to update invoices: " + err.message);
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4">
      <div className="keep-light bg-white rounded-xl shadow-2xl max-w-sm w-full p-6 space-y-5" style={{ colorScheme: "light" }}>
        <div>
          <h2 className="text-base font-bold text-slate-900">Bulk Amend Invoice Status</h2>
          <p className="text-xs text-slate-500 mt-0.5">{selectedIds.length} invoice{selectedIds.length !== 1 ? "s" : ""} selected</p>
        </div>

        <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
          <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-amber-700">This will update the status of all selected invoices.</p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-700 uppercase tracking-wide">New Status</label>
          <select
            value={newStatus}
            onChange={e => setNewStatus(e.target.value)}
            className="w-full h-10 border border-slate-300 rounded-lg px-3 text-sm text-black bg-white"
          >
            <option value="">— Select status —</option>
            {INVOICE_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
        )}

        <div className="flex gap-3 justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            onClick={handleSubmit}
            disabled={saving}
            className="bg-orange-600 hover:bg-orange-700 text-white"
          >
            {saving ? "Updating..." : `Update ${selectedIds.length} Invoice${selectedIds.length !== 1 ? "s" : ""}`}
          </Button>
        </div>
      </div>
    </div>
  );
}