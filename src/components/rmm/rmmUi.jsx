// Small building blocks shared by the RMM pages.
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Search, X, Inbox } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { severityOf } from "@/lib/netlock";

/** Runs an async loader; reload() runs it again. */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn();
      if (n === seq.current) setState({ data, error: null, loading: false });
    } catch (e) {
      if (n === seq.current) setState((s) => ({ data: s.data, error: e, loading: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, className = "", bodyClass = "p-4" }) {
  return (
    <div className={`bg-card border border-border rounded-xl ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border">
          <h3 className="text-sm font-semibold">{title}</h3>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </div>
  );
}

export function Stat({ label, value, hint, tone = "default", onClick }) {
  const tones = {
    default: "text-foreground", good: "text-emerald-600", warn: "text-amber-600", bad: "text-red-600", info: "text-blue-600",
  };
  const C = onClick ? "button" : "div";
  return (
    <C onClick={onClick} className={`text-left bg-card border border-border rounded-xl px-4 py-3 ${onClick ? "hover:border-blue-400 transition-colors" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold mt-0.5 ${tones[tone]}`}>{value ?? "—"}</div>
      {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
    </C>
  );
}

export function Loading({ text = "Loading from NetLock…" }) {
  return <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center"><Loader2 className="h-4 w-4 animate-spin" /> {text}</div>;
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="flex items-start gap-2 text-sm rounded-lg border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400 px-3 py-2">
      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
      <div className="flex-1">{error.message || String(error)}</div>
      {onRetry && <button className="text-xs underline" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Empty({ children = "Nothing here yet." }) {
  return <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground py-10"><Inbox className="h-6 w-6 opacity-50" />{children}</div>;
}

export function SearchBox({ value, onChange, placeholder = "Search…", className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-8 h-9" />
    </div>
  );
}

export function Select({ value, onChange, options, className = "", ...rest }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} {...rest}
      className={`h-9 rounded-md border border-input bg-background text-sm px-2.5 ${className}`}>
      {options.map((o) => (Array.isArray(o)
        ? <option key={String(o[0])} value={o[0]}>{o[1]}</option>
        : <option key={String(o)} value={o}>{o}</option>))}
    </select>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function SevBadge({ severity }) {
  const s = severityOf(severity);
  return <span className={`inline-flex items-center text-[11px] px-1.5 py-0.5 rounded border ${s.cls}`}>{s.label}</span>;
}

export function OnlineDot({ online, withText = false }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "bg-slate-400"}`} />
      {withText && <span className="text-xs text-muted-foreground">{online ? "Online" : "Offline"}</span>}
    </span>
  );
}

export function Pill({ children, tone = "muted" }) {
  const tones = {
    muted: "bg-muted text-muted-foreground", good: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    warn: "bg-amber-500/15 text-amber-700 dark:text-amber-400", bad: "bg-red-500/15 text-red-700 dark:text-red-400",
    info: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  };
  return <span className={`inline-flex items-center text-[11px] px-1.5 py-0.5 rounded ${tones[tone]}`}>{children}</span>;
}

/** A button that asks "Click again to confirm" instead of a browser pop-up. */
export function ConfirmButton({ onConfirm, children, confirmText = "Click again to confirm", variant = "outline", size = "sm", disabled, className = "" }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return (
    <Button variant={armed ? "destructive" : variant} size={size} disabled={disabled} className={className}
      onClick={(e) => { e.stopPropagation(); if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? confirmText : children}
    </Button>
  );
}

export function Modal({ title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-card border border-border rounded-xl w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] flex flex-col shadow-xl`}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h2 className="font-semibold text-sm">{title}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">{children}</div>
        {footer && <div className="px-4 py-3 border-t border-border flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex gap-1 border-b border-border mb-4 overflow-x-auto">
      {tabs.map(([k, label, count]) => (
        <button key={k} onClick={() => onChange(k)}
          className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${value === k ? "border-blue-600 text-blue-600 font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          {label}{count != null && <span className="ml-1.5 text-xs text-muted-foreground">{count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Simple table: columns = [{ key, label, render?, className? }]. */
export function Table({ columns, rows, rowKey = (r) => r.id, onRowClick, empty = "Nothing to show.", selectable, selected, onSelect }) {
  if (!rows?.length) return <Empty>{empty}</Empty>;
  const allOn = selectable && rows.every((r) => selected?.has(rowKey(r)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground border-b border-border">
            {selectable && (
              <th className="w-8 px-2 py-2">
                <input type="checkbox" checked={!!allOn} onChange={(e) => onSelect(e.target.checked ? new Set(rows.map(rowKey)) : new Set())} />
              </th>
            )}
            {columns.map((c) => <th key={c.key} className={`px-2 py-2 font-medium ${c.className || ""}`}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = rowKey(r);
            return (
              <tr key={k} onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={`border-b border-border/60 last:border-0 ${onRowClick ? "cursor-pointer hover:bg-muted/50" : ""}`}>
                {selectable && (
                  <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={selected.has(k)} onChange={(e) => {
                      const n = new Set(selected); e.target.checked ? n.add(k) : n.delete(k); onSelect(n);
                    }} />
                  </td>
                )}
                {columns.map((c) => <td key={c.key} className={`px-2 py-2 align-top ${c.className || ""}`}>{c.render ? c.render(r) : (r[c.key] ?? "—")}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function JsonView({ value }) {
  return <pre className="text-xs bg-muted/50 rounded-lg p-3 overflow-auto max-h-96 whitespace-pre-wrap break-all">{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>;
}

/** Result line after an action: ok / error text. */
export function Result({ result }) {
  if (!result) return null;
  return (
    <div className={`text-sm rounded-lg px-3 py-2 ${result.ok ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-red-500/10 text-red-700 dark:text-red-400"}`}>
      {result.text}
    </div>
  );
}
