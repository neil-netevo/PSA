import { ExternalLink, Monitor, Shield, Server } from "lucide-react";
import { Button } from "@/components/ui/button";

const RMM_URL = "https://agent.clickitservice.co.uk";

export default function NetLockRMM() {
  return (
    <div className="flex flex-col items-center justify-center h-full p-8 text-center">
      <div className="bg-card border border-border rounded-2xl p-10 max-w-md w-full shadow-sm space-y-6">
        <div className="flex items-center justify-center w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-2xl mx-auto">
          <Server className="h-8 w-8 text-blue-600" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-foreground">NetLock RMM Console</h2>
          <p className="text-sm text-muted-foreground mt-2">
            The NetLock RMM server blocks embedding in iframes for security reasons. Click below to open the full console in a new tab.
          </p>
        </div>
        <div className="space-y-2 text-left bg-muted/50 rounded-xl p-4 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Shield className="h-4 w-4 text-green-500 flex-shrink-0" />
            <span>Secure connection via HTTPS</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Monitor className="h-4 w-4 text-blue-500 flex-shrink-0" />
            <span className="font-mono text-xs break-all">{RMM_URL}</span>
          </div>
        </div>
        <Button
          className="w-full bg-blue-600 hover:bg-blue-700 text-white gap-2"
          onClick={() => window.open(RMM_URL, "_blank")}
        >
          <ExternalLink className="h-4 w-4" />
          Open NetLock RMM Console
        </Button>
      </div>
    </div>
  );
}