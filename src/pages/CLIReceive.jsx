import { useEffect } from "react";

export default function CLIReceive() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callerRaw = params.get("cli") || params.get("from") || params.get("number") || params.get("caller");

    if (callerRaw) {
      const from = callerRaw.replace(/\s+/g, "").replace(/-/g, "");
      // Signal the main app instantly via localStorage
      localStorage.setItem("cli_incoming_" + Date.now(), JSON.stringify({ from, received_at: new Date().toISOString() }));
      // Trigger storage event for other tabs
      window.dispatchEvent(new StorageEvent('storage', { key: 'cli_call', newValue: from }));
    }

    window.close();
  }, []);

  return null;
}