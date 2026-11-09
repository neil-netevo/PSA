import { Link } from "react-router-dom";
import { Ticket, Clock, UserX, CheckCircle2, AlertTriangle, Monitor, ShieldCheck, TrendingUp, TrendingDown, Repeat } from "lucide-react";

const gbp = (n) => `£${Math.round(n || 0).toLocaleString("en-GB")}`;

function Card({ to, label, value, hint, icon: Icon, tone = "default" }) {
  const tones = {
    default: "text-foreground", good: "text-emerald-600", warn: "text-amber-600", bad: "text-red-600", info: "text-blue-600",
  };
  return (
    <Link to={to} className="bg-card border border-border rounded-xl px-4 py-3 hover:border-blue-400 transition-colors min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground truncate">{label}</span>
        {Icon && <Icon className={`h-4 w-4 flex-shrink-0 ${tones[tone]} opacity-70`} />}
      </div>
      <div className={`text-2xl font-semibold mt-0.5 ${tones[tone]}`}>{value ?? "—"}</div>
      {hint && <div className="text-xs text-muted-foreground mt-0.5 truncate">{hint}</div>}
    </Link>
  );
}

export default function DashboardKpis({ kpis }) {
  if (!kpis) return null;
  const t = kpis.tickets, m = kpis.money, r = kpis.rmm;
  const change = m.invoiced_last_month ? Math.round(((m.invoiced_this_month - m.invoiced_last_month) / m.invoiced_last_month) * 100) : null;
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 2xl:grid-cols-8 gap-3">
      <Card to="/tickets" label="Open tickets" value={t.open} icon={Ticket} hint={`${t.opened_today} new · ${t.resolved_today} resolved today`} />
      <Card to="/tickets" label="SLA breached" value={t.sla_breached} icon={Clock} tone={t.sla_breached ? "bad" : "good"}
        hint={t.sla_met_pct_30d != null ? `${t.sla_met_pct_30d}% met (30 days)` : "no SLA tickets in 30 days"} />
      <Card to="/tickets" label="Unassigned" value={t.unassigned} icon={UserX} tone={t.unassigned ? "warn" : "good"}
        hint={`avg open age ${t.avg_open_age_days} days · ${t.waiting} waiting`} />
      <Card to="/tickets" label="Resolved (30 days)" value={t.resolved_30d} icon={CheckCircle2} tone="info" />
      <Card to="/invoices" label="Overdue debt" value={gbp(m.overdue)} icon={AlertTriangle} tone={m.overdue > 0 ? "bad" : "good"}
        hint={`${m.overdue_count} invoice(s) · ${gbp(m.outstanding)} outstanding`} />
      <Card to="/invoices" label="Invoiced this month" value={gbp(m.invoiced_this_month)} icon={change != null && change < 0 ? TrendingDown : TrendingUp}
        tone={change == null ? "default" : change < 0 ? "warn" : "good"}
        hint={`last month ${gbp(m.invoiced_last_month)}${change != null ? ` (${change > 0 ? "+" : ""}${change}%)` : ""}${m.draft_count ? ` · ${m.draft_count} drafts` : ""}`} />
      <Card to="/contracts" label="Contract MRR" value={gbp(m.mrr)} icon={Repeat} tone="info"
        hint={`${kpis.clients.managed} managed clients${kpis.contracts_ending_30d ? ` · ${kpis.contracts_ending_30d} ending soon` : ""}`} />
      {r ? (
        <Card to="/rmm" label="Devices online" value={`${r.online}/${r.devices}`} icon={r.servers_offline ? AlertTriangle : Monitor}
          tone={r.servers_offline || r.unread_critical ? "bad" : "good"}
          hint={`${r.unread_critical} critical/high alerts · patch ${r.patch_compliance ?? "—"}%`} />
      ) : (
        <Card to="/rmm" label="RMM" value="—" icon={ShieldCheck} tone="warn" hint="NetLock not connected" />
      )}
    </div>
  );
}
