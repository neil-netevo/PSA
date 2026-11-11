// Modules that can be switched off ("mothballed") in Settings → Modules. A switched-off
// module disappears from the menu, Settings and landing-page choices, and its pages show a
// short notice instead. Nothing is deleted: switching it back on restores everything.
//
// Stored as AppSetting { category: "modules", key: "disabled_modules", value: JSON array }.
// With no setting saved yet, the DEFAULT_OFF list applies (the shop modules Netevo doesn't use).

import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";

export const MODULES = [
  { key: "epos", label: "EPOS", paths: ["/epos"], settingsTabs: ["epos_categories"], description: "Shop point of sale, sales and receipts." },
  { key: "till_mode", label: "Till Mode", paths: [], settingsTabs: ["till_mode"], description: "Touch-screen till layout and till receipt printing." },
  { key: "stock_control", label: "Stock Control", paths: ["/stock-control"], settingsTabs: [], description: "Stock counts, movements and low-stock lists." },
  { key: "donor_parts", label: "Donor Parts", paths: ["/donor-parts"], settingsTabs: [], description: "Parts harvested from donor devices." },
];
export const DEFAULT_OFF = ["epos", "till_mode", "stock_control", "donor_parts"];

let off = null;          // Set of switched-off module keys, once loaded
let recId = null;
let loading = null;
const listeners = new Set();

export function loadModules(force = false) {
  if (off && !force) return Promise.resolve(off);
  if (!loading || force) {
    loading = base44.entities.AppSetting.filter({ category: "modules", key: "disabled_modules" })
      .then((rows) => {
        recId = rows[0]?.id || null;
        let list = DEFAULT_OFF;
        if (rows[0]) { try { list = JSON.parse(rows[0].value || "[]"); } catch { list = []; } }
        off = new Set(list);
        listeners.forEach((fn) => fn(off));
        return off;
      })
      .catch(() => { off = off || new Set(); return off; })
      .finally(() => { loading = null; });
  }
  return loading;
}

export async function setModuleOn(key, on) {
  await loadModules();
  const next = new Set(off);
  if (on) next.delete(key); else next.add(key);
  const value = JSON.stringify([...next]);
  if (recId) await base44.entities.AppSetting.update(recId, { value });
  else recId = (await base44.entities.AppSetting.create({ category: "modules", key: "disabled_modules", value })).id;
  off = next;
  listeners.forEach((fn) => fn(off));
}

/** Synchronous check (false until loaded only for modules in DEFAULT_OFF). */
export const moduleOn = (key) => !(off ?? new Set(DEFAULT_OFF)).has(key);

export function pathModule(path) {
  return MODULES.find((m) => m.paths.some((p) => path === p || path.startsWith(p + "/")));
}

/** React: { off, isOn(key), pathOn(path), ready } — re-renders when a module is switched. */
export function useModules() {
  const [state, setState] = useState(off);
  useEffect(() => {
    const fn = (o) => setState(new Set(o));
    listeners.add(fn);
    loadModules().then(fn);
    return () => listeners.delete(fn);
  }, []);
  const cur = state ?? new Set(DEFAULT_OFF);
  return {
    off: cur,
    ready: !!state,
    isOn: (key) => !cur.has(key),
    pathOn: (path) => { const m = pathModule(path); return !m || !cur.has(m.key); },
  };
}
