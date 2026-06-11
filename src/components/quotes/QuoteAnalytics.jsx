import { useMemo } from "react";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { TrendingUp, TrendingDown, Target, PoundSterling, Users, AlertCircle } from "lucide-react";
import { format, subMonths, startOfMonth } from "date-fns";
import { getClientDisplayName } from "@/components/clients/ClientSearchPicker";

const COLORS = { won: "#22c55e", lost: "#ef4444", no_decision: "#f59e0b" };
const LOSS_LABELS = {
  price_too_high: "Price Too High", went_with_competitor: "Competitor", project_cancelled: "Project Cancelled",
  budget_cut: "Budget Cut", no_response: "No Response", timing: "Bad Timing", spec_mismatch: "Spec Mismatch", other: "Other",
};

function StatCard({ label, value, sub, icon: Icon, trend, color = "blue" }) {
  const colors = {
    blue: "bg-blue-50 text-blue-600", green: "bg-green-50 text-green-600",
    red: "bg-red-50 text-red-600", amber: "bg-amber-50 text-amber-600",
  };
  return (
    <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
          <p className="text-2xl font-bold text-foreground mt-1.5">{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${colors[color]}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      {trend !== undefined && (
        <div className={`flex items-center gap-1 mt-2 text-xs font-medium ${trend >= 0 ? "text-green-600" : "text-red-500"}`}>
          {trend >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
          {Math.abs(trend)}% vs last month
        </div>
      )}
    </div>
  );
}

export default function QuoteAnalytics({ quotes, feedback, clientMap }) {
  const stats = useMemo(() => {
    const won = quotes.filter(q => q.status === "approved" || q.status === "fulfilled");
    const lost = quotes.filter(q => q.status === "rejected" || q.status === "expired");
    const active = quotes.filter(q => ["sent", "viewed"].includes(q.status));
    const total = won.length + lost.length;
    const winRate = total > 0 ? Math.round((won.length / total) * 100) : 0;
    const wonValue = won.reduce((s, q) => s + Number(q.total || 0), 0);
    const lostValue = lost.reduce((s, q) => s + Number(q.total || 0), 0);
    const pipelineValue = active.reduce((s, q) => s + Number(q.total || 0), 0);
    const avgWonValue = won.length > 0 ? wonValue / won.length : 0;

    return { won: won.length, lost: lost.length, active: active.length, total, winRate, wonValue, lostValue, pipelineValue, avgWonValue };
  }, [quotes]);

  // Monthly trend data (last 6 months)
  const monthlyData = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => {
      const month = subMonths(new Date(), 5 - i);
      const start = startOfMonth(month);
      const end = startOfMonth(subMonths(month, -1));
      const label = format(month, "MMM");
      const inMonth = quotes.filter(q => {
        const d = new Date(q.created_date);
        return d >= start && d < end;
      });
      return {
        month: label,
        Won: inMonth.filter(q => ["approved", "fulfilled"].includes(q.status)).length,
        Lost: inMonth.filter(q => ["rejected", "expired"].includes(q.status)).length,
        Active: inMonth.filter(q => ["sent", "viewed", "draft"].includes(q.status)).length,
      };
    });
  }, [quotes]);

  // Loss reasons from feedback
  const lossReasonData = useMemo(() => {
    const counts = {};
    feedback.filter(f => f.outcome === "lost" && f.loss_reason).forEach(f => {
      counts[f.loss_reason] = (counts[f.loss_reason] || 0) + 1;
    });
    return Object.entries(counts).map(([k, v]) => ({ name: LOSS_LABELS[k] || k, value: v }));
  }, [feedback]);

  // Outcome pie
  const outcomePie = useMemo(() => [
    { name: "Won", value: stats.won, color: "#22c55e" },
    { name: "Lost", value: stats.lost, color: "#ef4444" },
    { name: "Active", value: stats.active, color: "#3b82f6" },
  ].filter(d => d.value > 0), [stats]);

  // Top lost clients
  const topLostClients = useMemo(() => {
    const map = {};
    quotes.filter(q => ["rejected", "expired"].includes(q.status)).forEach(q => {
      const name = clientMap[q.client_id] ? getClientDisplayName(clientMap[q.client_id]) : "Unknown";
      if (!map[name]) map[name] = { count: 0, value: 0 };
      map[name].count++;
      map[name].value += Number(q.total || 0);
    });
    return Object.entries(map).sort((a, b) => b[1].value - a[1].value).slice(0, 5);
  }, [quotes, clientMap]);

  // Avg rating from feedback
  const avgRating = useMemo(() => {
    const rated = feedback.filter(f => f.rating > 0);
    if (!rated.length) return null;
    return (rated.reduce((s, f) => s + f.rating, 0) / rated.length).toFixed(1);
  }, [feedback]);

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Win Rate" value={`${stats.winRate}%`} sub={`${stats.won} won of ${stats.total} closed`} icon={Target} color="green" />
        <StatCard label="Revenue Won" value={`£${(stats.wonValue / 1000).toFixed(1)}k`} sub={`Avg £${Math.round(stats.avgWonValue).toLocaleString("en-GB")}`} icon={PoundSterling} color="blue" />
        <StatCard label="Revenue Lost" value={`£${(stats.lostValue / 1000).toFixed(1)}k`} sub={`${stats.lost} quotes lost`} icon={TrendingDown} color="red" />
        <StatCard label="Pipeline" value={`£${(stats.pipelineValue / 1000).toFixed(1)}k`} sub={`${stats.active} active quotes`} icon={Users} color="amber" />
      </div>

      {avgRating && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3 flex items-center gap-3">
          <span className="text-2xl">⭐</span>
          <div>
            <p className="font-bold text-amber-800">{avgRating} / 5 Average Customer Rating</p>
            <p className="text-xs text-amber-700">Based on {feedback.filter(f => f.rating > 0).length} feedback responses</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Monthly trend */}
        <div className="bg-card border border-border rounded-2xl p-5">
          <h4 className="font-bold text-sm mb-4">Quote Volume (Last 6 Months)</h4>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={monthlyData} barSize={14}>
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="Won" fill="#22c55e" radius={[4,4,0,0]} />
              <Bar dataKey="Lost" fill="#ef4444" radius={[4,4,0,0]} />
              <Bar dataKey="Active" fill="#3b82f6" radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Outcome pie */}
        <div className="bg-card border border-border rounded-2xl p-5">
          <h4 className="font-bold text-sm mb-4">Quote Outcomes</h4>
          {outcomePie.length === 0 ? (
            <div className="flex items-center justify-center h-[220px] text-muted-foreground text-sm">No data yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={outcomePie} cx="50%" cy="50%" innerRadius={55} outerRadius={90} dataKey="value" paddingAngle={3}>
                  {outcomePie.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v, n) => [v, n]} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Loss reasons */}
        <div className="bg-card border border-border rounded-2xl p-5">
          <h4 className="font-bold text-sm mb-4">Loss Reasons (from Feedback)</h4>
          {lossReasonData.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-[180px] text-muted-foreground text-sm gap-2">
              <AlertCircle className="w-8 h-8 opacity-20" />
              <p>No loss feedback recorded yet.</p>
              <p className="text-xs">Use the Feedback button on rejected quotes.</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={lossReasonData} layout="vertical" barSize={14}>
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="name" type="category" tick={{ fontSize: 10 }} width={110} />
                <Tooltip />
                <Bar dataKey="value" fill="#ef4444" radius={[0,4,4,0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Top lost clients */}
        <div className="bg-card border border-border rounded-2xl p-5">
          <h4 className="font-bold text-sm mb-4">Top Lost Clients (by Value)</h4>
          {topLostClients.length === 0 ? (
            <div className="flex items-center justify-center h-[180px] text-muted-foreground text-sm">No lost quotes</div>
          ) : (
            <div className="space-y-3 mt-2">
              {topLostClients.map(([name, data]) => (
                <div key={name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-red-100 flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-bold text-red-600">{name[0]}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{name}</p>
                      <p className="text-xs text-muted-foreground">{data.count} quote{data.count > 1 ? "s" : ""} lost</p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-red-600 ml-2">-£{data.value.toLocaleString("en-GB", { minimumFractionDigits: 0 })}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Feedback log */}
      {feedback.length > 0 && (
        <div className="bg-card border border-border rounded-2xl p-5">
          <h4 className="font-bold text-sm mb-4">Recent Feedback Log</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left py-2 px-3 text-xs text-muted-foreground font-semibold">Quote</th>
                  <th className="text-left py-2 px-3 text-xs text-muted-foreground font-semibold">Outcome</th>
                  <th className="text-left py-2 px-3 text-xs text-muted-foreground font-semibold hidden md:table-cell">Reason</th>
                  <th className="text-left py-2 px-3 text-xs text-muted-foreground font-semibold hidden lg:table-cell">Competitor</th>
                  <th className="text-left py-2 px-3 text-xs text-muted-foreground font-semibold">Rating</th>
                  <th className="text-left py-2 px-3 text-xs text-muted-foreground font-semibold hidden lg:table-cell">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {feedback.slice(0, 20).map(f => (
                  <tr key={f.id} className="hover:bg-muted/30">
                    <td className="py-2.5 px-3 font-mono text-xs font-medium text-primary">{f.quote_number || "—"}</td>
                    <td className="py-2.5 px-3">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${f.outcome === "won" ? "bg-green-100 text-green-700" : f.outcome === "lost" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                        {f.outcome === "won" ? "Won" : f.outcome === "lost" ? "Lost" : "No Decision"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 hidden md:table-cell text-muted-foreground text-xs">{LOSS_LABELS[f.loss_reason] || "—"}</td>
                    <td className="py-2.5 px-3 hidden lg:table-cell text-muted-foreground text-xs">
                      {f.competitor_name ? `${f.competitor_name}${f.competitor_price ? ` (£${Number(f.competitor_price).toLocaleString()})` : ""}` : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-amber-500 text-xs">{f.rating ? `${"★".repeat(f.rating)}${"☆".repeat(5 - f.rating)}` : "—"}</td>
                    <td className="py-2.5 px-3 hidden lg:table-cell text-muted-foreground text-xs max-w-[200px] truncate">{f.feedback_notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}