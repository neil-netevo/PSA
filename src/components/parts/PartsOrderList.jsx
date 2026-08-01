import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Plus, Edit2, CheckCircle2, Trash2, ChevronDown, ChevronUp, ExternalLink, Loader2, Package, TicketIcon, PackageCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import PartsOrderForm from './PartsOrderForm';
import ReceivePartsModal from './ReceivePartsModal';

const STATUS_COLORS = {
  draft: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  approved: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  ordered: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  partially_received: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  received: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
};
const STATUS_STEPS = ['draft', 'approved', 'ordered', 'received'];

function OrderMetaEditor({ order, onSaved, onCancel }) {
  const [form, setForm] = useState({
    supplier_url: order.supplier_url || '',
    ordered_date: order.ordered_date || '',
    received_date: order.received_date || '',
    notes: order.notes || '',
  });
  const [saving, setSaving] = useState(false);

  // Re-sync form if parent order changes (e.g. after reload)
  useEffect(() => {
    setForm({
      supplier_url: order.supplier_url || '',
      ordered_date: order.ordered_date || '',
      received_date: order.received_date || '',
      notes: order.notes || '',
    });
  }, [order.id, order.supplier_url, order.ordered_date, order.received_date, order.notes]);

  const save = async () => {
    setSaving(true);
    await base44.entities.PartsOrder.update(order.id, form);
    setSaving(false);
    onSaved(form);
  };

  return (
    <div className="border-t border-border pt-3 mt-3 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1">
          <label className="text-xs text-muted-foreground">Supplier Order URL</label>
          <Input value={form.supplier_url} onChange={e => setForm(f => ({ ...f, supplier_url: e.target.value }))} placeholder="https://..." />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Order Date</label>
          <Input type="date" value={form.ordered_date} onChange={e => setForm(f => ({ ...f, ordered_date: e.target.value }))} />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Received Date</label>
          <Input type="date" value={form.received_date} onChange={e => setForm(f => ({ ...f, received_date: e.target.value }))} />
        </div>
        <div className="col-span-2 space-y-1">
          <label className="text-xs text-muted-foreground">Notes</label>
          <textarea
            value={form.notes}
            onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
            rows={2}
            className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
            placeholder="Optional notes..."
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button size="sm" onClick={save} disabled={saving} className="bg-primary hover:bg-primary/90 gap-1.5">
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {saving ? 'Saving...' : 'Save Details'}
        </Button>
      </div>
    </div>
  );
}

export default function PartsOrderList() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const ticketIdFromUrl = searchParams.get('ticket_id');
  
  const [orders, setOrders] = useState([]);
  const [orderLines, setOrderLines] = useState({}); // { orderId: [lines] }
  const [tickets, setTickets] = useState({}); // { ticketId: ticket }
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [expandedMeta, setExpandedMeta] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [autoCreated, setAutoCreated] = useState(false);
  const [receivingOrderId, setReceivingOrderId] = useState(null);

  const loadOrders = useCallback(async () => {
    const data = await base44.entities.PartsOrder.list('-created_date', 200);
    setOrders(data);
    setLoading(false);
    // Load lines for all orders to show product names
    const allLines = await base44.entities.PartsOrderLine.list('-created_date', 500);
    const grouped = {};
    allLines.forEach(l => {
      if (!grouped[l.order_id]) grouped[l.order_id] = [];
      grouped[l.order_id].push(l);
    });
    setOrderLines(grouped);
    // Collect all unique linked ticket IDs and fetch them
    const ticketIds = [...new Set(allLines.flatMap(l => l.linked_tickets || []))];
    if (ticketIds.length > 0) {
      const ticketList = await base44.entities.Ticket.list('-created_date', 1000);
      const ticketMap = {};
      ticketList.forEach(t => { ticketMap[t.id] = t; });
      setTickets(ticketMap);
    }
  }, []);

  useEffect(() => {
    loadOrders();
    const unsub1 = base44.entities.PartsOrder.subscribe(() => loadOrders());
    const unsub2 = base44.entities.PartsOrderLine.subscribe(() => loadOrders());
    return () => { unsub1(); unsub2(); };
  }, [loadOrders]);

  // Auto-create order if ticket_id in URL (only once)
  useEffect(() => {
    if (ticketIdFromUrl && !autoCreated && !loading) {
      setAutoCreated(true);
      createNewOrder(ticketIdFromUrl);
    }
  }, [ticketIdFromUrl, autoCreated, loading]);

  const createNewOrder = async (linkedTicketId = null) => {
    setCreating(true);
    try {
      const res = await base44.functions.invoke('getNextPartsOrderNumber', {});
      const orderNum = res.data.order_number;
      const orderData = { order_number: orderNum, status: 'draft' };
      
      if (linkedTicketId) {
        orderData.linked_tickets = [linkedTicketId];
        // Fetch ticket to populate notes from ticket description
        const ticket = await base44.entities.Ticket.get(linkedTicketId);
        if (ticket) {
          const noteContent = [
            ticket.title,
            ticket.description,
            ticket.ticket_number ? `Ticket: ${ticket.ticket_number}` : null,
            ticket.client_id ? `Client: ${ticket.client_id}` : null
          ].filter(Boolean).join('\n\n');
          
          // Check ticket parts and add unknown ones
          if (ticket.parts && ticket.parts.length > 0) {
            const products = await base44.entities.Product.list('-created_date', 5000);
            const unknownParts = [];
            
            for (const part of ticket.parts) {
              const partName = typeof part === 'string' ? part : part.name || '';
              if (partName && !products.some(p => p.name === partName)) {
                unknownParts.push(partName);
              }
            }
            
            if (unknownParts.length > 0) {
              noteContent += '\n\nParts needed (not in system):\n' + unknownParts.map(p => `• ${p}`).join('\n');
            }
          }
          
          orderData.notes = noteContent;
        }
      }
      
      const newOrder = await base44.entities.PartsOrder.create(orderData);
      setSelectedOrderId(newOrder.id);
      setShowForm(true);
    } finally {
      setCreating(false);
    }
  };

  const updateOrderStatus = async (orderId, newStatus) => {
    await base44.entities.PartsOrder.update(orderId, { status: newStatus });
  };

  const deleteOrder = async (orderId) => {
    setDeleting(orderId);
    try {
      const lines = await base44.entities.PartsOrderLine.filter({ order_id: orderId });
      await Promise.all(lines.map(l => base44.entities.PartsOrderLine.delete(l.id)));
      await base44.entities.PartsOrder.delete(orderId);
    } catch (error) {
      console.error('Error deleting order:', error);
    }
    setConfirmDelete(null);
    setDeleting(null);
  };

  // Update a single order in state without full reload (for meta edits)
  const patchOrder = (orderId, patch) => {
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...patch } : o));
  };

  if (loading) return (
    <div className="flex items-center gap-2 p-8 text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading orders...
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">Parts Orders</h2>
          <p className="text-sm text-muted-foreground">{orders.length} order{orders.length !== 1 ? 's' : ''}</p>
        </div>
        <Button onClick={createNewOrder} disabled={creating} className="gap-2">
          {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {creating ? 'Creating...' : 'New Order'}
        </Button>
      </div>

      {orders.length === 0 && (
        <Card className="p-8 text-center text-muted-foreground">
          No parts orders yet. Click "New Order" to create one.
        </Card>
      )}

      <div className="grid gap-3">
        {orders.map(order => {
          const currentStatusIdx = STATUS_STEPS.indexOf(order.status);
          const isMetaExpanded = expandedMeta[order.id];
          const margin = (order.total_sell_price || 0) - (order.total_cost || 0);
          const lines = orderLines[order.id] || [];

          return (
            <Card key={order.id} className="p-4 min-w-0 overflow-hidden">
              {/* Header */}
              <div className="flex justify-between items-start mb-3 gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-lg">{order.order_number}</h3>
                  <p className="text-xs text-muted-foreground">
                    Created {new Date(order.created_date).toLocaleDateString('en-GB')}
                    {order.ordered_date && ` · Ordered ${new Date(order.ordered_date + 'T00:00:00').toLocaleDateString('en-GB')}`}
                    {order.received_date && ` · Received ${new Date(order.received_date + 'T00:00:00').toLocaleDateString('en-GB')}`}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className={`px-2 py-1 rounded text-xs font-medium ${STATUS_COLORS[order.status] || STATUS_COLORS.draft}`}>
                    {(order.status || 'draft').charAt(0).toUpperCase() + (order.status || 'draft').slice(1)}
                  </span>
                  {confirmDelete === order.id ? (
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-red-600">Delete?</span>
                      <Button size="sm" variant="destructive" className="h-7 text-xs px-2"
                        onClick={() => deleteOrder(order.id)} disabled={deleting === order.id}>
                        {deleting === order.id ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Yes'}
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs px-2"
                        onClick={() => setConfirmDelete(null)}>No</Button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmDelete(order.id)}
                      className="text-muted-foreground hover:text-red-500 transition-colors p-1">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Status stepper */}
              <div className="flex items-start mb-3 overflow-x-auto min-w-0">
                {STATUS_STEPS.map((step, idx) => (
                  <div key={step} className="flex items-start flex-1 min-w-0">
                    <div className="flex flex-col items-center gap-1">
                      <button
                        onClick={() => updateOrderStatus(order.id, step)}
                        title={step.charAt(0).toUpperCase() + step.slice(1)}
                        className={`h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${
                          idx <= currentStatusIdx
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-300'
                        }`}
                      >
                        {idx < currentStatusIdx ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                      </button>
                      <span className="text-[10px] text-muted-foreground capitalize">{step}</span>
                    </div>
                    {idx < STATUS_STEPS.length - 1 && (
                      <div className={`flex-1 h-1 mx-1 mt-4 rounded min-w-0 ${idx < currentStatusIdx ? 'bg-primary' : 'bg-slate-200 dark:bg-slate-700'}`} />
                    )}
                  </div>
                ))}
              </div>

              {/* Product lines summary */}
              {lines.length > 0 && (
                <div className="mb-3 border border-border rounded-lg divide-y divide-border overflow-hidden">
                  {lines.map(line => (
                    <div key={line.id} className="flex items-center gap-3 px-3 py-2 bg-muted/20">
                      {line.photo_url
                        ? <img src={line.photo_url} alt="" className="h-8 w-8 object-cover rounded flex-shrink-0" onError={e => e.target.style.display='none'} />
                        : <Package className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                      }
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate"
                          onDoubleClick={() => line.product_id && navigate(`/products/${line.product_id}`)}
                          title={line.product_id ? "Double-click to open product" : ""}
                          style={line.product_id ? { cursor: "pointer" } : undefined}>{line.product_name}</p>
                        {line.description && <p className="text-xs text-muted-foreground truncate">{line.description.split('\n')[0]}</p>}
                      </div>
                      <div className="text-right flex-shrink-0 text-xs text-muted-foreground space-y-0.5">
                        <p>Qty: {line.quantity || 1}</p>
                        <p>£{((line.sell_price || 0) * (line.quantity || 1)).toFixed(2)}</p>
                      </div>
                      {line.product_url && (
                        <a href={line.product_url} target="_blank" rel="noopener noreferrer"
                          className="text-blue-500 hover:text-blue-700 flex-shrink-0 ml-1">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {line.received && <span className="text-[10px] text-green-600 font-medium flex-shrink-0">✓ Rcvd</span>}
                    </div>
                  ))}
                  {/* Linked tickets summary row */}
                  {(() => {
                    const allTicketIds = [...new Set((orderLines[order.id] || []).flatMap(l => l.linked_tickets || []))];
                    if (allTicketIds.length === 0) return null;
                    return (
                      <div className="flex items-center gap-2 px-3 py-2 bg-primary/10 dark:bg-primary/10 flex-wrap">
                        <TicketIcon className="h-3.5 w-3.5 text-primary flex-shrink-0" />
                        <span className="text-xs text-muted-foreground">Linked tickets:</span>
                        {allTicketIds.map(tid => {
                          const t = tickets[tid];
                          return t ? (
                            <Link key={tid} to={`/tickets/${tid}`}
                              className="text-xs font-medium text-primary hover:underline bg-primary/10 dark:bg-primary/10 px-2 py-0.5 rounded">
                              #{t.ticket_number || tid.slice(-6)}
                              {t.title && <span className="text-primary font-normal"> – {t.title.slice(0, 30)}{t.title.length > 30 ? '…' : ''}</span>}
                            </Link>
                          ) : (
                            <Link key={tid} to={`/tickets/${tid}`}
                              className="text-xs font-medium text-primary hover:underline bg-primary/10 dark:bg-primary/10 px-2 py-0.5 rounded">
                              #{tid.slice(-6)}
                            </Link>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Financials */}
              <div className="grid grid-cols-3 gap-3 text-sm mb-3 p-3 bg-muted/40 rounded-lg">
                <div>
                  <p className="text-xs text-muted-foreground">Total Cost</p>
                  <p className="font-semibold">£{(order.total_cost || 0).toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total Sell</p>
                  <p className="font-semibold">£{(order.total_sell_price || 0).toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Margin</p>
                  <p className={`font-semibold ${margin >= 0 ? 'text-green-600' : 'text-red-500'}`}>£{margin.toFixed(2)}</p>
                </div>
              </div>

              {order.supplier_url && (
                <div className="mb-3">
                  <a href={order.supplier_url} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" /> View Supplier Order
                  </a>
                </div>
              )}

              {order.notes && (
                <p className="text-sm text-muted-foreground bg-muted rounded px-3 py-2 mb-3 whitespace-pre-line">{order.notes}</p>
              )}

              {/* Actions */}
              <div className="flex gap-2 flex-wrap">
                <Button variant="outline" size="sm" className="gap-1.5"
                  onClick={() => { setSelectedOrderId(order.id); setShowForm(true); }}>
                  <Edit2 className="h-3.5 w-3.5" /> Edit Lines
                </Button>
                {['ordered', 'partially_received', 'received'].includes(order.status) && lines.length > 0 && (
                  <Button variant="outline" size="sm" className="gap-1.5 text-green-700 border-green-300 hover:bg-green-50 dark:hover:bg-green-900/20"
                    onClick={() => setReceivingOrderId(order.id)}>
                    <PackageCheck className="h-3.5 w-3.5" /> Receive Parts
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground"
                  onClick={() => setExpandedMeta(m => ({ ...m, [order.id]: !m[order.id] }))}>
                  {isMetaExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {isMetaExpanded ? 'Hide Details' : 'Edit Details'}
                </Button>
              </div>

              {isMetaExpanded && (
                <OrderMetaEditor
                  order={order}
                  onSaved={(patch) => {
                    patchOrder(order.id, patch);
                    setExpandedMeta(m => ({ ...m, [order.id]: false }));
                  }}
                  onCancel={() => setExpandedMeta(m => ({ ...m, [order.id]: false }))}
                />
              )}
            </Card>
          );
        })}
      </div>

      {showForm && selectedOrderId && (
        <PartsOrderForm
          orderId={selectedOrderId}
          onClose={() => { setShowForm(false); setSelectedOrderId(null); }}
          onSave={async () => { await loadOrders(); setShowForm(false); setSelectedOrderId(null); }}
        />
      )}

      {receivingOrderId && (() => {
        const order = orders.find(o => o.id === receivingOrderId);
        const lines = orderLines[receivingOrderId] || [];
        if (!order) return null;
        return (
          <ReceivePartsModal
            order={order}
            lines={lines}
            onClose={() => setReceivingOrderId(null)}
            onSaved={async () => { await loadOrders(); setReceivingOrderId(null); }}
          />
        );
      })()}
    </div>
  );
}