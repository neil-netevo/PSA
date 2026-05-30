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

// Extract domain from a URL for grouping
function extractDomain(url) {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.replace("www.", "");
    // Map common domains to friendly names
    const aliases = { "amazon.co.uk": "Amazon UK", "amazon.com": "Amazon US", "ebay.co.uk": "eBay UK", "ebay.com": "eBay US", "scan.co.uk": "Scan", "ebuyer.com": "Ebuyer", "box.co.uk": "Box.co.uk", "overclockers.co.uk": "Overclockers", "cclonline.com": "CCL Online" };
    return aliases[host] || host;
  } catch { return null; }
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
  const [assigningSection, setAssigningSection] = useState(null); // { quote, section }
  const [vendorAssignment, setVendorAssignment] = useState({}); // { itemId: vendorName }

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

  const ensureVendors = async (vendorNames) => {
    const allVendors = await base44.entities.Vendor.list().catch(() => []);
    const websiteMap = {
      "Amazon UK": "https://www.amazon.co.uk", "Amazon US": "https://www.amazon.com",
      "eBay UK": "https://www.ebay.co.uk", "eBay US": "https://www.ebay.com",
      "Scan": "https://www.scan.co.uk", "Ebuyer": "https://www.ebuyer.com",
      "Overclockers": "https://www.overclockers.co.uk", "CCL Online": "https://www.cclonline.com",
      "Box.co.uk": "https://www.box.co.uk", "Ingram Micro": "https://www.ingrammicro.com",
      "Tech Data": "https://www.techdata.com",
    };
    for (const name of vendorNames) {
      if (!name || name === "Unspecified") continue;
      const exists = allVendors.some(v => v.name.toLowerCase() === name.toLowerCase());
      if (!exists) {
        await base44.entities.Vendor.create({
          name,
          vendor_type: "Supplier",
          website: websiteMap[name] || "",
          notes: "Auto-created from parts order",
        }).catch(() => {});
      }
    }
  };

  const createOrderFromQuote = async (quote, section, itemVendorMap) => {
    setCreating(true);

    // Group items by assigned vendor
    const groups = {};
    for (const item of (section.items || [])) {
      const vendor = itemVendorMap?.[item.id] || item.vendor || extractDomain(item.supplier_url) || "Unspecified";
      if (!groups[vendor]) groups[vendor] = [];
      groups[vendor].push(item);
    }

    // Ensure a Vendor record exists for each vendor before creating orders
    await ensureVendors(Object.keys(groups));

    for (const [vendor, items] of Object.entries(groups)) {
      const res = await base44.functions.invoke('getNextPartsOrderNumber', {});
      const orderNumber = res.data?.order_number || `PO-${Date.now().toString().slice(-6)}`;
      const order = await base44.entities.PartsOrder.create({
        order_number: orderNumber,
        supplier: vendor !== "Unspecified" ? vendor : undefined,
        status: "draft",
        notes: `Parts order from Quote #${quote.quote_number} - ${section.title}${Object.keys(groups).length > 1 ? ` (${vendor})` : ""}`,
        custom_fields: { source_quote_id: quote.id, source_section_id: section.id },
      });

      const lineItems = items.map(item => ({
        order_id: order.id,
        product_name: item.name,
        quantity: item.quantity || 1,
        cost_price: item.cost_price_ex_vat || 0,
        sell_price: item.unit_price || 0,
        product_url: item.supplier_url || "",
        linked_tickets: [ticket.id],
        received: false,
      }));
      await base44.entities.PartsOrderLine.bulkCreate(lineItems);
    }

    setCreating(false);
    setVendorAssignment({});
    setAssigningSection(null);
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
              {(quote.sections || []).map((section, idx) => (
                <div key={section.id || idx} className="border-t border-blue-200 dark:border-blue-700/30 pt-2 mt-2">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <p className="text-xs font-medium text-blue-700 dark:text-blue-300">{section.title}</p>
                      <p className="text-xs text-blue-600 dark:text-blue-400">{(section.items || []).length} items · £{(section.section_total || 0).toFixed(2)}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs bg-white border-blue-300 text-blue-700 hover:bg-blue-50"
                      onClick={() => { setAssigningSection({ quote, section }); setVendorAssignment({}); }}
                      disabled={creating}
                    >
                      <Package className="h-3.5 w-3.5 mr-1" /> Assign Vendors & Create Orders
                    </Button>
                  </div>
                </div>
              ))}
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

      {/* Vendor Assignment Modal */}
      {assigningSection && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-2xl shadow-xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div>
                <h3 className="text-base font-semibold text-foreground">Assign Vendors to Items</h3>
                <p className="text-xs text-muted-foreground mt-0.5">One Parts Order will be created per unique vendor.</p>
              </div>
              <button onClick={() => setAssigningSection(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {(assigningSection.section.items || []).map((item) => {
                const autoVendor = item.vendor || extractDomain(item.supplier_url);
                const assigned = vendorAssignment[item.id] ?? autoVendor ?? "";
                return (
                  <div key={item.id} className="flex items-center gap-3 p-2.5 rounded-lg border border-border bg-muted/30">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{item.name}</p>
                      <p className="text-xs text-muted-foreground">Qty: {item.quantity || 1} · £{(item.unit_price || 0).toFixed(2)}</p>
                    </div>
                    <input
                      value={assigned}
                      onChange={e => setVendorAssignment(prev => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder="Vendor name..."
                      className="w-40 text-xs border border-input rounded px-2 py-1.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      list="vendor-suggestions"
                    />
                  </div>
                );
              })}
              <datalist id="vendor-suggestions">
                {["Amazon UK", "eBay UK", "Scan", "Ebuyer", "Overclockers", "CCL Online", "Box.co.uk", "Ingram Micro", "Tech Data"].map(v => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>
            {/* Preview grouping */}
            {(() => {
              const groups = {};
              for (const item of (assigningSection.section.items || [])) {
                const v = vendorAssignment[item.id] ?? item.vendor ?? extractDomain(item.supplier_url) ?? "Unspecified";
                if (!groups[v]) groups[v] = [];
                groups[v].push(item);
              }
              const vendors = Object.keys(groups);
              return (
                <div className="px-4 pb-3 space-y-1.5">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Will create {vendors.length} Order{vendors.length !== 1 ? "s" : ""}:</p>
                  {vendors.map(v => (
                    <div key={v} className="flex items-center gap-2 text-xs text-foreground">
                      <Truck className="h-3 w-3 text-orange-500 flex-shrink-0" />
                      <span className="font-medium">{v}</span>
                      <span className="text-muted-foreground">— {groups[v].length} item{groups[v].length !== 1 ? "s" : ""}</span>
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="p-4 border-t border-border flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setAssigningSection(null)}>Cancel</Button>
              <Button
                size="sm"
                disabled={creating}
                className="bg-orange-600 hover:bg-orange-700 gap-1.5"
                onClick={() => createOrderFromQuote(assigningSection.quote, assigningSection.section, vendorAssignment)}
              >
                <Package className="h-3.5 w-3.5" />
                {creating ? "Creating..." : "Create Orders"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}