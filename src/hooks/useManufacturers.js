import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

let cache = null;

export function useManufacturers() {
  const [manufacturers, setManufacturers] = useState(cache || []);

  useEffect(() => {
    if (cache) return;
    base44.entities.AppSetting.filter({ key: "manufacturers" }).then(rows => {
      if (rows[0]) {
        try {
          const list = JSON.parse(rows[0].value) || [];
          cache = list.sort((a, b) => a.localeCompare(b));
          setManufacturers(cache);
        } catch {
          cache = [];
          setManufacturers([]);
        }
      }
    });
  }, []);

  return manufacturers;
}