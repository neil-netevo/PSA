import { useState } from "react";
import { X, ArrowRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";

export default function MoveDeviceModal({ device, tenants, onClose, onMoved }) {
  const [selectedTenant, setSelectedTenant] = useState("");
  const [moving, setMoving] = useState(false);
  const [syncAfter, setSyncAfter] = useState(true);
  const [message, setMessage] = useState("");

  const handleMove = async () => {
    if (!selectedTenant || selectedTenant === device.tenant_id) {
      setMessage("Please select a different tenant");
      return;
    }

    setMoving(true);
    setMessage("");
    try {
      const res = await base44.functions.invoke("netlockRMM", {
        action: "move_device",
        deviceId: device.id,
        newTenantId: selectedTenant,
      });

      if (res.data?.success) {
        setMessage("Device moved successfully");
        if (syncAfter) {
          setMessage("Device moved. Syncing with NetLock...");
          await base44.functions.invoke("netlockSync", {});
        }
        setTimeout(() => {
          onMoved?.();
          onClose();
        }, 1500);
      } else {
        setMessage(res.data?.error || "Failed to move device");
      }
    } catch (err) {
      setMessage(err.message || "Error moving device");
    }
    setMoving(false);
  };

  const currentTenant = tenants.find(t => String(t.id) === String(device.tenant_id));
  const newTenant = tenants.find(t => String(t.id) === selectedTenant);

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl w-full max-w-sm shadow-xl" onClick={e => e.stopPropagation()}>
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold">Move Device to Tenant</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-2">Device</p>
            <div className="bg-muted rounded-lg p-3">
              <p className="font-medium text-sm">{device.device_name || `Device ${device.id}`}</p>
              <p className="text-xs text-muted-foreground mt-1">{device.platform}</p>
            </div>
          </div>

          {/* From - To */}
          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">Current Tenant</p>
            <div className="bg-muted rounded-lg p-3">
              <p className="text-sm">{currentTenant?.name_decoded || currentTenant?.name || device.tenant_name || "Unknown"}</p>
            </div>

            <div className="flex justify-center py-2">
              <ArrowRight className="h-4 w-4 text-muted-foreground rotate-90" />
            </div>

            <p className="text-sm font-medium text-muted-foreground">New Tenant</p>
            <select
              value={selectedTenant}
              onChange={e => setSelectedTenant(e.target.value)}
              className="w-full border border-input bg-background rounded-lg px-3 py-2 text-sm"
            >
              <option value="">Select a tenant...</option>
              {tenants.filter(t => String(t.id) !== String(device.tenant_id)).map(t => (
                <option key={t.id} value={t.id}>
                  {t.name_decoded || t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Sync checkbox */}
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={syncAfter}
              onChange={e => setSyncAfter(e.target.checked)}
              className="rounded"
              disabled={moving}
            />
            <span className="text-sm text-muted-foreground">Sync with NetLock after move</span>
          </label>

          {/* Message */}
          {message && (
            <div className={`rounded-lg p-3 text-sm ${
              message.includes("success") ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"
            }`}>
              {message}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-2 p-4 border-t border-border">
          <Button variant="outline" onClick={onClose} disabled={moving} className="flex-1">
            Cancel
          </Button>
          <Button
            onClick={handleMove}
            disabled={moving || !selectedTenant}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2"
          >
            {moving ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" /> Moving...
              </>
            ) : (
              "Move Device"
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}