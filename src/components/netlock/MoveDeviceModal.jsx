import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export default function MoveDeviceModal({ device, tenants, onClose, onMoved }) {
  const [selectedTenant, setSelectedTenant] = useState("");
  const [syncAfterMove, setSyncAfterMove] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const handleMove = async () => {
    if (!selectedTenant) return;
    setLoading(true);
    try {
      const moveRes = await base44.functions.invoke("netlockRMM", {
        action: "move_device",
        deviceId: device.id,
        newTenantId: selectedTenant,
      });
      setResult(moveRes.data);
      
      if (syncAfterMove) {
        await base44.functions.invoke("netlockSync", { tenantId: selectedTenant });
      }
      
      setTimeout(() => {
        onMoved?.();
        onClose();
      }, 1500);
    } catch (err) {
      setResult({ success: false, error: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-card border border-border rounded-xl p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Move Device</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        {result ? (
          <div className={`rounded-lg p-4 ${result.success ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
            <p className="font-medium text-sm">
              {result.success ? "Device moved successfully!" : "Move failed"}
            </p>
            {result.error && <p className="text-xs mt-1">{result.error}</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-muted-foreground mb-2">Current Device</p>
              <p className="text-sm font-semibold">{device.device_name}</p>
              <p className="text-xs text-muted-foreground">{device.tenant_name}</p>
            </div>

            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">Move to Tenant</label>
              <select
                value={selectedTenant}
                onChange={(e) => setSelectedTenant(e.target.value)}
                className="w-full border border-input bg-background rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Select a tenant...</option>
                {tenants?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name_decoded || t.name}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={syncAfterMove}
                onChange={(e) => setSyncAfterMove(e.target.checked)}
                className="rounded"
              />
              <span className="text-sm text-muted-foreground">Sync with NetLock after move</span>
            </label>

            <div className="flex gap-2 pt-4">
              <Button variant="outline" onClick={onClose} disabled={loading} className="flex-1">
                Cancel
              </Button>
              <Button
                onClick={handleMove}
                disabled={!selectedTenant || loading}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
              >
                {loading ? "Moving..." : "Move Device"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}