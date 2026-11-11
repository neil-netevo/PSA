import { useState } from "react";
import { MODULES, setModuleOn, useModules } from "@/lib/modules";

export default function ModuleSettings() {
  const { isOn } = useModules();
  const [busy, setBusy] = useState(null);
  const toggle = async (key, on) => { setBusy(key); try { await setModuleOn(key, on); } finally { setBusy(null); } };
  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Modules</h2>
        <p className="text-sm text-muted-foreground">Switch off the parts of the PSA you don't use. They disappear from the menu and Settings, and their pages can't be opened. Nothing is deleted — switch a module back on and everything is as it was.</p>
      </div>
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {MODULES.map((m) => {
          const on = isOn(m.key);
          return (
            <label key={m.key} className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-foreground">{m.label}</p>
                <p className="text-xs text-muted-foreground">{m.description}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className={`text-xs ${on ? "text-emerald-600" : "text-muted-foreground"}`}>{busy === m.key ? "Saving…" : on ? "On" : "Off"}</span>
                <input type="checkbox" className="h-4 w-4" checked={on} disabled={busy === m.key} onChange={(e) => toggle(m.key, e.target.checked)} />
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}
