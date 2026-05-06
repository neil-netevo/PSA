import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

let cached = null; // module-level cache so we only fetch once per session

export function useTillMode() {
  const [isTillMode, setIsTillMode] = useState(cached ?? false);

  useEffect(() => {
    if (cached !== null) {
      // Apply cached value immediately
      document.body.classList.toggle("till-mode", cached);
      return;
    }
    base44.entities.AppSetting.filter({ key: "till_mode", category: "printer_config" }).then(rows => {
      const val = rows.length > 0 && rows[0].value === "true";
      cached = val;
      setIsTillMode(val);
      document.body.classList.toggle("till-mode", val);
    }).catch(() => {});
  }, []);

  return { isTillMode };
}