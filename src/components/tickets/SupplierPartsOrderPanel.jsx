import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import {
  Package, Plus, Truck, CheckCircle, Clock, AlertCircle, ChevronDown, ChevronRight,
  Trash2, ExternalLink, Edit2, Check, X, FileText
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PartsOrderForm from "@/components/parts/PartsOrderForm";

const STATUS_CONFIG = {
  draft: { label: "Draft", color: "bg-slate-100 text-slate-600", icon: Clock },
  approved: { label: "Approved", color: "bg-purple-100 text-purple-700", icon: CheckCircle },
  ordered: { label: "Ordered", color: "bg-blue-100 text-blue-700", icon: Truck },
  partially_received: { label: "Partial", color: "bg-yellow-100 text-yellow-700", icon: Package },
  received: { label: "Received", color: "bg-green-100 text-green-700", icon: CheckCircle },
  cancelled: { label: "Cancelled", color: "bg-red-100 text-red-700", icon: X },
};

function OrderCard({ order, ticketId, onRefresh }) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState([]);
  const [editing, setEditing] = useState(false);
  const [loadingLines, setLoadingLines] = useState(false);
  const [updatingLine, setUpdatingLine] = useState(null);
  const [showOrderForm, setShowOrderForm] = useState(false);

  const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.draft;
  const Icon = cfg.icon;

  const loadLines = async () => {
    setLoadingLines(true);
    const l = await base44.entities.PartsOrderLine.filter({ order_id: order.id }).catch(() => []);
    setLines(l);
    setLoadingLines(false);
  };

  useEffect(() => {
    if (open) loadLines();
  }, [open]);

  const toggleReceived = async (line) => {
    setUpdatingLine(line.id);
    await base44.entities.PartsOrderLine.update(line.id, { received: !line.received });
    const updated = lines.map(l => l.id === line.id ? { ...l, received: !l.received } : l);
    setLines(updated);
    // Auto-update order status based on lines
    const allReceived = updated.every(l => l.received);
    const someReceived = updated.some(l => l.received);
    const newStatus = allReceived ? "received" : someReceived ? "partially_received" : order.status;
    if (newStatus !== order.status) {
      await base44.entities.PartsOrder.update(order.id, { status: newStatus });
      onRefresh();
    }
    setUpdatingLine(null);
  };

  const advanceStatus = async (newStatus) => {
    await base44.entities.PartsOrder.update(order.id, { status: newStatus });
    onRefresh();
  };

  const receivedCount = lines.filter(l => l.received).length;
  const totalCount = lines.length;

  return (
    <div className="border border-border rounded-xl overflow-hidden bg-card">
      {showOrderForm && (
        <PartsOrderForm
          orderId={order.id}
          ticketId={ticketId}
          onClose={() => setShowOrderForm(false)}
          onSave={() => { setShowOrderForm(false); loadLines(); onRefresh(); }}
        />
      )}
      <div className="flex items-center gap-3 px-4 py-3">
        <button onClick={() => setOpen(v => !v)} className="text-muted-foreground">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        <Package className="h-4 w-4 text-orange-500 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-foreground">{order.order_number}</span>
            {order.supplier && <span className="text-xs text-muted-foreground">· {order.supplier}</span>}
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.color}`}>
              <Icon className="h-3 w-3 inline mr-1" />{cfg.label}
            </span>
            {totalCount > 0 && (
              <span className="text-xs text-muted-foreground">{receivedCount}/{totalCount} received</span>
            )}
          </div>
          {(order.total_cost > 0 || order.total_sell_price > 0) && (
            <p className="text-xs text-muted-foreground mt-0.5">
              Cost: £{(order.total_cost || 0).toFixed(2)} · Sell: £{(order.total_sell_price || 0).toFixed(2)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {/* Status advance buttons */}
          {order.status === "draft" && (
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => advanceStatus("approved")}>Approve</Button>
          )}
          {order.status === "approved" && (
            <Button size="sm" variant="outline" className="h-7 text-xs bg-blue-50 border-blue-300 text-blue-700 hover:bg-blue-100" onClick={() => advanceStatus("ordered")}>
              Mark Ordered
            </Button>
          )}
          {(order.status === "ordered" || order.status === "partially_received") && (
            <Button size="sm" variant="outline" className="h-7 text-xs bg-green-50 border-green-300 text-green-700 hover:bg-green-100" onClick={() => advanceStatus("received")}>
              All Received
            </Button>
          )}
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="Edit order" onClick={() => setShowOrderForm(true)}>
            <Edit2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {open && (
        <div className="border-t border-border bg-muted/20 p-3 space-y-2">
          {loadingLines ? (
            <p className="text-xs text-muted-foreground">Loading lines...</p>
          ) : lines.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-2">No line items.</p>
          ) : (
            lines.map(line => (
              <div key={line.id} className={`flex items-center gap-3 p-2 rounded-lg border transition-colors ${line.received ? "border-green-200 bg-green-50 dark:bg-green-900/20 dark:border-green-700/30" : "border-border bg-card"}`}>
                <button onClick={() => toggleReceived(line)} disabled={updatingLine === line.id}
                  className="flex-shrink-0">
                  {line.received
                    ? <CheckCircle className="h-4 w-4 text-green-500" />
                    : <Clock className="h-4 w-4 text-muted-foreground" />}
                </button>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${line.received ? "line-through text-muted-foreground" : "text-foreground"}`}>
                    {line.product_name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Qty: {line.quantity} · Cost: £{(line.cost_price || 0).toFixed(2)} · Sell: £{(line.sell_price || 0).toFixed(2)}
                  </p>
                </div>
                {line.received && <span className="text-xs font-medium text-green-600 flex-shrink-0">Received ✓</span>}
              </div>
            ))
          )}
          {order.notes && (
            <p className="text-xs text-muted-foreground border-t border-border pt-2 mt-2">{order.notes}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function SupplierPartsOrderPanel({ ticket, linkedInvoices, onInvoiceCreate }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [newOrderId, setNewOrderId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [linkedQuotes, setLinkedQuotes] = useState([]);
  const [showQuoteImporter, setShowQuoteImporter] = useState(false);
  const [newOrderSupplier, setNewOrderSupplier] = useState("");

  const invoicePaid = linkedInvoices?.some(inv => inv.status === "Paid" || inv.status === "Partial");
  const hasInvoice = linkedInvoices?.length > 0;

  // Load linked quotes
  useEffect(() => {
    if (!ticket.id) return;
    const quoteIds = ticket.custom_fields?.linked_quote_ids || [];
    if (quoteIds.length === 0) return;
    Promise.all(quoteIds.map(id => base44.entities.Quote.get(id).catch(() => null)))
      .then(quotes => setLinkedQuotes(quotes.filter(Boolean)))
      .catch(() => {});
  }, [ticket.id]);

  const load = async () => {
    setLoading(true);
    // Find all parts orders linked to this ticket via PartsOrderLine
    const lines = await base44.entities.PartsOrderLine.filter({ linked_tickets: ticket.id }).catch(() => []);
    const orderIds = [...new Set(lines.map(l => l.order_id).filter(Boolean))];
    if (orderIds.length === 0) { setOrders([]); setLoading(false); return; }
    const fetched = await Promise.all(orderIds.map(id => base44.entities.PartsOrder.get(id).catch(() => null)));
    setOrders(fetched.filter(Boolean));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, [ticket.id]);

  const createNewOrder = async (supplierName = "") => {
    setCreating(true);
    const res = await base44.functions.invoke('getNextPartsOrderNumber', {});
    const orderNumber = res.data?.order_number || `PO-${Date.now().toString().slice(-6)}`;
    const order = await base44.entities.PartsOrder.create({
      order_number: orderNumber,
      supplier: supplierName || undefined,
      status: "draft",
      notes: `Parts order for ticket #${ticket.ticket_number || ticket.id.slice(0,6)}`,
    });
    setNewOrderId(order.id);
    setCreating(false);
  };

  const createOrderFromQuote = async (quote, section) => {
    setCreating(true);

    // Group items by vendor/supplier
    const groups = {};
    for (const item of (section.items || [])) {
      const vendor = item.vendor || item.supplier || "Unspecified";
      if (!groups[vendor]) groups[vendor] = [];
      groups[vendor].push(item);
    }

    const vendors = Object.keys(groups);
    for (const vendor of vendors) {
      const res = await base44.functions.invoke('getNextPartsOrderNumber', {});
      const orderNumber = res.data?.order_number || `PO-${Date.now().toString().slice(-6)}`;
      const order = await base44.entities.PartsOrder.create({
        order_number: orderNumber,
        supplier: vendor !== "Unspecified" ? vendor : undefined,
        status: "draft",
        notes: `Parts order from Quote #${quote.quote_number} - ${section.title}${vendors.length > 1 ? ` (${vendor})` : ""}`,
        custom_fields: { source_quote_id: quote.id, source_section_id: section.id },
      });

      const lineItems = groups[vendor].map(item => ({
        order_id: order.id,
        product_name: item.name,
        quantity: item.quantity || 1,
        cost_price: item.cost_price_ex_vat || 0,
        sell_price: item.unit_price || 0,
        linked_tickets: [ticket.id],
        received: false,
      }));
      await base44.entities.PartsOrderLine.bulkCreate(lineItems);
    }

    setCreating(false);
    load();
  };

  const pendingCount = orders.filter(o => !["received", "cancelled"].includes(o.status)).length;
  const allReceived = orders.length > 0 && orders.every(o => o.status === "received" || o.status === "cancelled");

  return (
    <div className="space-y-4">
      {/* Invoice gate warning */}
      {!hasInvoice && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/30">
          <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Invoice Required First</p>
            <p className="text-xs text-amber-600 dark:text-amber-500">Please raise and send an invoice to the customer before placing parts orders.</p>
            {onInvoiceCreate && (
              <button onClick={onInvoiceCreate} className="text-xs text-amber-700 underline hover:no-underline mt-1">Create invoice →</button>
            )}
          </div>
        </div>
      )}

      {hasInvoice && !invoicePaid && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700/30">
          <Clock className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">Awaiting Payment</p>
            <p className="text-xs text-blue-600 dark:text-blue-500">Invoice has been raised. You can still create parts orders while awaiting payment.</p>
          </div>
        </div>
      )}

      {invoicePaid && (
        <div className="flex items-center gap-2 p-2.5 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/30">
          <CheckCircle className="h-3.5 w-3.5 text-green-600 flex-shrink-0" />
          <p className="text-xs font-medium text-green-700 dark:text-green-400">Payment received — proceed with parts ordering</p>
        </div>
      )}

      {/* All received banner */}
      {allReceived && orders.length > 0 && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/30">
          <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
          <p className="text-sm font-medium text-green-700 dark:text-green-400">All parts received — ready to build!</p>
        </div>
      )}

      {/* Linked Quotes - Pull Parts */}
      {linkedQuotes.filter(q => q.status === "approved").length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-500" />
            <p className="text-sm font-medium text-foreground">Approved Quotes</p>
          </div>
          {linkedQuotes.filter(q => q.status === "approved").map(quote => (
            <div key={quote.id} className="border border-blue-200 dark:border-blue-700/30 rounded-lg bg-blue-50 dark:bg-blue-900/20 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-blue-700 dark:text-blue-300">
                    Quote #{quote.quote_number || quote.id.slice(0,6)} - {quote.title}
                  </p>
                  <p className="text-xs text-blue-600 dark:text-blue-400">
                    Total: £{(quote.total || 0).toFixed(2)} · Approved: {quote.approved_at ? new Date(quote.approved_at).toLocaleDateString("en-GB") : "N/A"}
                  </p>
                </div>
              </div>
              {/* Show sections */}
              {(quote.sections || []).map((section, idx) => {
                // Group items by vendor for preview
                const vendorGroups = {};
                for (const item of (section.items || [])) {
                  const v = item.vendor || item.supplier || "Unspecified";
                  if (!vendorGroups[v]) vendorGroups[v] = [];
                  vendorGroups[v].push(item);
                }
                const vendors = Object.keys(vendorGroups);
                return (
                  <div key={section.id || idx} className="border-t border-blue-200 dark:border-blue-700/30 pt-2 mt-2">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-xs font-medium text-blue-700 dark:text-blue-300">{section.title}</p>
                        <p className="text-xs text-blue-600 dark:text-blue-400">
                          {(section.items || []).length} items · £{(section.section_total || 0).toFixed(2)}
                          {vendors.length > 1 && <span className="ml-1 font-medium">· {vendors.length} vendors → {vendors.length} POs</span>}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs bg-white border-blue-300 text-blue-700 hover:bg-blue-50"
                        onClick={() => createOrderFromQuote(quote, section)}
                        disabled={creating}
                      >
                        <Package className="h-3.5 w-3.5 mr-1" />
                        {creating ? "Creating..." : vendors.length > 1 ? `Create ${vendors.length} Orders` : "Create Order"}
                      </Button>
                    </div>
                    {/* Preview by vendor */}
                    <div className="space-y-1.5">
                      {vendors.map(vendor => (
                        <div key={vendor} className="bg-blue-100/50 dark:bg-blue-800/20 rounded px-2 py-1">
                          <p className="text-xs font-medium text-blue-700 dark:text-blue-300 flex items-center gap-1">
                            <Truck className="h-3 w-3" /> {vendor}
                            <span className="font-normal text-blue-500">({vendorGroups[vendor].length} item{vendorGroups[vendor].length !== 1 ? "s" : ""})</span>
                          </p>
                          {vendorGroups[vendor].slice(0, 2).map((item, i) => (
                            <p key={i} className="text-xs text-blue-600 dark:text-blue-400 truncate pl-4">• {item.name} (Qty: {item.quantity || 1})</p>
                          ))}
                          {vendorGroups[vendor].length > 2 && (
                            <p className="text-xs text-blue-500 pl-4">+ {vendorGroups[vendor].length - 2} more...</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Orders */}
      {loading ? (
        <p className="text-xs text-muted-foreground py-2">Loading orders...</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4 bg-muted/30 rounded-lg">No parts orders yet.</p>
      ) : (
        <div className="space-y-2">
          {orders.map(order => (
            <OrderCard key={order.id} order={order} ticketId={ticket.id} onRefresh={load} />
          ))}
        </div>
      )}

      {/* New order button */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Supplier / Vendor (optional)"
          value={newOrderSupplier}
          onChange={e => setNewOrderSupplier(e.target.value)}
          className="h-8 text-xs w-48"
          disabled={creating || !hasInvoice}
        />
        <Button
          size="sm"
          onClick={() => createNewOrder(newOrderSupplier)}
          disabled={creating || !hasInvoice}
          className="bg-orange-600 hover:bg-orange-700 gap-1.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> {creating ? "Creating..." : "New Parts Order"}
        </Button>
        {pendingCount > 0 && (
          <span className="flex items-center text-xs text-amber-600 gap-1">
            <AlertCircle className="h-3.5 w-3.5" /> {pendingCount} order{pendingCount !== 1 ? "s" : ""} pending
          </span>
        )}
      </div>

      {/* Inline order form for newly created orders */}
      {newOrderId && (
        <PartsOrderForm
          orderId={newOrderId}
          ticketId={ticket.id}
          onClose={() => setNewOrderId(null)}
          onSave={() => { setNewOrderId(null); load(); }}
        />
      )}
    </div>
  );
}