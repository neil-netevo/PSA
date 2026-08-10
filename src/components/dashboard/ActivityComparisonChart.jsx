import { useState, useMemo } from "react";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";

const PERIODS = [
  { key: "week", label: "Week", days: 7 },
  { key: "month", label: "Month", days: 30 },
  { key: "quarter", label: "Quarter", days: 90 },
  { key: "year", label: "Year", days: 365 },
];

const COLOR_MAP = {
  blue: "#3b82f6",
  red: "#ef4444",
  orange: "#f97316",
  green: "#22c55e",
  purple: "#a855f7",
  teal: "#14b8a6",
};

export default function ActivityComparisonChart({ records = [], title, color = "blue", icon: Icon }) {
  const [period, setPeriod] = useState("month");
  const periodConfig = PERIODS.find(p => p.key === period);
  const barColor = COLOR_MAP[color] || "#3b82f6";

  const { chartData, currentCount, prevCount, changePct } = useMemo(() => {
    const now = new Date();
    const days = periodConfig.days;

    const currentStart = new Date(now);
    currentStart.setDate(currentStart.getDate() - days);
    const prevStart = new Date(currentStart);
    prevStart.setDate(prevStart.getDate() - days);

    const inCurrent = records.filter(r => {
      const d = new Date(r.created_date);
      return d >= currentStart && d <= now;
    }).length;

    const inPrev = records.filter(r => {
      const d = new Date(r.created_date);
      return d >= prevStart && d < currentStart;
    }).length;

    let pct;
    if (inPrev > 0) {
      pct = Math.round(((inCurrent - inPrev) / inPrev) * 100);
    } else if (inCurrent > 0) {
      pct = 100;
    } else {
      pct = 0;
    }

    return {
      chartData: [
        { name: `Last ${periodConfig.label}`, count: inPrev },
        { name: `This ${periodConfig.label}`, count: inCurrent },
      ],
      currentCount: inCurrent,
      prevCount: inPrev,
      changePct: pct,
    };
  }, [records, periodConfig]);

  const noData = currentCount === 0 && prevCount === 0;
  const isUp = changePct > 0;
  const isDown = changePct < 0;

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        </div>
        <div className="flex items-center gap-1">
          {PERIODS.map(p => (
            <button
              key={p.key}
              onClick={() => setPeriod(p.key)}
              className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                period === p.key
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3 mb-3">
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-bold text-foreground">{currentCount}</span>
          <span className="text-xs text-muted-foreground">this {periodConfig.label.toLowerCase()}</span>
        </div>
        <span className="text-xs text-muted-foreground">vs {prevCount} last</span>
        {!noData && isUp && (
          <span className="flex items-center gap-0.5 text-xs font-medium text-green-600 bg-green-500/10 px-1.5 py-0.5 rounded-full">
            <TrendingUp className="h-3 w-3" /> +{changePct}%
          </span>
        )}
        {!noData && isDown && (
          <span className="flex items-center gap-0.5 text-xs font-medium text-red-600 bg-red-500/10 px-1.5 py-0.5 rounded-full">
            <TrendingDown className="h-3 w-3" /> {changePct}%
          </span>
        )}
        {!noData && !isUp && !isDown && (
          <span className="flex items-center gap-0.5 text-xs font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
            <Minus className="h-3 w-3" /> 0%
          </span>
        )}
      </div>

      {noData ? (
        <div className="flex items-center justify-center h-[120px] text-xs text-muted-foreground">
          No activity in this period
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={120}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(214 32% 85%)" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: "hsl(215 16% 47%)", fontSize: 10 }} />
            <YAxis tick={{ fill: "hsl(215 16% 47%)", fontSize: 10 }} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, fontSize: 11 }}
              cursor={{ fill: "hsl(210 20% 92%)" }}
            />
            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
              {chartData.map((entry, index) => (
                <Cell key={index} fill={index === 1 ? barColor : "#cbd5e1"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}