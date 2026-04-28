import { useEffect } from "react";
import { base44 } from "@/api/base44Client";

export default function CLIReceive() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callerRaw = params.get("cli") || params.get("from") || params.get("number") || params.get("caller");

    if (callerRaw) {
      const from = callerRaw.replace(/\s+/g, "").replace(/-/g, "");
      // Call incomingCall function via SDK and close immediately after
      base44.functions.invoke("incomingCall", { action: "webhook", cli: from })
        .catch(() => {})
        .finally(() => window.close());
    } else {
      window.close();
    }
  }, []);

  return null;
}