import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Ticket, CheckCircle2, FileText, Package, ShoppingCart, UserPlus,
  Receipt, Banknote, ChevronDown, ChevronRight
} from "lucide-react";

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function Section({ title, icon: Icon, color, count, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const colorClasses = {
    blue: "bg-blue-50 text-blue-600 border-blue-200",
    green: "bg-green-50 text-green-600 border-green-200",
    purple: "bg-purple-50 text-purple-600 border-purple-200",
    amber: "bg-amber-50 text-amber-600 border-amber-200",
    cyan: "bg-cyan-50 text-cyan-600 border-cyan-200",
    slate: "bg-slate-50 text-slate-600 border-slate-200",
    indigo: "bg-indigo-50 text-indigo-600 border-indigo-200",
    emerald: "bg-emerald-50 text-emerald-600 border-emerald-200",
  };
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className={`h-8 w-8 rounded-lg flex items-center justify-center border ${colorClasses[color]}`}>
            <Icon className="h-4 w-4" />
          </span>
          <div className="text-left">
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="text-xs text-muted-foreground">{count} item{count === 1 ? "" : "s"}</p>
          </div>
        </div>
        {open ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="border-t border-border">
          {count === 0 ? (
            <p className="text-center text-xs text-muted-foreground py-6">No activity in this period</p>
          ) : children}
        </div>
      )}
    </div>
  );
}

export default function ActivityReport({
  newTickets = [],
  resolvedTickets = [],
  newQuotes = [],
  eposSales = [],
  partsOrders = [],
  newClients = [],
  newInvoices = [],
  payments = [],
  clientMap = {},
  periodLabel = "",
}) {
  const navigate = useNavigate();
  const totalEpos = eposSales.reduce((s, sale) => s + (sale.total || 0), 0);
  const totalPartsCost = partsOrders.reduce((s, po) => s + (po.total_cost || 0), 0);
  const totalQuoteValue = newQuotes.reduce((s, q) => s + (q.total || 0), 0);
  const totalInvoiceValue = newInvoices.reduce((s, i) => s + (i.total || 0), 0);
  const totalPayments = payments.reduce((s, p) => s + (p.amount || 0), 0);

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "New Tickets", value: newTickets.length, icon: Ticket, color: "text-blue-600 bg-blue-50" },
          { label: "Resolved", value: resolvedTickets.length, icon: CheckCircle2, color: "text-green-600 bg-green-50" },
          { label: "New Quotes", value: newQuotes.length, icon: FileText, color: "text-purple-600 bg-purple-50" },
          { label: "Parts Orders", value: partsOrders.length, icon: Package, color: "text-amber-600 bg-amber-50" },
          { label: "EPOS Sales", value: eposSales.length, icon: ShoppingCart, color: "text-cyan-600 bg-cyan-50" },
          { label: "New Clients", value: newClients.length, icon: UserPlus, color: "text-slate-600 bg-slate-50" },
          { label: "New Invoices", value: newInvoices.length, icon: Receipt, color: "text-indigo-600 bg-indigo-50" },
          { label: "Payments", value: payments.length, icon: Banknote, color: "text-emerald-600 bg-emerald-50" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-3 flex items-center gap-3">
            <span className={`h-9 w-9 rounded-lg flex items-center justify-center ${color}`}>
              <Icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-2xl font-bold text-foreground leading-none">{value}</p>
              <p className="text-xs text-muted-foreground mt-1">{label}</p>
            </div>
          </div>
        ))}
      </div>

      {periodLabel && (
        <p className="text-xs text-muted-foreground">Period: <span className="font-medium text-foreground">{periodLabel}</span></p>
      )}

      <div className="space-y-3">
        {/* New Tickets */}
        <Section title="New Tickets" icon={Ticket} color="blue" count={newTickets.length}>
          <div className="divide-y divide-border">
            {[...newTickets].sort((a, b) => new Date(b.created_date) - new Date(a.created_date)).map(t => {
              const client = clientMap[t.client_id];
              return (
                <div key={t.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                  <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0">{t.ticket_number || "—"}</span>
                  <div className="flex-1 min-w-0">
                    <Link to={`/tickets/${t.id}`} className="text-sm font-medium text-foreground hover:text-primary truncate block">{t.title}</Link>
                    <p className="text-xs text-muted-foreground">
                      {t.ticket_type}{client ? ` · ${client.company_name}` : ""} · <span className={`font-medium ${t.priority === "Critical" ? "text-red-600" : t.priority === "High" ? "text-orange-600" : ""}`}>{t.priority}</span>
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(t.created_date)}</span>
                </div>
              );
            })}
          </div>
        </Section>

        {/* Resolved Tickets */}
        <Section title="Resolved Tickets" icon={CheckCircle2} color="green" count={resolvedTickets.length}>
          <div className="divide-y divide-border">
            {[...resolvedTickets].sort((a, b) => new Date(b.resolved_date) - new Date(a.resolved_date)).map(t => {
              const client = clientMap[t.client_id];
              return (
                <div key={t.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                  <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0">{t.ticket_number || "—"}</span>
                  <div className="flex-1 min-w-0">
                    <Link to={`/tickets/${t.id}`} className="text-sm font-medium text-foreground hover:text-primary truncate block">{t.title}</Link>
                    <p className="text-xs text-muted-foreground">
                      {t.ticket_type}{client ? ` · ${client.company_name}` : ""} · {t.status}
                    </p>
                  </div>
                  <span className="text-xs text-green-600 flex-shrink-0">{fmtDate(t.resolved_date)}</span>
                </div>
              );
            })}
          </div>
        </Section>

        {/* New Quotes */}
        <Section title="New Quotes" icon={FileText} color="purple" count={newQuotes.length}
          defaultOpen={newQuotes.length > 0}>
          {newQuotes.length > 0 && (
            <div className="px-4 py-2 border-b border-border flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Total quoted value</span>
              <span className="font-semibold text-purple-600">£{totalQuoteValue.toFixed(2)}</span>
            </div>
          )}
          <div className="divide-y divide-border">
            {[...newQuotes].sort((a, b) => new Date(b.quote_date) - new Date(a.quote_date)).map(q => {
              const client = clientMap[q.client_id];
              return (
                <div key={q.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                  <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0">{q.quote_number || "—"}</span>
                  <div className="flex-1 min-w-0">
                    <Link to={`/quote/${q.id}`} className="text-sm font-medium text-foreground hover:text-primary truncate block">{q.title || "Untitled quote"}</Link>
                    <p className="text-xs text-muted-foreground">
                      {client?.company_name || "—"} · <span className="capitalize">{q.status}</span>
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-foreground flex-shrink-0">£{(q.total || 0).toFixed(2)}</span>
                  <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(q.quote_date)}</span>
                </div>
              );
            })}
          </div>
        </Section>

        {/* Parts Orders */}
        <Section title="Parts Orders" icon={Package} color="amber" count={partsOrders.length}
          defaultOpen={partsOrders.length > 0}>
          {partsOrders.length > 0 && (
            <div className="px-4 py-2 border-b border-border flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Total parts cost</span>
              <span className="font-semibold text-amber-600">£{totalPartsCost.toFixed(2)}</span>
            </div>
          )}
          <div className="divide-y divide-border">
            {[...partsOrders].sort((a, b) => new Date(b.received_date || b.ordered_date) - new Date(a.received_date || a.ordered_date)).map(po => (
              <div key={po.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0">{po.order_number || "—"}</span>
                <div className="flex-1 min-w-0">
                  <Link to="/parts-orders" className="text-sm font-medium text-foreground hover:text-primary truncate block">{po.supplier || "Unknown supplier"}</Link>
                  <p className="text-xs text-muted-foreground">
                    <span className="capitalize">{po.status}</span> · {po.received_date ? "Received" : "Ordered"}
                  </p>
                </div>
                <span className="text-xs font-semibold text-foreground flex-shrink-0">£{(po.total_cost || 0).toFixed(2)}</span>
                <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(po.received_date || po.ordered_date)}</span>
              </div>
            ))}
          </div>
        </Section>

        {/* EPOS Sales */}
        <Section title="EPOS Sales" icon={ShoppingCart} color="cyan" count={eposSales.length}
          defaultOpen={eposSales.length > 0}>
          {eposSales.length > 0 && (
            <div className="px-4 py-2 border-b border-border flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Total sales value</span>
              <span className="font-semibold text-cyan-600">£{totalEpos.toFixed(2)}</span>
            </div>
          )}
          <div className="divide-y divide-border">
            {[...eposSales].sort((a, b) => new Date(b.created_date) - new Date(a.created_date)).map(s => {
              const items = s.items || [];
              const itemCount = items.reduce((sum, it) => sum + (it.qty || it.quantity || 1), 0);
              const firstItem = items[0];
              const itemSummary = items.length === 0
                ? "No items"
                : items.length === 1
                  ? (firstItem.name || firstItem.description || "Item")
                  : `${firstItem?.name || firstItem?.description || "Item"} +${items.length - 1} more`;
              return (
                <div key={s.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                  <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0">{s.sale_number || "—"}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{s.client_name || "Walk-in sale"}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {itemSummary}{itemCount > 0 ? ` · ${itemCount} item${itemCount === 1 ? "" : "s"}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="capitalize">{s.status}</span> · {s.payment_type || "—"}{s.served_by ? ` · ${s.served_by}` : ""}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs font-semibold text-foreground">£{(s.total || 0).toFixed(2)}</p>
                    {s.subtotal != null && s.total != null && s.subtotal !== s.total && (
                      <p className="text-xs text-muted-foreground">inc. £{((s.total || 0) - (s.subtotal || 0)).toFixed(2)} VAT</p>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(s.created_date)}</span>
                </div>
              );
            })}
          </div>
        </Section>

        {/* New Invoices */}
        <Section title="New Invoices" icon={Receipt} color="indigo" count={newInvoices.length}
          defaultOpen={newInvoices.length > 0}>
          {newInvoices.length > 0 && (
            <div className="px-4 py-2 border-b border-border flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Total invoiced value</span>
              <span className="font-semibold text-indigo-600">£{totalInvoiceValue.toFixed(2)}</span>
            </div>
          )}
          <div className="divide-y divide-border">
            {[...newInvoices].sort((a, b) => new Date(b.invoice_date) - new Date(a.invoice_date)).map(inv => {
              const client = clientMap[inv.client_id];
              const itemCount = (inv.items || []).reduce((sum, it) => sum + (it.qty || it.quantity || 1), 0);
              const amountPaid = inv.amount_paid || 0;
              const outstanding = (inv.total || 0) - amountPaid;
              return (
                <div key={inv.id} onDoubleClick={() => navigate(`/invoices/${inv.id}`)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 cursor-pointer">
                  <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0 underline decoration-dotted">{inv.invoice_number || "—"}</span>
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium text-foreground truncate block">
                      {client?.company_name || "Unknown client"}
                    </span>
                    <p className="text-xs text-muted-foreground truncate">
                      {itemCount} line item{itemCount === 1 ? "" : "s"}{(inv.items || []).length > 0 ? ` · ${(inv.items || []).slice(0, 2).map(i => i.name || i.description).filter(Boolean).join(", ")}${(inv.items || []).length > 2 ? "…" : ""}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="capitalize">{inv.status}</span>{inv.source_type ? ` · ${inv.source_type}` : ""}{inv.payment_terms ? ` · ${inv.payment_terms}` : ""}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs font-semibold text-foreground">£{(inv.total || 0).toFixed(2)}</p>
                    {amountPaid > 0 && outstanding > 0 && (
                      <p className="text-xs text-amber-600">£{outstanding.toFixed(2)} due</p>
                    )}
                    {amountPaid > 0 && outstanding <= 0 && (
                      <p className="text-xs text-green-600">Paid</p>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(inv.invoice_date)}</span>
                </div>
              );
            })}
          </div>
        </Section>

        {/* Payments Received */}
        <Section title="Payments Received" icon={Banknote} color="emerald" count={payments.length}
          defaultOpen={payments.length > 0}>
          {payments.length > 0 && (
            <div className="px-4 py-2 border-b border-border flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Total received</span>
              <span className="font-semibold text-emerald-600">£{totalPayments.toFixed(2)}</span>
            </div>
          )}
          <div className="divide-y divide-border">
            {payments.map(p => {
              const client = clientMap[p.client_id];
              return (
                <div key={p.id} onDoubleClick={() => navigate(`/invoices/${p.invoice_id}`)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 cursor-pointer">
                  <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0 underline decoration-dotted">{p.invoice_number || "—"}</span>
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium text-foreground truncate block">
                      {client?.company_name || "Unknown client"}
                    </span>
                    <p className="text-xs text-muted-foreground">
                      <span className="capitalize">{p.payment_type}</span>{p.invoice_status ? ` · ${p.invoice_status}` : ""}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-600 flex-shrink-0">£{(p.amount || 0).toFixed(2)}</span>
                  <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(p.payment_date)}</span>
                </div>
              );
            })}
          </div>
        </Section>

        {/* New Clients */}
        <Section title="New Clients" icon={UserPlus} color="slate" count={newClients.length}
          defaultOpen={newClients.length > 0}>
          <div className="divide-y divide-border">
            {[...newClients].sort((a, b) => new Date(b.created_date) - new Date(a.created_date)).map(c => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                <span className="text-xs font-mono text-muted-foreground w-24 flex-shrink-0">{c.client_ref || "—"}</span>
                <div className="flex-1 min-w-0">
                  <Link to={`/clients/${c.id}`} className="text-sm font-medium text-foreground hover:text-primary truncate block">{c.company_name}</Link>
                  <p className="text-xs text-muted-foreground">
                    {c.client_type || "—"} · <span className={c.status === "Active" ? "text-green-600" : ""}>{c.status || "—"}</span>{c.city ? ` · ${c.city}` : ""}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground flex-shrink-0">{fmtDate(c.created_date)}</span>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}