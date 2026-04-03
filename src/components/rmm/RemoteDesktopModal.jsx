import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Monitor, ExternalLink, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function RemoteDesktopModal({ node, onClose }) {
  const [servers, setServers] = useState([]);
  const [selectedServer, setSelectedServer] = useState(null);
  const [iframeKey, setIframeKey] = useState(0);
  const [iframeError, setIframeError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "rmm_server" }).then(s => {
      const parsed = s.map(r => ({ ...r, ...(r.value ? JSON.parse(r.value) : {}) }));
      setServers(parsed);
      if (parsed.length > 0) setSelectedServer(parsed[0]);
      setLoading(false);
    });
  }, []);

  // Build the remote desktop URL based on server type
  const getRemoteUrl = (server, node) => {
    if (!server || !node) return null;
    const base = server.url.replace(/\/$/, "");
    if (server.type === "MeshCentral") {
      // MeshCentral iframe-compatible remote desktop URL
      return `${base}/control.html?login=${server.username || ""}&node=${node.rmm_node_id || node.id}&viewonly=0`;
    }
    // For NetLock and others - open in new tab only
    return null;
  };

  const remoteUrl = selectedServer ? getRemoteUrl(selectedServer, node) : null;

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-card border-b border-border flex-shrink-0">
        <div className="flex items-center gap-3">
          <Monitor className="h-5 w-5 text-blue-500" />
          <div>
            <span className="font-semibold text-foreground text-sm">{node?.name || "Remote Desktop"}</span>
            <span className="text-xs text-muted-foreground ml-2">{node?.ip_address}</span>
          </div>
          {servers.length > 1 && (
            <select
              value={selectedServer?.id || ""}
              onChange={e => { setSelectedServer(servers.find(s => s.id === e.target.value)); setIframeKey(k => k + 1); setIframeError(false); }}
              className="ml-2 text-xs bg-muted border border-border rounded px-2 py-1 text-foreground"
            >
              {servers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </div>
        <div className="flex items-center gap-2">
          {selectedServer && (
            <Button variant="outline" size="sm" className="h-8 text-xs gap-1"
              onClick={() => window.open(selectedServer.url, "_blank")}>
              <ExternalLink className="h-3.5 w-3.5" /> Open in new tab
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 bg-black relative">
        {loading ? (
          <div className="flex items-center justify-center h-full text-white gap-2">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading...
          </div>
        ) : servers.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-white gap-4">
            <AlertTriangle className="h-10 w-10 text-yellow-400" />
            <p className="text-lg font-semibold">No RMM Servers Configured</p>
            <p className="text-sm text-gray-400">Go to Settings → RMM Servers to add a server connection.</p>
          </div>
        ) : !remoteUrl ? (
          <div className="flex flex-col items-center justify-center h-full text-white gap-4 text-center px-8">
            <Monitor className="h-12 w-12 text-blue-400" />
            <p className="text-lg font-semibold">Remote Desktop — {selectedServer?.name}</p>
            <p className="text-sm text-gray-400 max-w-md">
              {selectedServer?.type === "NetLock"
                ? "NetLock RMM does not support iframe embedding. Use the button above to open the RMM console in a new tab, then navigate to the device for remote access."
                : "This server type does not support embedded remote desktop. Use the button above to open the console."}
            </p>
            <Button className="bg-blue-600 hover:bg-blue-700 gap-2 mt-2"
              onClick={() => window.open(selectedServer?.url, "_blank")}>
              <ExternalLink className="h-4 w-4" /> Open {selectedServer?.name}
            </Button>
          </div>
        ) : iframeError ? (
          <div className="flex flex-col items-center justify-center h-full text-white gap-4">
            <AlertTriangle className="h-10 w-10 text-red-400" />
            <p className="text-lg font-semibold">Connection Blocked</p>
            <p className="text-sm text-gray-400">The server's security policy blocks iframe embedding.</p>
            <Button className="bg-blue-600 hover:bg-blue-700 gap-2" onClick={() => window.open(remoteUrl, "_blank")}>
              <ExternalLink className="h-4 w-4" /> Open in new tab
            </Button>
          </div>
        ) : (
          <iframe
            key={iframeKey}
            src={remoteUrl}
            className="w-full h-full border-0"
            title="Remote Desktop"
            allow="clipboard-read; clipboard-write; fullscreen"
            onError={() => setIframeError(true)}
          />
        )}
      </div>
    </div>
  );
}