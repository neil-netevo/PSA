import { useEffect, useState } from "react";
import { companyKey, loadCompanyProfiles } from "@/lib/company";

const KEY = "company_scope";
const read = () => { try { return localStorage.getItem(KEY) || "all"; } catch { return "all"; } };
const subs = new Set();

/**
 * ClickIT / Netevo / Both, shared by Invoices, Aged Debtors, Reports and statements (and
 * remembered on this computer). match(doc) says whether a document belongs to the choice.
 */
export function useCompanyScope() {
  const [scope, setScopeState] = useState(read);
  const [cutover, setCutover] = useState(null);
  useEffect(() => {
    const f = () => setScopeState(read());
    subs.add(f);
    loadCompanyProfiles().then((p) => setCutover(p.cutover)).catch(() => {});
    return () => subs.delete(f);
  }, []);
  const setScope = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } subs.forEach((f) => f()); setScopeState(v); };
  const match = (doc) => scope === "all" || companyKey(doc, cutover || undefined) === scope;
  return { scope, setScope, match, ready: !!cutover };
}

export default function CompanyScopeSwitch({ scope, setScope, className = "" }) {
  const opts = [["all", "Both"], ["netevo", "Netevo"], ["clickit", "ClickIT"]];
  return (
    <div className={`inline-flex rounded-md border border-input overflow-hidden text-xs ${className}`} title="Which company's records to show">
      {opts.map(([k, l]) => (
        <button key={k} type="button" onClick={() => setScope(k)}
          className={`px-2.5 h-8 ${scope === k ? (k === "clickit" ? "bg-amber-500 text-white" : "bg-primary text-primary-foreground") : "bg-background text-foreground hover:bg-muted"} ${k !== "all" ? "border-l border-input" : ""}`}>{l}</button>
      ))}
    </div>
  );
}

/** Keeps the documents that belong to the current ClickIT / Netevo choice (for loaders). */
export function companyScopeFilter(list) {
  const scope = read();
  return scope === "all" ? list : (list || []).filter((d) => companyKey(d) === scope);
}
