import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { FileText, Ticket, Download, ChevronDown, ChevronUp, Clock, CheckCircle, AlertCircle, XCircle, Circle, RefreshCw, HardDrive } from "lucide-react";

const STATUS_STYLES = {
  Paid: "bg-green-500/20 text-green-400 border-green-500/30",
  Partial: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  Overdue: "bg-red-500/20 text-red-400 border-red-500/30",
  Sent: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  Draft: "bg-slate-500/20 text-slate-400 border-slate-500/30",
  Cancelled: "bg-slate-500/20 text-slate-400 border-slate-500/30",
};

const TICKET_STATUS_ICON = {
  Resolved: CheckCircle,
  Closed: CheckCircle,
  Cancelled: XCircle,
  New: Circle,
  default: Clock,
};

function StatusBadge({ status, styles }) {
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${styles[status] || styles.default || "bg-slate-500/20 text-slate-400 border-slate-500/30"}`}>
      {status}
    </span>
  );
}

function InvoiceCard({ invoice }) {
  const [open, setOpen] = useState(false);
  const balance = Math.max(0, (invoice.total || 0) - (invoice.amount_paid || 0));

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-4 text-left hover:bg-slate-700/50 transition-colors">
        <div className="flex items-center gap-4">
          <FileText className="h-5 w-5 text-blue-400 flex-shrink-0" />
          <div>
            <p className="text-white font-medium">{invoice.invoice_number}</p>
            <p className="text-slate-400 text-xs mt-0.5">{invoice.invoice_date} {invoice.due_date && `· Due ${invoice.due_date}`}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-white font-semibold">£{(invoice.total || 0).toFixed(2)}</p>
            {balance > 0 && <p className="text-yellow-400 text-xs">Balance: £{balance.toFixed(2)}</p>}
          </div>
          <StatusBadge status={invoice.status} styles={STATUS_STYLES} />
          {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700 p-4 space-y-3">
          {(invoice.items || []).length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-500 text-xs border-b border-slate-700">
                  <th className="text-left pb-2">Description</th>
                  <th className="text-center pb-2">Qty</th>
                  <th className="text-right pb-2">Unit</th>
                  <th className="text-right pb-2">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {invoice.items.map((item, i) => (
                  <tr key={i}>
                    <td className="py-2 text-slate-300">
                      <div>{item.description}</div>
                      {item.short_description && <div className="text-xs text-slate-500">{item.short_description}</div>}
                    </td>
                    <td className="py-2 text-center text-slate-400">{item.quantity || item.qty || 1}</td>
                    <td className="py-2 text-right text-slate-400">£{(parseFloat(item.unit_price || item.price || 0)).toFixed(2)}</td>
                    <td className="py-2 text-right text-white">£{(parseFloat(item.total || (item.unit_price || item.price || 0) * (item.quantity || item.qty || 1))).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="flex justify-end gap-8 text-sm pt-2 border-t border-slate-700">
            <div className="space-y-1 text-right">
              <div className="flex gap-8 text-slate-400"><span>Subtotal</span><span>£{(invoice.subtotal || 0).toFixed(2)}</span></div>
              <div className="flex gap-8 text-slate-400"><span>VAT</span><span>£{(invoice.vat_amount || 0).toFixed(2)}</span></div>
              <div className="flex gap-8 text-white font-bold"><span>Total</span><span>£{(invoice.total || 0).toFixed(2)}</span></div>
              {(invoice.amount_paid || 0) > 0 && (
                <div className="flex gap-8 text-green-400"><span>Paid</span><span>£{(invoice.amount_paid || 0).toFixed(2)}</span></div>
              )}
            </div>
          </div>
          {invoice.notes && (
            <p className="text-xs text-slate-400 bg-slate-700/50 rounded-lg p-3">{invoice.notes}</p>
          )}
        </div>
      )}
    </div>
  );
}

function AssetCard({ asset, product }) {
  const [open, setOpen] = useState(false);
  const isWarrantyExpired = asset.warranty_expiry && new Date(asset.warranty_expiry) < new Date();

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-4 text-left hover:bg-slate-700/50 transition-colors">
        <div className="flex items-center gap-4">
          <HardDrive className="h-5 w-5 text-blue-400 flex-shrink-0" />
          <div>
            <p className="text-white font-medium">{asset.name}</p>
            <p className="text-slate-400 text-xs mt-0.5">{asset.asset_tag || asset.serial_number || "No tag"} · {asset.asset_type}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${
            asset.status === "Active" ? "bg-green-500/20 text-green-400 border-green-500/30" :
            asset.status === "In Repair" ? "bg-orange-500/20 text-orange-400 border-orange-500/30" :
            asset.status === "Retired" ? "bg-slate-500/20 text-slate-400 border-slate-500/30" :
            "bg-yellow-500/20 text-yellow-400 border-yellow-500/30"
          }`}>{asset.status}</span>
          {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700 p-4 space-y-2">
          {product && <p className="text-sm text-slate-300"><span className="text-slate-500">Product:</span> {product.name}</p>}
          {asset.manufacturer && <p className="text-sm text-slate-300"><span className="text-slate-500">Manufacturer:</span> {asset.manufacturer}</p>}
          {asset.model && <p className="text-sm text-slate-300"><span className="text-slate-500">Model:</span> {asset.model}</p>}
          <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
            {asset.purchase_date && <span>Purchased: <span className="text-slate-300">{new Date(asset.purchase_date).toLocaleDateString("en-GB")}</span></span>}
            {asset.warranty_expiry && (
              <span className={isWarrantyExpired ? "text-red-400" : ""}>
                Warranty: <span className={isWarrantyExpired ? "text-red-400" : "text-slate-300"}>{new Date(asset.warranty_expiry).toLocaleDateString("en-GB")}</span>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TicketCard({ ticket }) {
   const [open, setOpen] = useState(false);
   const Icon = TICKET_STATUS_ICON[ticket.status] || TICKET_STATUS_ICON.default;
   const isResolved = ["Resolved", "Closed", "Cancelled"].includes(ticket.status);

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-4 text-left hover:bg-slate-700/50 transition-colors">
        <div className="flex items-center gap-4">
          <Icon className={`h-5 w-5 flex-shrink-0 ${isResolved ? "text-green-400" : "text-blue-400"}`} />
          <div>
            <p className="text-white font-medium">{ticket.title}</p>
            <p className="text-slate-400 text-xs mt-0.5">{ticket.ticket_number} · {ticket.ticket_type}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${
            ticket.priority === "Critical" ? "bg-red-500/20 text-red-400 border-red-500/30" :
            ticket.priority === "High" ? "bg-orange-500/20 text-orange-400 border-orange-500/30" :
            "bg-slate-500/20 text-slate-400 border-slate-500/30"
          }`}>{ticket.priority}</span>
          <span className="text-xs px-2 py-0.5 rounded-full border bg-blue-500/10 text-blue-300 border-blue-500/20">{ticket.status}</span>
          {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="border-t border-slate-700 p-4 space-y-2">
          {ticket.description && <p className="text-sm text-slate-300 whitespace-pre-wrap">{ticket.description}</p>}
          <div className="flex flex-wrap gap-4 text-xs text-slate-500 pt-1">
            {ticket.assigned_to && <span>Assigned to: <span className="text-slate-300">{ticket.assigned_to}</span></span>}
            {ticket.due_date && <span>Due: <span className="text-slate-300">{new Date(ticket.due_date).toLocaleDateString("en-GB")}</span></span>}
            {ticket.created_date && <span>Opened: <span className="text-slate-300">{new Date(ticket.created_date).toLocaleDateString("en-GB")}</span></span>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClientPortal() {
  const [user, setUser] = useState(null);
  const [client, setClient] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [assets, setAssets] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("invoices");
  const [notFound, setNotFound] = useState(false);

  const load = async () => {
    setLoading(true);
    const me = await base44.auth.me();
    setUser(me);
    const clients = await base44.entities.Client.filter({ email: me.email });
    if (!clients[0]) { setNotFound(true); setLoading(false); return; }
    const c = clients[0];
    setClient(c);
    const [invs, tix, assets_, prods] = await Promise.all([
      base44.entities.Invoice.filter({ client_id: c.id }, "-invoice_date"),
      base44.entities.Ticket.filter({ client_id: c.id }, "-created_date"),
      base44.entities.Asset.filter({ client_id: c.id }, "-updated_date"),
      base44.entities.Product.list(),
    ]);
    setInvoices(invs.filter(i => i.status !== "Draft" && i.status !== "Cancelled"));
    setTickets(tix);
    setAssets(assets_);
    setProducts(prods);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  if (loading) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center">
      <div className="w-8 h-8 border-4 border-slate-700 border-t-blue-500 rounded-full animate-spin" />
    </div>
  );

  if (notFound) return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-8 max-w-md text-center">
        <AlertCircle className="h-10 w-10 text-yellow-400 mx-auto mb-3" />
        <h2 className="text-white text-lg font-semibold mb-2">Account Not Found</h2>
        <p className="text-slate-400 text-sm">No client account is linked to <span className="text-white">{user?.email}</span>. Please contact support.</p>
      </div>
    </div>
  );

  const openTickets = tickets.filter(t => !["Resolved", "Closed", "Cancelled"].includes(t.status));
  const closedTickets = tickets.filter(t => ["Resolved", "Closed", "Cancelled"].includes(t.status));
  const unpaidInvoices = invoices.filter(i => ["Sent", "Overdue", "Partial"].includes(i.status));

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Header */}
      <div className="bg-slate-900 border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-white">Client Portal</h1>
            <p className="text-slate-400 text-sm">{client?.company_name}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-slate-400 text-sm">{user?.email}</span>
            <button onClick={load} className="text-slate-400 hover:text-white transition-colors">
              <RefreshCw className="h-4 w-4" />
            </button>
            <button onClick={() => base44.auth.logout()} className="text-xs text-slate-400 hover:text-white border border-slate-700 rounded-md px-3 py-1.5 transition-colors">
              Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Summary cards */}
         <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
           {[
             { label: "Open Tickets", value: openTickets.length, color: "text-blue-400" },
             { label: "Total Assets", value: assets.length, color: "text-cyan-400" },
             { label: "Invoices Outstanding", value: unpaidInvoices.length, color: "text-yellow-400" },
             { label: "Amount Due", value: `£${unpaidInvoices.reduce((s, i) => s + Math.max(0, (i.total || 0) - (i.amount_paid || 0)), 0).toFixed(2)}`, color: "text-red-400" },
           ].map(({ label, value, color }) => (
            <div key={label} className="bg-slate-800 border border-slate-700 rounded-xl p-4 text-center">
              <p className={`text-2xl font-bold ${color}`}>{value}</p>
              <p className="text-slate-400 text-xs mt-1">{label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
         <div className="flex border-b border-slate-800 gap-1">
           {[
             { key: "invoices", label: `Invoices (${invoices.length})`, icon: FileText },
             { key: "tickets", label: `Support Tickets (${tickets.length})`, icon: Ticket },
             { key: "assets", label: `Asset History (${assets.length})`, icon: HardDrive },
           ].map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${tab === key ? "border-blue-500 text-white" : "border-transparent text-slate-400 hover:text-white"}`}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>

        {/* Invoices Tab */}
        {tab === "invoices" && (
          <div className="space-y-3">
            {invoices.length === 0 ? (
              <div className="text-center py-12 text-slate-500">No invoices found.</div>
            ) : (
              invoices.map(inv => <InvoiceCard key={inv.id} invoice={inv} />)
            )}
          </div>
        )}

        {/* Tickets Tab */}
         {tab === "tickets" && (
           <div className="space-y-4">
             {openTickets.length > 0 && (
               <div className="space-y-2">
                 <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active ({openTickets.length})</h3>
                 {openTickets.map(t => <TicketCard key={t.id} ticket={t} />)}
               </div>
             )}
             {closedTickets.length > 0 && (
               <div className="space-y-2">
                 <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Resolved / Closed ({closedTickets.length})</h3>
                 {closedTickets.map(t => <TicketCard key={t.id} ticket={t} />)}
               </div>
             )}
             {tickets.length === 0 && <div className="text-center py-12 text-slate-500">No support tickets found.</div>}
           </div>
         )}

        {/* Asset History Tab */}
         {tab === "assets" && (
           <div className="space-y-3">
             {assets.length === 0 ? (
               <div className="text-center py-12 text-slate-500">No assets found.</div>
             ) : (
               assets.map(a => {
                 const prod = products.find(p => p.id === a.product_id);
                 return <AssetCard key={a.id} asset={a} product={prod} />;
               })
             )}
           </div>
         )}
        </div>
        </div>
        );
        }