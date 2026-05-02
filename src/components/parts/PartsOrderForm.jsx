import { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Plus, Trash2, X } from 'lucide-react';

export default function PartsOrderForm({ orderId, onClose, onSave }) {
  const [order, setOrder] = useState(null);
  const [lines, setLines] = useState([]);
  const [newLine, setNewLine] = useState({
    product_name: '',
    description: '',
    cost_price: 0,
    sell_price: 0,
    quantity: 1,
    photo_url: ''
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadOrder = async () => {
      try {
        if (orderId) {
          const o = await base44.asServiceRole.entities.PartsOrder.list('-created_date', 1);
          const order = o.find(x => x.id === orderId);
          setOrder(order);

          const l = await base44.asServiceRole.entities.PartsOrderLine.filter({ order_id: orderId });
          setLines(l);
        }
        setLoading(false);
      } catch (error) {
        console.error('Load order error:', error);
        setLoading(false);
      }
    };

    loadOrder();
  }, [orderId]);

  const handleCalculateMargin = (cost, sell) => {
    if (cost > 0) {
      return ((sell - cost) / cost * 100).toFixed(2);
    }
    return 0;
  };

  const handleCalculateSellPrice = (cost, margin) => {
    if (margin !== null && margin !== '') {
      return (cost * (1 + margin / 100)).toFixed(2);
    }
    return 0;
  };

  const handleCalculateCost = (sell, margin) => {
    if (margin !== null && margin !== '') {
      return (sell / (1 + margin / 100)).toFixed(2);
    }
    return 0;
  };

  const handleNewLineChange = (field, value) => {
    const updated = { ...newLine, [field]: value };

    // Auto-calculate third value
    if (field === 'cost_price' || field === 'sell_price') {
      if (newLine.margin_percent !== null && newLine.margin_percent !== '') {
        if (field === 'cost_price') {
          updated.sell_price = handleCalculateSellPrice(parseFloat(value), newLine.margin_percent);
        } else if (field === 'sell_price') {
          updated.margin_percent = handleCalculateMargin(newLine.cost_price, parseFloat(value));
        }
      }
    } else if (field === 'margin_percent') {
      updated.sell_price = handleCalculateSellPrice(newLine.cost_price, parseFloat(value));
    }

    setNewLine(updated);
  };

  const addLine = async () => {
    if (!newLine.product_name) return;

    try {
      const lineData = {
        order_id: orderId,
        product_name: newLine.product_name,
        description: newLine.description,
        cost_price: parseFloat(newLine.cost_price) || 0,
        sell_price: parseFloat(newLine.sell_price) || 0,
        margin_percent: parseFloat(newLine.margin_percent) || 0,
        quantity: parseInt(newLine.quantity) || 1,
        photo_url: newLine.photo_url,
        linked_tickets: [],
        received: false,
        invoiced: false
      };

      const created = await base44.asServiceRole.entities.PartsOrderLine.create(lineData);
      setLines([...lines, created]);
      setNewLine({ product_name: '', description: '', cost_price: 0, sell_price: 0, quantity: 1, photo_url: '', margin_percent: 0 });
    } catch (error) {
      console.error('Add line error:', error);
    }
  };

  const deleteLine = async (lineId) => {
    try {
      await base44.asServiceRole.entities.PartsOrderLine.delete(lineId);
      setLines(lines.filter(l => l.id !== lineId));
    } catch (error) {
      console.error('Delete line error:', error);
    }
  };

  if (loading) return <div>Loading...</div>;

  const totalCost = lines.reduce((sum, l) => sum + ((l.cost_price || 0) * (l.quantity || 1)), 0);
  const totalSellPrice = lines.reduce((sum, l) => sum + ((l.sell_price || 0) * (l.quantity || 1)), 0);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <Card className="w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-bold">Parts Order {order?.order_number}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Lines List */}
        <div className="space-y-2">
          {lines.map(line => (
            <div key={line.id} className="border border-border rounded-lg p-3 flex gap-3">
              {line.photo_url && (
                <img src={line.photo_url} alt={line.product_name} className="h-16 w-16 object-cover rounded" />
              )}
              <div className="flex-1">
                <p className="font-medium">{line.product_name}</p>
                {line.description && <p className="text-sm text-muted-foreground">{line.description}</p>}
                <div className="grid grid-cols-4 gap-2 mt-2 text-sm">
                  <div><span className="text-muted-foreground">Cost: </span>£{line.cost_price?.toFixed(2)}</div>
                  <div><span className="text-muted-foreground">Sell: </span>£{line.sell_price?.toFixed(2)}</div>
                  <div><span className="text-muted-foreground">Margin: </span>{line.margin_percent?.toFixed(2)}%</div>
                  <div><span className="text-muted-foreground">Qty: </span>{line.quantity}</div>
                </div>
                {line.received && <p className="text-xs text-green-600 mt-2">✓ Received</p>}
              </div>
              <button onClick={() => deleteLine(line.id)} className="text-red-500 hover:text-red-700">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Add Line */}
        <div className="border border-border rounded-lg p-4 space-y-3">
          <h3 className="font-medium">Add Part</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Product Name</label>
              <Input
                placeholder="e.g. SSD 500GB"
                value={newLine.product_name}
                onChange={(e) => handleNewLineChange('product_name', e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Description</label>
              <Input
                placeholder="Optional details"
                value={newLine.description}
                onChange={(e) => handleNewLineChange('description', e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Cost Price (£)</label>
              <Input
                type="number"
                placeholder="0.00"
                value={newLine.cost_price}
                onChange={(e) => handleNewLineChange('cost_price', e.target.value)}
                step="0.01"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Sell Price (£)</label>
              <Input
                type="number"
                placeholder="0.00"
                value={newLine.sell_price}
                onChange={(e) => handleNewLineChange('sell_price', e.target.value)}
                step="0.01"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Margin %</label>
              <Input
                type="number"
                placeholder="0.00"
                value={newLine.margin_percent}
                onChange={(e) => handleNewLineChange('margin_percent', e.target.value)}
                step="0.01"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Quantity</label>
              <Input
                type="number"
                placeholder="1"
                value={newLine.quantity}
                onChange={(e) => handleNewLineChange('quantity', e.target.value)}
                min="1"
              />
            </div>
            <div className="space-y-1 col-span-2">
              <label className="text-xs font-medium text-muted-foreground">Photo URL</label>
              <Input
                placeholder="https://..."
                value={newLine.photo_url}
                onChange={(e) => handleNewLineChange('photo_url', e.target.value)}
              />
            </div>
          </div>
          <Button onClick={addLine} className="w-full gap-2">
            <Plus className="h-4 w-4" /> Add Line Item
          </Button>
        </div>

        {/* Totals */}
        <div className="border border-border rounded-lg p-3 bg-slate-50">
          <div className="grid grid-cols-3 gap-4 text-sm font-medium">
            <div>Total Cost: <span className="text-lg">£{totalCost.toFixed(2)}</span></div>
            <div>Total Sell: <span className="text-lg">£{totalSellPrice.toFixed(2)}</span></div>
            <div>Total Margin: <span className="text-lg">£{(totalSellPrice - totalCost).toFixed(2)}</span></div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={async () => {
            // Persist totals to the order before calling onSave
            await base44.entities.PartsOrder.update(orderId, {
              total_cost: totalCost,
              total_sell_price: totalSellPrice,
            });
            onSave();
          }} className="bg-blue-600 hover:bg-blue-700">Save Order</Button>
        </div>
      </Card>
    </div>
  );
}