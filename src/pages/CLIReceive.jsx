import { useEffect } from "react";
import { base44 } from "@/api/base44Client";

// Lightweight page opened by HiHi phone system via browser popup.
// URL: https://your-app.base44.app/cli-receive?cli=07770740994
// Stores the caller number via backend function then closes the window.
export default function CLIReceive() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callerRaw = params.get("cli") || params.get("from") || params.get("number") || params.get("caller");

    if (callerRaw) {
      const from = callerRaw.replace(/\s+/g, "").replace(/-/g, "");
      // Use the incomingCall function's simulate action (no auth required path)
      // but we call it as a raw fetch with the webhook format so no auth needed
      fetch(`https://api.base44.com/api/apps/${import.meta.env.VITE_BASE44_APP_ID}/functions/incomingCall`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cli: from }),
      }).catch(() => {});
    }

    // Close after short delay to let the fetch fire
    setTimeout(() => window.close(), 1500);
  }, []);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", fontFamily: "sans-serif", color: "#666" }}>
      <p style={{ fontSize: "14px" }}>Processing call... this window will close automatically.</p>
    </div>
  );
}