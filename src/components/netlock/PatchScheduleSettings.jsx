import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Clock, Save, Loader2, CheckCircle2, AlertTriangle, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PatchScheduleSettings() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState({});
  const [saved, setSaved] = useState({});
  const [error, setError] = useState(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        // Load only clients that have a NetLock tenant linked
        const all = await base44.entities.Client.filter({ netlock_tenant_id: { $exists: true } });
        setClients(all.filter(c => c.netlock_tenant_id));
      } catch (e) {
        setError(e.message);
      }
      setLoading(false);
    };
    load();
  }, []);

  const updateLocal = (id, field, value) => {
    setClients(cs => cs.map(c => c.id === id ? { ...c, [field]: value } : c));
  };

  const handleSave = async (client) => {
    setSaving(s => ({ ...s, [client.id]: true }));
    try {
      await base44.entities.Client.update(client.id, {
        patch_out_of_hours: client.patch_out_of_hours || false,
        patch_window_start: client.patch_window_start || "20:00",
        patch_window_end: client.patch_window_end || "06:00",
      });
      setSaved(s => ({ ...s, [client.id]: true }));
      setTimeout(() => setSaved(s => ({ ...s, [client.id]: false })), 2000);
    } catch (e) {
      setError(e.message);
    }
    setSaving(s => ({ ...s, [client.id]: false }));
  };

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
    </div>
  );

  if (error) return (
    <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
      <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
      <p>{error}</p>
    </div>
  );

  if (!clients.length) return (
    <div className="text-center py-12 text-muted-foreground text-sm">
      <Moon className="h-10 w-10 mx-auto mb-3 opacity-20" />
      <p>No clients with NetLock RMM linked found.</p>
      <p className="text-xs mt-1">Link a NetLock Tenant ID to a client to configure patch windows.</p>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800">
        <Clock className="h-4 w-4 flex-shrink-0 mt-0.5" />
        <span>When <strong>Out of Hours</strong> is enabled, the automated patch job will only install approved patches for that client during the configured window. Times are in Europe/London timezone.</span>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Client</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">NetLock Tenant</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Out of Hours Only</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Window Start</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Window End</th>
              <th className="px-4 py-3 w-20" />
            </tr>
          </thead>
          <tbody>
            {clients.map(c => (
              <tr key={c.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                <td className="px-4 py-3 font-medium text-foreground">{c.company_name}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground font-mono">{c.netlock_tenant_id}</td>
                <td className="px-4 py-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={!!c.patch_out_of_hours}
                      onChange={e => updateLocal(c.id, "patch_out_of_hours", e.target.checked)}
                    />
                    <span className="text-xs text-muted-foreground">
                      {c.patch_out_of_hours ? <span className="flex items-center gap-1 text-indigo-700"><Moon className="h-3 w-3" /> Enabled</span> : "Disabled"}
                    </span>
                  </label>
                </td>
                <td className="px-4 py-3">
                  <input
                    type="time"
                    value={c.patch_window_start || "20:00"}
                    disabled={!c.patch_out_of_hours}
                    onChange={e => updateLocal(c.id, "patch_window_start", e.target.value)}
                    className="border border-input bg-background rounded-md px-2 py-1 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="time"
                    value={c.patch_window_end || "06:00"}
                    disabled={!c.patch_out_of_hours}
                    onChange={e => updateLocal(c.id, "patch_window_end", e.target.value)}
                    className="border border-input bg-background rounded-md px-2 py-1 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                </td>
                <td className="px-4 py-3">
                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => handleSave(c)} disabled={saving[c.id]}>
                    {saving[c.id] ? <Loader2 className="h-3 w-3 animate-spin" /> : saved[c.id] ? <CheckCircle2 className="h-3 w-3 text-green-500" /> : <Save className="h-3 w-3" />}
                    {saved[c.id] ? "Saved" : "Save"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}