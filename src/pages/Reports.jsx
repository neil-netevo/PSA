import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { BarChart2, TrendingUp, ShoppingCart, Ticket } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];

export default function Reports() {
  const [tab, setTab] = useState("sales");
  const [sales, setSales] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      base44.entities.Sale.list("-created_date", 100),
      base44.entities.Invoice.list("-invoice_date", 100),
      base44.entities.Ticket.list("-created_date", 100),
      base44.entities.Product.list()
    ]).then(([s, inv, t]) => { setSales(s); setInvoices(inv); setTickets(t); setLoading(false); });
  }, []);

  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i));
    const key = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
    const daySales = sales.filter(s => new Date(s.created_date).toDateString() === d.toDateString());
    return { date: key, total: daySales.reduce((sum, s) => sum + (s.total || 0), 0), count: daySales.length };
  });

  const invByStatus = ["Draft", "Sent", "Paid", "Overdue", "Partial"].map(s => ({
    name: s, value: invoices.filter(i => i.status === s).length
  })).filter(d => d.value > 0);

  const tickByType = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects"].map(t => ({
    name: t.split(" ")[0], count: tickets.filter(tk => tk.ticket_type === t).length
  }));

  const payByType = ["Cash", "Card", "Bank Transfer", "Account", "Part Payment"].map(t => ({
    name: t, value: sales.filter(s => s.payment_type === t).reduce((sum, s) => sum + (s.total || 0), 0)
  })).filter(d => d.value > 0);

  const totalRevenue = invoices.filter(i => i.status === "Paid").reduce((s, i) => s + (i.total || 0), 0);
  const totalSales = sales.reduce((s, sale) => s + (sale.total || 0), 0);
  const openInvoices = invoices.filter(i => ["Sent", "Overdue", "Partial"].includes(i.status)).reduce((s, i) => s + ((i.total || 0) - (i.amount_paid || 0)), 0);
  const resolvedTickets = tickets.filter(t => t.resolved_date).length;

  const tooltipStyle = { background: "hsl(0 0% 100%)", border: "1px solid hsl(214 32% 85%)", borderRadius: 8, color: "#333" };
  const tickStyle = { fill: "hsl(215 16% 47%)", fontSize: 11 };

  if (loading) return <div className="flex items-center justify-center h-full"><div className="animate-spin h-8 w-8 border-b-2 border-blue-500 rounded-full" /></div>;

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><BarChart2 className="h-6 w-6 text-blue-500" /> Reports</h1>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Revenue (Paid)", value: `£${totalRevenue.toFixed(0)}`, icon: TrendingUp, color: "green" },
          { label: "EPOS Sales", value: `£${totalSales.toFixed(0)}`, icon: ShoppingCart, color: "blue" },
          { label: "Outstanding", value: `£${openInvoices.toFixed(0)}`, icon: BarChart2, color: "yellow" },
          { label: "Tickets Resolved", value: resolvedTickets, icon: Ticket, color: "purple" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-muted-foreground text-xs">{label}</p>
                <p className={`text-2xl font-bold mt-1 text-${color}-500`}>{value}</p>
              </div>
              <div className={`w-10 h-10 rounded-lg bg-${color}-500/20 flex items-center justify-center`}>
                <Icon className={`h-5 w-5 text-${color}-500`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex gap-1 border-b border-border">
        {[["sales", "Sales"], ["invoices", "Invoices"], ["tickets", "Tickets"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm transition-colors border-b-2 ${tab === k ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{l}</button>
        ))}
      </div>

      {tab === "sales" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-4">Daily Sales (Last 7 Days)</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={last7}>
                <XAxis dataKey="date" tick={tickStyle} />
                <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                <Tooltip contentStyle={tooltipStyle} formatter={v => [`£${v.toFixed(2)}`, "Sales"]} />
                <Bar dataKey="total" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-4">Sales by Payment Type</h3>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={payByType} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                  {payByType.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={v => [`£${v.toFixed(2)}`, ""]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === "invoices" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-4">Invoice Status</h3>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={invByStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, value }) => `${name}: ${value}`}>
                  {invByStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">Outstanding Invoices</h3>
            <div className="space-y-2 overflow-y-auto max-h-48">
              {invoices.filter(i => ["Sent", "Overdue"].includes(i.status)).map(inv => (
                <div key={inv.id} className="flex justify-between items-center p-2 bg-muted rounded-lg">
                  <div>
                    <p className="text-sm font-medium text-foreground">{inv.invoice_number}</p>
                    <p className="text-xs text-muted-foreground">Due: {inv.due_date || "N/A"}</p>
                  </div>
                  <span className={`text-sm font-bold ${inv.status === "Overdue" ? "text-red-500" : "text-yellow-600"}`}>£{((inv.total || 0) - (inv.amount_paid || 0)).toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "tickets" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-4">Tickets by Type</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={tickByType}>
                <XAxis dataKey="name" tick={tickStyle} />
                <YAxis tick={tickStyle} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">Priority Breakdown</h3>
            <div className="space-y-3">
              {["Critical", "High", "Medium", "Low"].map(p => {
                const count = tickets.filter(t => t.priority === p).length;
                const colors = { Critical: "red", High: "orange", Medium: "yellow", Low: "blue" };
                return (
                  <div key={p}>
                    <div className="flex justify-between text-xs text-muted-foreground mb-1"><span>{p}</span><span>{count}</span></div>
                    <div className="h-1.5 bg-muted rounded-full">
                      <div className={`h-1.5 bg-${colors[p]}-500 rounded-full`} style={{ width: `${tickets.length ? (count / tickets.length) * 100 : 0}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}