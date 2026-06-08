import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

export const ROW_HEIGHT_OPTIONS = [
  { value: "compact",     label: "Compact",     py: "py-1.5" },
  { value: "normal",      label: "Normal",       py: "py-2.5" },
  { value: "comfortable", label: "Comfortable",  py: "py-4"   },
];

const SETTING_KEY = "row_height";
const DEFAULT_VALUE = "normal";

let cachedValue = null;
let listeners = [];

function notify(val) {
  cachedValue = val;
  listeners.forEach(fn => fn(val));
}

export async function saveRowHeight(value) {
  notify(value);
  const existing = await base44.entities.AppSetting.filter({ key: SETTING_KEY }, "-created_date", 1);
  if (existing.length > 0) {
    await base44.entities.AppSetting.update(existing[0].id, { value });
  } else {
    await base44.entities.AppSetting.create({ key: SETTING_KEY, value });
  }
}

export function useRowHeight() {
  const [value, setValue] = useState(cachedValue || DEFAULT_VALUE);

  useEffect(() => {
    const listener = (val) => setValue(val);
    listeners.push(listener);

    if (!cachedValue) {
      base44.auth.isAuthenticated().then(authed => {
        if (!authed) return;
        base44.entities.AppSetting.filter({ key: SETTING_KEY }, "-created_date", 1).then(res => {
          const v = res[0]?.value || DEFAULT_VALUE;
          notify(v);
        });
      });
    }

    return () => { listeners = listeners.filter(l => l !== listener); };
  }, []);

  const option = ROW_HEIGHT_OPTIONS.find(o => o.value === value) || ROW_HEIGHT_OPTIONS[1];
  return { rowHeight: value, py: option.py };
}