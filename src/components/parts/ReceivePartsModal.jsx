import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { X, Package, CheckCircle2, Loader2 } from 'lucide-react';

export default function ReceivePartsModal({ order, lines, onClose, onSaved }) {
  // Track which lines are received (pre-fill already-received ones)
  const [received, setReceived] = useState(() => {
    const init = {};
    lines.forEach(l => { init[l.id] = !!l.received; });
    return init;
  });
  const [saving, setSaving] = useState(false);

  const toggle = (id) => setReceived(prev => ({ ...prev, [id]: !prev[id] }));

  const receivedCount = Object.values(received).filter(Boolean).length;
  const allReceived = receivedCount === lines.length;
  const noneReceived = receivedCount === 0;

  const handleSave = async () => {
    setSaving(true);

    // Update only lines whose received state changed
    await Promise.all(
      lines
        .filter(l => !!l.received !== received[l.id])
        .map(l => base44.entities.PartsOrderLine.update(l.id, { received: received[l.id] }))
    );

    // Determine new order status
    let newStatus = order.status;
    if (allReceived) {
      newStatus = 'received';
    } else if (!noneReceived) {
      newStatus = 'partially_received';
    } else if (order.status === 'received' || order.status === 'partially_received') {
      newStatus = 'ordered';
    }

    if (newStatus !== order.status) {
      await base44.entities.PartsOrder.update(order.id, { status: newStatus });
    }

    setSaving(false);
    onSaved();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div>
            <h2 className="text-lg font-semibold">Receive Parts</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Order {order.order_number} · Tick items as they arrive</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {lines.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">No line items on this order.</p>
          )}
          {lines.map(line => {
            const isReceived = received[line.id];
            return (
              <button
                key={line.id}
                onClick={() => toggle(line.id)}
                className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors ${
                  isReceived
                    ? 'border-green-400 bg-green-50 dark:bg-green-900/20 dark:border-green-700/50'
                    : 'border-border hover:bg-muted/40'
                }`}
              >
                <div className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 border-2 transition-colors ${
                  isReceived ? 'bg-green-500 border-green-500' : 'border-muted-foreground'
                }`}>
                  {isReceived && <CheckCircle2 className="w-3.5 h-3.5 text-white" />}
                </div>
                {line.photo_url ? (
                  <img src={line.photo_url} alt="" className="h-10 w-10 object-cover rounded border border-border flex-shrink-0 bg-white"
                    onError={e => e.target.style.display = 'none'} />
                ) : (
                  <div className="h-10 w-10 bg-muted rounded border border-border flex items-center justify-center flex-shrink-0">
                    <Package className="h-5 w-5 text-muted-foreground/40" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium truncate ${isReceived ? 'line-through text-muted-foreground' : ''}`}>
                    {line.product_name}
                  </p>
                  {line.description && (
                    <p className="text-xs text-muted-foreground truncate">{line.description.split('\n')[0]}</p>
                  )}
                </div>
                <div className="text-right flex-shrink-0 text-xs text-muted-foreground">
                  <p>Qty: {line.quantity || 1}</p>
                  <p>£{((line.sell_price || 0) * (line.quantity || 1)).toFixed(2)}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-border space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              {receivedCount} of {lines.length} item{lines.length !== 1 ? 's' : ''} received
            </span>
            <div className="flex gap-2">
              <button onClick={() => setReceived(Object.fromEntries(lines.map(l => [l.id, true])))}
                className="text-xs text-primary hover:underline">Mark all</button>
              <span className="text-muted-foreground">·</span>
              <button onClick={() => setReceived(Object.fromEntries(lines.map(l => [l.id, false])))}
                className="text-xs text-muted-foreground hover:underline">Clear all</button>
            </div>
          </div>
          {receivedCount > 0 && (
            <div className={`text-xs px-3 py-1.5 rounded-lg font-medium ${
              allReceived ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
            }`}>
              Order will be marked as: {allReceived ? 'Received ✓' : 'Partially Received'}
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving} className="bg-green-600 hover:bg-green-700 gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {saving ? 'Saving...' : 'Save Received Status'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}