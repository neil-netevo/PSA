// Small shared pieces for the security dashboards (client Security section, Security Posture page).

export const RAG = {
  green: { text: "text-green-600 dark:text-green-400", bg: "bg-green-500/10", ring: "border-green-500/40", label: "Good" },
  amber: { text: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/10", ring: "border-amber-500/40", label: "Needs attention" },
  red:   { text: "text-red-600 dark:text-red-400", bg: "bg-red-500/10", ring: "border-red-500/40", label: "At risk" },
};

export const PART_LABELS = {
  coverage: "Protection coverage",
  vulns: "Critical/high vulnerabilities",
  patch: "Patching (no missing security updates)",
  sla: "SLA performance",
};

export const ragOf = (v) => (v == null ? null : v >= 80 ? "green" : v >= 60 ? "amber" : "red");

export const fmtWhen = (iso) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";

export function ScoreBadge({ score, rating, size = "md" }) {
  const r = RAG[rating];
  const cls = size === "lg" ? "h-20 w-20 text-3xl" : size === "sm" ? "h-8 w-8 text-xs" : "h-11 w-11 text-base";
  if (score == null) {
    return <div className={`${cls} rounded-full border-2 border-dashed border-border flex items-center justify-center text-muted-foreground font-semibold`}>–</div>;
  }
  return (
    <div className={`${cls} rounded-full border-2 ${r.ring} ${r.bg} ${r.text} flex items-center justify-center font-bold tabular-nums`}>
      {score}
    </div>
  );
}

export function Change({ value }) {
  if (value == null) return null;
  if (value === 0) return <span className="text-xs text-muted-foreground">no change vs last month</span>;
  const up = value > 0;
  return (
    <span className={`text-xs font-medium ${up ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
      {up ? "▲" : "▼"} {Math.abs(value)} vs last month
    </span>
  );
}

/** Pct cell / tile value coloured by red/amber/green. */
export function Pct({ value, suffix = "%" }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  return <span className={`font-medium tabular-nums ${RAG[ragOf(value)].text}`}>{value}{suffix}</span>;
}

export function Tile({ label, children, hint }) {
  return (
    <div className="bg-muted/40 border border-border rounded-lg p-3 min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold text-foreground mt-0.5 truncate">{children}</div>
      {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
    </div>
  );
}

export function NameList({ items, empty = "None", max = 12 }) {
  if (!items?.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.slice(0, max).map((n) => (
        <span key={n} className="text-xs px-2 py-0.5 rounded-md bg-muted text-foreground border border-border">{n}</span>
      ))}
      {items.length > max && <span className="text-xs text-muted-foreground">+{items.length - max} more</span>}
    </div>
  );
}

export const SEV_CLS = {
  critical: "bg-red-500/15 text-red-700 dark:text-red-300",
  high: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  medium: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  low: "bg-muted text-muted-foreground",
  unknown: "bg-muted text-muted-foreground",
};
export function Sev({ value }) {
  const v = value || "unknown";
  return <span className={`text-xs px-1.5 py-0.5 rounded capitalize ${SEV_CLS[v] || SEV_CLS.unknown}`}>{v}</span>;
}
