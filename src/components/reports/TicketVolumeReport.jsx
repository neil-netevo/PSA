import { useState, useEffect, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { Ticket } from "lucide-react";
import { fetchAll } from "@/lib/fetchAll";

const GRANULARITIES = [
  { key: "hour", label: "By Hour" },
  { key: "day", label: "By Day" },
  { key: "week", label: "By Week" },
  { key: "month", label: "By Month" },
];

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ticketDate(t) {
  return t.custom_fields?.created_date_override || t.custom_fields?.syncro_created_at || t.created_date;
}

// ISO-style week number (1-53)
function weekOfYear(d) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  return 1 + Math.round((date - firstThursday) / (7 * 24 * 3600 * 1000));
}

export default function TicketVolumeReport() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [granularity, setGranularity] = useState("month");
  const [compare, setCompare] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const all = await fetchAll("Ticket", "-created_date");
      setTickets(all);
      setLoading(false);
    })();
  }, []);

  const thisYear = new Date().getFullYear();
  const lastYear = thisYear - 1;

  const data = useMemo(() => {
    let labels, keyFn;
    if (granularity === "hour") {
      labels = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, "0")}:00`);
      keyFn = (d) => d.getHours();
    } else if (granularity === "day") {
      labels = DOW;
      keyFn = (d) => (d.getDay() + 6) % 7;
    } else if (granularity === "week") {
      labels = Array.from({ length: 53 }, (_, i) => `W${i + 1}`);
      keyFn = (d) => weekOfYear(d) - 1;
    } else {
      labels = MONTHS;
      keyFn = (d) => d.getMonth();
    }

    const rows = labels.map(l => ({ label: l, thisYear: 0, lastYear: 0 }));
    tickets.forEach(t => {
      const ds = ticketDate(t);
      if (!ds) return;
      const d = new Date(ds);
      if (isNaN(d.getTime())) return;
      const y = d.getFullYear();
      if (y !== thisYear && y !== lastYear) return;
      const idx = keyFn(d);
      if (idx == null || idx < 0 || idx >= rows.length) return;
      if (y === thisYear) rows[idx].thisYear++;
      else rows[idx].lastYear++;
    });

    // For week view, trim trailing weeks where both years have no data
    if (granularity === "week") {
      let lastNonEmpty = rows.length - 1;
      while (lastNonEmpty > 0 && rows[lastNonEmpty].thisYear === 0 && rows[lastNonEmpty].lastYear === 0) lastNonEmpty--;
      return rows.slice(0, Math.max(lastNonEmpty + 1, 12));
    }
    return rows;
  }, [tickets, granularity, thisYear, lastYear]);

  const totalThis = data.reduce((s, r) => s + r.thisYear, 0);
  const totalLast = data.reduce((s, r) => s + r.lastYear, 0);
  const change = totalLast > 0 ? ((totalThis - totalLast) / totalLast) * 100 : 0;
  const changeLabel = change >= 0 ? `+${change.toFixed(1)}%` : `${change.toFixed(1)}%`;

  const tooltipStyle = { background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, color: "#333" };
  const tickStyle = { fill: "hsl(215 16% 47%)", fontSize: 11 };

  if (loading) {
    return <div className="flex items-center justify-center py-16"><div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex bg-muted rounded-lg p-0.5">
          {GRANULARITIES.map(g => (
            <button key={g.key} onClick={() => setGranularity(g.key)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${granularity === g.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              {g.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
          <input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} className="rounded" />
          <span>Compare to Last Year</span>
        </label>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-card border border-border rounded-xl p-3">
          <p className="text-xs text-muted-foreground">Tickets ({thisYear})</p>
          <p className="text-lg font-bold text-primary mt-1">{totalThis}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-3">
          <p className="text-xs text-muted-foreground">Tickets ({lastYear})</p>
          <p className="text-lg font-bold text-muted-foreground mt-1">{totalLast}</p>
        </div>
        <div className="bg-card border border-border rounded-xl p-3">
          <p className="text-xs text-muted-foreground">Year-on-Year</p>
          <p className={`text-lg font-bold mt-1 ${change >= 0 ? "text-green-600" : "text-red-600"}`}>{changeLabel}</p>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="text-sm font-semibold text-foreground mb-1 flex items-center gap-2">
          <Ticket className="h-4 w-4 text-purple-500" /> Tickets {GRANULARITIES.find(g => g.key === granularity)?.label}
        </h3>
        <p className="text-xs text-muted-foreground mb-4">
          {granularity === "hour" ? "Distribution across hour of day" :
           granularity === "day" ? "Distribution across day of week" :
           granularity === "week" ? "By week of year" : "By month"}
          {compare && <span className="ml-1 text-blue-600 font-medium">· {thisYear} vs {lastYear}</span>}
        </p>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(214 32% 91%)" vertical={false} />
            <XAxis dataKey="label" tick={tickStyle} interval={granularity === "hour" || granularity === "week" ? 1 : 0} />
            <YAxis tick={tickStyle} allowDecimals={false} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="thisYear" name={String(thisYear)} fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
            {compare && <Bar dataKey="lastYear" name={String(lastYear)} fill="hsl(var(--primary) / 0.4)" radius={[4, 4, 0, 0]} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}