import { useState, useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend } from "recharts";
import { TrendingUp, TrendingDown, Package, FileText, AlertCircle, CheckCircle } from "lucide-react";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];

const tooltipStyle = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, color: "#333" };
const tickStyle = { fill: "#94a3b8", fontSize: 11 };

function StatCard({ label, value, sub, color = "blue", icon: Icon }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={`text-xl font-bold mt-1 text-${color}-500`}>{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
        {Icon && <Icon className={`h-5 w-5 text-${color}-400 flex-shrink-0 mt-0.5`} />}
      </div>
    </div>
  );
}

export default function ContractPerformanceReport({ contracts, products, clients }) {
  const [view, setView] = useState("summary"); // summary | products | projections | detail

  const activeContracts = contracts.filter(c => c.status === "Active");
  const expiredContracts = contracts.filter(c => c.status === "Expired");
  const draftContracts = contracts.filter(c => c.status === "Draft");

  // MRR / ARR
  const mrr = activeContracts.reduce((sum, c) => {
    if (c.billing_period === "Monthly") return sum + (c.value || 0);
    if (c.billing_period === "Quarterly") return sum + (c.value || 0) / 3;
    if (c.billing_period === "Annually") return sum + (c.value || 0) / 12;
    return sum;
  }, 0);
  const arr = mrr * 12;

  // Total contract value (active)
  const totalActiveValue = activeContracts.reduce((s, c) => s + (c.value || 0), 0);

  // Contracts expiring within 30/60/90 days
  const today = new Date();
  const expiringSoon = (days) => activeContracts.filter(c => {
    if (!c.end_date) return false;
    const end = new Date(c.end_date);
    const diff = Math.floor((end - today) / (1000 * 60 * 60 * 24));
    return diff >= 0 && diff <= days;
  });

  // Billing cycle breakdown for pie chart
  const billingBreakdown = ["Monthly", "Quarterly", "Annually", "One-off"].map(cycle => ({
    name: cycle,
    value: activeContracts.filter(c => c.billing_period === cycle).length,
    revenue: activeContracts.filter(c => c.billing_period === cycle).reduce((s, c) => s + (c.value || 0), 0),
  })).filter(d => d.value > 0);

  // Product performance across contracts (use line_items)
  const productStats = useMemo(() => {
    const map = {};
    activeContracts.forEach(c => {
      (c.line_items || []).forEach(item => {
        const pid = item.product_id;
        const prod = pid ? products.find(p => p.id === pid) : null;
        const key = pid || item.description || item.name;
        if (!key) return;
        if (!map[key]) map[key] = { id: key, name: prod?.name || item.description || item.name || key, sku: prod?.sku || "", cost: prod?.cost_price || 0, sell: item.price || prod?.sell_price || 0, count: 0, totalSell: 0, totalCost: 0 };
        map[key].count++;
        map[key].totalSell += (item.price || prod?.sell_price || 0);
        map[key].totalCost += (prod?.cost_price || 0);
      });
    });
    return Object.values(map).sort((a, b) => b.count - a.count);
  }, [activeContracts, products]);

  // Monthly projection for next 12 months (based on active contracts, accounting for end dates)
  const monthlyProjections = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const month = new Date(today.getFullYear(), today.getMonth() + i, 1);
      const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
      const label = month.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });

      let revenue = 0;
      let cost = 0;
      activeContracts.forEach(c => {
        if (c.end_date && new Date(c.end_date) < month) return; // expired by this month
        let monthlyValue = 0;
        if (c.billing_period === "Monthly") monthlyValue = c.value || 0;
        else if (c.billing_period === "Quarterly") monthlyValue = (c.value || 0) / 3;
        else if (c.billing_period === "Annually") monthlyValue = (c.value || 0) / 12;
        revenue += monthlyValue;

        // Calculate cost from line_items
        (c.line_items || []).forEach(item => {
          const prod = item.product_id ? products.find(p => p.id === item.product_id) : null;
          if (prod?.cost_price) cost += prod.cost_price * (item.qty || 1);
        });
      });

      return { month: label, revenue: Math.round(revenue * 100) / 100, cost: Math.round(cost * 100) / 100, profit: Math.round((revenue - cost) * 100) / 100 };
    });
  }, [activeContracts, products]);

  // Per-contract detail with cost/sell breakdown
  const contractDetail = useMemo(() => {
    return activeContracts.map(c => {
      const client = clients.find(cl => cl.id === c.client_id);
      const lineItems = c.line_items || [];
      const totalCost = lineItems.reduce((s, item) => {
        const prod = item.product_id ? products.find(p => p.id === item.product_id) : null;
        return s + (prod?.cost_price || 0) * (item.qty || 1);
      }, 0);
      const totalSell = lineItems.reduce((s, item) => s + (item.price || 0) * (item.qty || 1), 0);
      const contractMonthlyValue = c.billing_period === "Monthly" ? c.value : c.billing_period === "Quarterly" ? (c.value || 0) / 3 : c.billing_period === "Annually" ? (c.value || 0) / 12 : c.value || 0;
      const margin = contractMonthlyValue > 0 ? ((contractMonthlyValue - totalCost) / contractMonthlyValue) * 100 : null;
      return {
        id: c.id,
        title: c.title,
        client: client?.company_name || "—",
        billing_cycle: c.billing_period,
        monthly_value: contractMonthlyValue,
        product_cost: totalCost,
        product_sell: totalSell,
        margin,
        line_items: lineItems,
        end_date: c.end_date,
      };
    }).sort((a, b) => b.monthly_value - a.monthly_value);
  }, [activeContracts, products, clients]);

  const yearlyRevenue = arr;
  const yearlyProjected12 = monthlyProjections.reduce((s, m) => s + m.revenue, 0);

  return (
    <div className="space-y-6">
      {/* Sub-nav */}
      <div className="flex gap-1 border-b border-border overflow-x-auto">
        {[["summary", "Summary"], ["products", "Products"], ["projections", "Projections"], ["detail", "Contract Detail"]].map(([k, l]) => (
          <button key={k} onClick={() => setView(k)}
            className={`px-4 py-2 text-sm transition-colors border-b-2 whitespace-nowrap ${view === k ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{l}</button>
        ))}
      </div>

      {/* SUMMARY */}
      {view === "summary" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Monthly Recurring Revenue" value={`£${mrr.toFixed(2)}`} color="green" icon={TrendingUp} sub={`${activeContracts.length} active contracts`} />
            <StatCard label="Annual Recurring Revenue" value={`£${arr.toFixed(2)}`} color="blue" icon={TrendingUp} />
            <StatCard label="Expiring in 30 Days" value={expiringSoon(30).length} color={expiringSoon(30).length > 0 ? "red" : "green"} icon={AlertCircle} sub={expiringSoon(60).length > 0 ? `${expiringSoon(60).length} in 60 days` : "All clear"} />
            <StatCard label="Draft / Inactive" value={draftContracts.length + contracts.filter(c => c.status === "Cancelled").length} color="slate" icon={FileText} sub={`${expiredContracts.length} expired`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold text-foreground mb-4">Active Contracts by Billing Cycle</h3>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={billingBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80}
                    label={({ name, value }) => `${name} (${value})`}>
                    {billingBreakdown.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v, name, props) => [props.payload.name === "count" ? v : `£${Number(v).toFixed(2)}`, name]} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="text-sm font-semibold text-foreground mb-4">Expiring Soon</h3>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {expiringSoon(90).length === 0 ? (
                  <div className="flex items-center gap-2 text-green-600 text-sm py-4">
                    <CheckCircle className="h-4 w-4" /> No contracts expiring in the next 90 days
                  </div>
                ) : expiringSoon(90).sort((a, b) => new Date(a.end_date) - new Date(b.end_date)).map(c => {
                  const days = Math.floor((new Date(c.end_date) - today) / (1000 * 60 * 60 * 24));
                  const client = clients.find(cl => cl.id === c.client_id);
                  return (
                    <div key={c.id} className="flex items-center justify-between p-2.5 bg-muted rounded-lg">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{c.title}</p>
                        <p className="text-xs text-muted-foreground">{client?.company_name || "—"} · expires {new Date(c.end_date).toLocaleDateString("en-GB")}</p>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ml-2 flex-shrink-0 ${days <= 30 ? "bg-red-100 text-red-600" : "bg-yellow-100 text-yellow-700"}`}>{days}d</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PRODUCTS */}
      {view === "products" && (
        <div className="space-y-4">
          {productStats.length === 0 ? (
            <div className="bg-card border border-border rounded-xl p-12 text-center text-muted-foreground">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p>No products linked to active contracts yet.</p>
              <p className="text-xs mt-1">Open a contract and use "Linked Products" to associate products.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-card border border-border rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-foreground mb-4">Most Used Products (Active Contracts)</h3>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={productStats.slice(0, 10)} layout="vertical">
                      <XAxis type="number" tick={tickStyle} />
                      <YAxis dataKey="name" type="category" tick={tickStyle} width={120} />
                      <Tooltip contentStyle={tooltipStyle} formatter={v => [v, "Contracts"]} />
                      <Bar dataKey="count" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="bg-card border border-border rounded-xl p-4">
                  <h3 className="text-sm font-semibold text-foreground mb-4">Cost vs Sell Price (Top Products)</h3>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={productStats.slice(0, 8)}>
                      <XAxis dataKey="name" tick={{ ...tickStyle, fontSize: 9 }} />
                      <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                      <Tooltip contentStyle={tooltipStyle} formatter={v => [`£${Number(v).toFixed(2)}`, ""]} />
                      <Legend />
                      <Bar dataKey="cost" name="Cost Price" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="sell" name="Sell Price" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-semibold text-foreground">Product Cost vs Sell Detail</h3>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                      <th className="px-4 py-2 text-left">Product</th>
                      <th className="px-4 py-2 text-left">SKU</th>
                      <th className="px-4 py-2 text-right">Contracts</th>
                      <th className="px-4 py-2 text-right">Cost Price</th>
                      <th className="px-4 py-2 text-right">Sell Price</th>
                      <th className="px-4 py-2 text-right">Margin / Unit</th>
                      <th className="px-4 py-2 text-right">Total Margin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productStats.map(p => {
                      const marginPerUnit = p.sell - p.cost;
                      const marginPct = p.sell > 0 ? (marginPerUnit / p.sell) * 100 : 0;
                      return (
                        <tr key={p.id} className="border-b border-border hover:bg-muted/50">
                          <td className="px-4 py-2.5 font-medium text-foreground">{p.name}</td>
                          <td className="px-4 py-2.5 text-muted-foreground font-mono text-xs">{p.sku || "—"}</td>
                          <td className="px-4 py-2.5 text-right text-blue-600 font-semibold">{p.count}</td>
                          <td className="px-4 py-2.5 text-right text-red-500">£{p.cost.toFixed(2)}</td>
                          <td className="px-4 py-2.5 text-right text-green-600">£{p.sell.toFixed(2)}</td>
                          <td className="px-4 py-2.5 text-right">
                            <span className={`font-semibold ${marginPerUnit >= 0 ? "text-green-600" : "text-red-500"}`}>
                              £{marginPerUnit.toFixed(2)} ({marginPct.toFixed(1)}%)
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold">
                            <span className={p.totalSell - p.totalCost >= 0 ? "text-green-600" : "text-red-500"}>
                              £{(p.totalSell - p.totalCost).toFixed(2)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* PROJECTIONS */}
      {view === "projections" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="12-Month Revenue" value={`£${yearlyProjected12.toFixed(2)}`} color="green" icon={TrendingUp} sub="Based on active contracts" />
            <StatCard label="ARR" value={`£${arr.toFixed(2)}`} color="blue" icon={TrendingUp} sub="Annual recurring revenue" />
            <StatCard label="MRR" value={`£${mrr.toFixed(2)}`} color="purple" sub="Monthly recurring revenue" />
            <StatCard label="Avg Contract Value" value={`£${activeContracts.length ? (totalActiveValue / activeContracts.length).toFixed(2) : "0.00"}`} color="amber" sub="Per active contract" />
          </div>

          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="text-sm font-semibold text-foreground mb-4">12-Month Revenue & Profit Projection</h3>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={monthlyProjections}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={tickStyle} />
                <YAxis tick={tickStyle} tickFormatter={v => `£${v}`} />
                <Tooltip contentStyle={tooltipStyle} formatter={v => [`£${Number(v).toFixed(2)}`, ""]} />
                <Legend />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#3b82f6" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="cost" name="Product Costs" stroke="#ef4444" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="profit" name="Profit" stroke="#10b981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
            <p className="text-xs text-muted-foreground mt-2">* Revenue accounts for contracts expiring during the period. Product costs based on linked product cost prices.</p>
          </div>

          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <h3 className="text-sm font-semibold text-foreground">Monthly Breakdown</h3>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-2 text-left">Month</th>
                  <th className="px-4 py-2 text-right">Revenue</th>
                  <th className="px-4 py-2 text-right">Product Costs</th>
                  <th className="px-4 py-2 text-right">Gross Profit</th>
                  <th className="px-4 py-2 text-right">Margin %</th>
                </tr>
              </thead>
              <tbody>
                {monthlyProjections.map((m, i) => {
                  const marginPct = m.revenue > 0 ? (m.profit / m.revenue) * 100 : 0;
                  return (
                    <tr key={i} className={`border-b border-border hover:bg-muted/50 ${i === 0 ? "bg-blue-50/50" : ""}`}>
                      <td className="px-4 py-2.5 font-medium text-foreground">{m.month}{i === 0 ? " (current)" : ""}</td>
                      <td className="px-4 py-2.5 text-right text-blue-600 font-semibold">£{m.revenue.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right text-red-500">£{m.cost.toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">
                        <span className={m.profit >= 0 ? "text-green-600" : "text-red-500"}>£{m.profit.toFixed(2)}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span className={`text-xs font-semibold ${marginPct >= 50 ? "text-green-600" : marginPct >= 20 ? "text-yellow-600" : "text-red-500"}`}>{marginPct.toFixed(1)}%</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-muted border-t-2 border-border font-semibold text-sm">
                  <td className="px-4 py-2.5 text-foreground">12-Month Total</td>
                  <td className="px-4 py-2.5 text-right text-blue-600">£{monthlyProjections.reduce((s, m) => s + m.revenue, 0).toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right text-red-500">£{monthlyProjections.reduce((s, m) => s + m.cost, 0).toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right text-green-600">£{monthlyProjections.reduce((s, m) => s + m.profit, 0).toFixed(2)}</td>
                  <td className="px-4 py-2.5 text-right text-muted-foreground text-xs">
                    {(() => { const r = monthlyProjections.reduce((s, m) => s + m.revenue, 0); const p = monthlyProjections.reduce((s, m) => s + m.profit, 0); return r > 0 ? `${((p / r) * 100).toFixed(1)}%` : "—"; })()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* CONTRACT DETAIL */}
      {view === "detail" && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="text-sm font-semibold text-foreground">Active Contract Performance Detail</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Cost = sum of linked product cost prices · Margin = (monthly value − cost) / monthly value</p>
          </div>
          {contractDetail.length === 0 ? (
            <p className="text-center py-12 text-muted-foreground text-sm">No active contracts</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-2 text-left">Contract</th>
                  <th className="px-4 py-2 text-left">Client</th>
                  <th className="px-4 py-2 text-left">Cycle</th>
                  <th className="px-4 py-2 text-right">Monthly £</th>
                  <th className="px-4 py-2 text-right">Product Cost</th>
                  <th className="px-4 py-2 text-right">Gross Margin</th>
                  <th className="px-4 py-2 text-left">Linked Products</th>
                  <th className="px-4 py-2 text-left">End Date</th>
                </tr>
              </thead>
              <tbody>
                {contractDetail.map(c => (
                  <tr key={c.id} className="border-b border-border hover:bg-muted/50 align-top">
                    <td className="px-4 py-2.5 font-medium text-foreground">{c.title}</td>
                    <td className="px-4 py-2.5 text-muted-foreground text-xs">{c.client}</td>
                    <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{c.billing_cycle}</span></td>
                    <td className="px-4 py-2.5 text-right font-semibold text-blue-600">£{c.monthly_value.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right text-red-500">£{c.product_cost.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right">
                      {c.margin !== null ? (
                        <span className={`font-semibold ${c.margin >= 50 ? "text-green-600" : c.margin >= 20 ? "text-yellow-600" : "text-red-500"}`}>
                          £{(c.monthly_value - c.product_cost).toFixed(2)} ({c.margin.toFixed(1)}%)
                        </span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-2.5">
                     {(c.line_items || []).length === 0 ? <span className="text-muted-foreground text-xs">None</span> : (
                       <div className="flex flex-wrap gap-1">
                         {c.line_items.map((item, i) => (
                           <span key={i} className="text-xs px-1.5 py-0.5 bg-blue-50 border border-blue-100 text-blue-700 rounded">{item.description || item.name}</span>
                         ))}
                       </div>
                     )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{c.end_date || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}