import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Monitor, ExternalLink, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

function openWithAutoLogin(url, username, password) {
  const cleanUrl = url.replace(/\/$/, "");
  // Try to detect login endpoint — MeshCentral/NetLock use root POST
  const win = window.open("", "_blank");
  if (!win) return;
  win.document.write(`
    <html><body>
      <form id="f" method="POST" action="${cleanUrl}/">
        <input name="username" value="${username}" />
        <input name="password" value="${password}" />
      </form>
      <script>document.getElementById('f').submit();<\/script>
    </body></html>
  `);
  win.document.close();
}

export default function RemoteDesktopModal({ node, onClose }) {
  const [server, setServer] = useState(null);
  const [iframeError, setIframeError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "rmm_server" }).then(s => {
      const parsed = s.map(r => ({ ...r, ...(r.value ? JSON.parse(r.value) : {}) }));
      setServer(parsed[0] || null);
      setLoading(false);
    });
  }, []);

  const remoteUrl = server ? server.url.replace(/\/$/, "") : null;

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
        </div>
        <div className="flex items-center gap-2">
          {remoteUrl && (
            <>
              {server?.username && server?.password ? (
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1"
                  onClick={() => openWithAutoLogin(remoteUrl, server.username, server.password)}>
                  <ExternalLink className="h-3.5 w-3.5" /> Open (Auto-Login)
                </Button>
              ) : (
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1"
                  onClick={() => window.open(remoteUrl, "_blank")}>
                  <ExternalLink className="h-3.5 w-3.5" /> Open in new tab
                </Button>
              )}
            </>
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
        ) : !server ? (
          <div className="flex flex-col items-center justify-center h-full text-white gap-4">
            <AlertTriangle className="h-10 w-10 text-yellow-400" />
            <p className="text-lg font-semibold">No RMM Server Configured</p>
            <p className="text-sm text-gray-400">Go to Settings → RMM Servers to add your NetLock server.</p>
          </div>
        ) : iframeError ? (
          <div className="flex flex-col items-center justify-center h-full text-white gap-4 text-center px-8">
            <AlertTriangle className="h-10 w-10 text-yellow-400" />
            <p className="text-lg font-semibold">Iframe Blocked by Server</p>
            <p className="text-sm text-gray-400 max-w-md">
              The NetLock server's security policy (X-Frame-Options / CSP) is blocking iframe embedding.
              Use the button below to open the console in a new tab.
            </p>
            <Button className="bg-blue-600 hover:bg-blue-700 gap-2 mt-2"
              onClick={() => server?.username && server?.password
                ? openWithAutoLogin(remoteUrl, server.username, server.password)
                : window.open(remoteUrl, "_blank")
              }>
              <ExternalLink className="h-4 w-4" /> Open NetLock Console
            </Button>
          </div>
        ) : (
          <iframe
            src={remoteUrl}
            className="w-full h-full border-0"
            title="NetLock RMM Remote Desktop"
            allow="clipboard-read; clipboard-write; fullscreen"
            onError={() => setIframeError(true)}
          />
        )}
      </div>
    </div>
  );
}