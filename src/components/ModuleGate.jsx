import { Link } from "react-router-dom";
import { PowerOff } from "lucide-react";
import { MODULES, useModules } from "@/lib/modules";

/** Shows the page only while its module is switched on (Settings → Modules). */
export default function ModuleGate({ module, children }) {
  const { isOn, ready } = useModules();
  if (isOn(module)) return children;
  if (!ready) return null;
  const m = MODULES.find((x) => x.key === module);
  return (
    <div className="max-w-md mx-auto mt-24 text-center space-y-3 p-6">
      <PowerOff className="h-10 w-10 mx-auto text-muted-foreground" />
      <h1 className="text-lg font-semibold text-foreground">{m?.label || "This module"} is switched off</h1>
      <p className="text-sm text-muted-foreground">Its data is kept. An admin can switch it back on in <Link to="/settings?tab=modules" className="text-primary hover:underline">Settings → Modules</Link>.</p>
    </div>
  );
}
