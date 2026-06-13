import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldCheck, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const INVOICE_STATUSES = ["Draft", "Sent", "Overdue", "Partial", "Paid", "Cancelled", "Writeoff"];

export default function BulkAmendStatusModal({ selectedIds, onClose, onSaved, currentUser }) {
  const [email, setEmail] = useState(currentUser?.email || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newStatus, setNewStatus] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!newStatus) { setError("Please select a new status."); return; }
    if (!email || !password) { setError("Please enter your email and password."); return; }

    setError("");
    setVerifying(true);
    try {
      const res = await base44.functions.invoke("verifyStaffPassword", { email, password });
      if (!res.data?.verified) {
        setError(res.data?.error || "Invalid credentials. Access denied.");
        setVerifying(false);
        return;
      }
    } catch (err) {
      setError("Verification failed: " + err.message);
      setVerifying(false);
      return;
    }
    setVerifying(false);

    // Verified — apply bulk status update
    setSaving(true);
    try {
      await Promise.all(selectedIds.map(id => base44.entities.Invoice.update(id, { status: newStatus })));
      onSaved(newStatus);
    } catch (err) {
      setError("Failed to update invoices: " + err.message);
    }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 space-y-5" style={{ colorScheme: "light" }}>
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="h-5 w-5 text-orange-600" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Bulk Amend Invoice Status</h2>
            <p className="text-xs text-slate-500">{selectedIds.length} invoice{selectedIds.length !== 1 ? "s" : ""} selected</p>
          </div>
        </div>

        {/* Warning */}
        <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
          <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-amber-700">This action will update the status of all selected invoices. Staff authentication is required to proceed.</p>
        </div>

        {/* New Status */}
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

        {/* Staff Auth */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">Staff Authentication</p>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-600">Email</label>
            <Input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com"
              className="text-black bg-white border-slate-300"
              style={{ colorScheme: "light" }}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-600">Password</label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="pr-9 text-black bg-white border-slate-300"
                style={{ colorScheme: "light" }}
                onKeyDown={e => e.key === "Enter" && handleSubmit()}
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
        )}

        <div className="flex gap-3 justify-end pt-1">
          <Button variant="outline" onClick={onClose} disabled={saving || verifying}>Cancel</Button>
          <Button
            onClick={handleSubmit}
            disabled={saving || verifying}
            className="bg-orange-600 hover:bg-orange-700 text-white"
          >
            {verifying ? "Verifying..." : saving ? "Updating..." : `Update ${selectedIds.length} Invoice${selectedIds.length !== 1 ? "s" : ""}`}
          </Button>
        </div>
      </div>
    </div>
  );
}