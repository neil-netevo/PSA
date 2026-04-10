import { useState } from "react";
import { Shield, ChevronDown, ChevronRight, RefreshCw, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { base44 } from "@/api/base44Client";

export default function RMMPatching({ devices, loading }) {
  const [expandedDevice, setExpandedDevice] = useState(null);
  const [patchData, setPatchData] = useState({}); // deviceId -> { loading, patches }
  const [installingFor, setInstallingFor] = useState(null);
  const [selectedPatches, setSelectedPatches] = useState({}); // deviceId -> [ids]

  const onlineDevices = devices.filter(d => d.online === 1);

  const loadPatches = async (deviceId) => {
    if (patchData[deviceId]?.patches) { setExpandedDevice(deviceId); return; }
    setPatchData(prev => ({ ...prev, [deviceId]: { loading: true, patches: [] } }));
    setExpandedDevice(deviceId);
    try {
      const res = await base44.functions.invoke("netlockRMM", { action: "get_patches", nodeId: deviceId });
      const patches = res.data?.patches || [];
      setPatchData(prev => ({ ...prev, [deviceId]: { loading: false, patches } }));
    } catch (_) {
      setPatchData(prev => ({ ...prev, [deviceId]: { loading: false, patches: [] } }));
    }
  };

  const toggleDevice = (deviceId) => {
    if (expandedDevice === deviceId) setExpandedDevice(null);
    else loadPatches(deviceId);
  };

  const togglePatch = (deviceId, patchId) => {
    setSelectedPatches(prev => {
      const current = prev[deviceId] || [];
      const next = current.includes(patchId) ? current.filter(x => x !== patchId) : [...current, patchId];
      return { ...prev, [deviceId]: next };
    });
  };

  const installPatches = async (deviceId) => {
    const ids = selectedPatches[deviceId] || [];
    if (!ids.length) return;
    setInstallingFor(deviceId);
    await base44.functions.invoke("netlockRMM", { action: "install_patches", nodeId: deviceId, patchIds: ids });
    setInstallingFor(null);
    setSelectedPatches(prev => ({ ...prev, [deviceId]: [] }));
    // reload patches
    setPatchData(prev => ({ ...prev, [deviceId]: undefined }));
    loadPatches(deviceId);
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold">Patch Management</h2>
          <p className="text-sm text-muted-foreground">{onlineDevices.length} online device{onlineDevices.length !== 1 ? "s" : ""} available for patching</p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">{[1,2,3].map(i => <div key={i} className="h-14 bg-muted rounded-lg animate-pulse" />)}</div>
      ) : onlineDevices.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Shield className="h-12 w-12 mx-auto mb-3 opacity-20" />
          <p>No online devices available</p>
        </div>
      ) : (
        <div className="space-y-2">
          {devices.map(d => {
            const isExpanded = expandedDevice === d.id;
            const data = patchData[d.id];
            const patches = data?.patches || [];
            const selected = selectedPatches[d.id] || [];
            const isOnline = d.online === 1;
            const critCount = patches.filter(p => /critical/i.test(p.severity || "")).length;

            return (
              <div key={d.id} className="border border-border rounded-xl overflow-hidden bg-card">
                <div className="flex items-center gap-3 p-3 cursor-pointer hover:bg-muted/30" onClick={() => toggleDevice(d.id)}>
                  {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                  <div className={`h-2 w-2 rounded-full flex-shrink-0 ${isOnline ? "bg-green-500" : "bg-slate-300"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{d.device_name}</p>
                    <p className="text-xs text-muted-foreground">{d.tenant_name}</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {data && !data.loading && (
                      <>
                        {critCount > 0 && (
                          <Badge className="bg-red-100 text-red-700 border-red-200 text-xs">{critCount} critical</Badge>
                        )}
                        <Badge variant="outline" className="text-xs">{patches.length} patch{patches.length !== 1 ? "es" : ""}</Badge>
                      </>
                    )}
                    {!isOnline && <Badge variant="outline" className="text-xs text-muted-foreground">Offline</Badge>}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-border bg-muted/20 p-3 space-y-2">
                    {data?.loading ? (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground py-4 justify-center">
                        <RefreshCw className="h-4 w-4 animate-spin" /> Loading patches...
                      </div>
                    ) : patches.length === 0 ? (
                      <div className="text-center py-6 text-muted-foreground text-sm flex flex-col items-center gap-2">
                        <Shield className="h-8 w-8 text-green-400" />
                        Device is up to date
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between">
                          <p className="text-xs text-muted-foreground">{patches.length} patch{patches.length !== 1 ? "es" : ""} available</p>
                          {selected.length > 0 && (
                            <Button size="sm" className="h-7 text-xs gap-1 bg-blue-600 hover:bg-blue-700 text-white"
                              disabled={installingFor === d.id} onClick={() => installPatches(d.id)}>
                              {installingFor === d.id ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Shield className="h-3 w-3" />}
                              Install {selected.length}
                            </Button>
                          )}
                        </div>
                        <div className="space-y-1 max-h-64 overflow-y-auto">
                          {patches.map((p, i) => {
                            const id = p.id || p.kb || i;
                            const isSel = selected.includes(id);
                            const isCrit = /critical/i.test(p.severity || "");
                            return (
                              <div key={i} onClick={() => togglePatch(d.id, id)}
                                className={`flex items-center gap-3 p-2 rounded-lg cursor-pointer text-xs transition-colors ${isSel ? "bg-blue-50 border border-blue-200 dark:bg-blue-950/30" : "hover:bg-muted/50"}`}>
                                <input type="checkbox" checked={isSel} readOnly className="flex-shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <p className="font-medium truncate">{p.title || p.name || p.kb || `Patch ${i+1}`}</p>
                                  <p className="text-muted-foreground">{[p.kb, p.category].filter(Boolean).join(" · ")}</p>
                                </div>
                                {p.severity && (
                                  <Badge className={`text-xs flex-shrink-0 ${isCrit ? "bg-red-100 text-red-700" : "bg-muted text-muted-foreground"}`}>{p.severity}</Badge>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}