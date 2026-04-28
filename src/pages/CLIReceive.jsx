import { useEffect } from "react";

export default function CLIReceive() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callerRaw = params.get("cli") || params.get("from") || params.get("number") || params.get("caller");

    if (callerRaw) {
      const from = callerRaw.replace(/\s+/g, "").replace(/-/g, "");
      const key = "cli_incoming_" + Date.now();
      localStorage.setItem(key, JSON.stringify({ from, received_at: new Date().toISOString() }));
      // Wait for localStorage to flush, then close
      setTimeout(() => window.close(), 50);
    } else {
      window.close();
    }
  }, []);

  return null;
}