import { useState, useEffect } from 'react';
import { useVat } from "@/lib/vat";
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Plus, Trash2, X, Link, Loader2, ExternalLink } from 'lucide-react';
import { VatToggle, toDisplayValue, fromDisplayValue } from '@/components/shared/VatToggle';

export default function PartsOrderForm({ orderId, ticketId, onClose, onSave }) {
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [lines, setLines] = useState([]);
  const [newLine, setNewLine] = useState({
    product_name: '',
    description: '',
    cost_price: 0,
    sell_price: 0,
    quantity: 1,
    photo_url: '',
    product_url: '',
    margin_percent: 0,
  });
  const [loading, setLoading] = useState(true);
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const vat = useVat();
  const [priceIncVatRaw, setPriceIncVat] = useState(false);
  const priceIncVat = priceIncVatRaw && vat.on;
  const DEFAULT_VAT = 20;

  useEffect(() => {
    const loadOrder = async () => {
      try {
        if (orderId) {
          const found = await base44.entities.PartsOrder.get(orderId);
          setOrder(found);
          const l = await base44.entities.PartsOrderLine.filter({ order_id: orderId });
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
    if (cost > 0) return ((sell - cost) / cost * 100).toFixed(2);
    return 0;
  };

  const handleCalculateSellPrice = (cost, margin) => {
    if (margin !== null && margin !== '') return (cost * (1 + margin / 100)).toFixed(2);
    return 0;
  };

  const handleNewLineChange = (field, value) => {
    const updated = { ...newLine, [field]: value };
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

  const handleImportFromUrl = async () => {
    if (!importUrl.trim()) return;
    setImporting(true);
    setImportError('');
    try {
      const res = await base44.functions.invoke('scrapeProductUrl', { url: importUrl.trim() });
      const data = res.data?.data;
      if (!data) { setImportError('Could not extract details from that URL.'); setImporting(false); return; }
      setNewLine(prev => ({
        ...prev,
        product_name: data.product_name || prev.product_name,
        description: [data.description, data.condition, data.seller ? `Seller: ${data.seller}` : '', data.delivery_date ? `Est. delivery: ${data.delivery_date}` : '', data.notes].filter(Boolean).join('\n') || prev.description,
        cost_price: data.cost_price || prev.cost_price,
        sell_price: data.cost_price ? parseFloat((data.cost_price * 1.3).toFixed(2)) : prev.sell_price,
        margin_percent: data.cost_price ? 30 : prev.margin_percent,
        photo_url: data.photo_url || prev.photo_url,
        product_url: importUrl.trim(),
        quantity: data.quantity || prev.quantity,
      }));
      setImportUrl('');
    } catch (e) {
      setImportError('Failed to fetch URL. Please fill in details manually.');
    }
    setImporting(false);
  };

  const saveTotals = async (updatedLines) => {
    const cost = updatedLines.reduce((sum, l) => sum + ((l.cost_price || 0) * (l.quantity || 1)), 0);
    const sell = updatedLines.reduce((sum, l) => sum + ((l.sell_price || 0) * (l.quantity || 1)), 0);
    await base44.entities.PartsOrder.update(orderId, { total_cost: cost, total_sell_price: sell });
  };

  const addLine = async () => {
    if (!newLine.product_name) return;
    const lineData = {
      order_id: orderId,
      product_name: newLine.product_name,
      description: newLine.description,
      cost_price: parseFloat(newLine.cost_price) || 0,
      sell_price: parseFloat(newLine.sell_price) || 0,
      margin_percent: parseFloat(newLine.margin_percent) || 0,
      quantity: parseInt(newLine.quantity) || 1,
      photo_url: newLine.photo_url,
      product_url: newLine.product_url,
      linked_tickets: ticketId ? [ticketId] : [],
      received: false,
      invoiced: false,
    };
    const created = await base44.entities.PartsOrderLine.create(lineData);
    const updatedLines = [...lines, created];
    setLines(updatedLines);
    setNewLine({ product_name: '', description: '', cost_price: 0, sell_price: 0, quantity: 1, photo_url: '', product_url: '', margin_percent: 0 });
    await saveTotals(updatedLines);
  };

  const updateLine = async (lineId, field, value) => {
    const updatedLines = lines.map(l => l.id === lineId ? { ...l, [field]: value } : l);
    setLines(updatedLines);
    await base44.entities.PartsOrderLine.update(lineId, { [field]: parseFloat(value) || 0 });
    await saveTotals(updatedLines);
  };

  const deleteLine = async (lineId) => {
    await base44.entities.PartsOrderLine.delete(lineId);
    const updatedLines = lines.filter(l => l.id !== lineId);
    setLines(updatedLines);
    await saveTotals(updatedLines);
  };

  if (loading) return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <Card className="p-8 flex items-center gap-3"><Loader2 className="h-5 w-5 animate-spin" /> Loading order...</Card>
    </div>
  );

  const totalCost = lines.reduce((sum, l) => sum + ((l.cost_price || 0) * (l.quantity || 1)), 0);
  const totalSellPrice = lines.reduce((sum, l) => sum + ((l.sell_price || 0) * (l.quantity || 1)), 0);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <Card className="w-full max-w-4xl mx-4 max-h-[90vh] overflow-y-auto p-6 space-y-4">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h2 className="text-xl font-bold">Parts Order {order?.order_number}</h2>
            <div className="flex items-center gap-2 mt-1">
              <label className="text-xs text-muted-foreground whitespace-nowrap">Supplier:</label>
              <input
                value={order?.supplier || ""}
                onChange={e => setOrder(o => ({ ...o, supplier: e.target.value }))}
                placeholder="e.g. Amazon, eBay, Ingram..."
                className="text-sm border border-input rounded px-2 py-1 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring w-48"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={async () => {
              await base44.entities.PartsOrder.update(orderId, {
                supplier: order?.supplier || undefined,
                total_cost: totalCost,
                total_sell_price: totalSellPrice,
              });
              onSave();
            }} className="bg-blue-600 hover:bg-blue-700">Save Order</Button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Lines List */}
        <div className="space-y-2">
          {lines.map(line => (
            <div key={line.id} className="border border-border rounded-lg p-3 flex gap-3">
              {line.photo_url && (
                <img src={line.photo_url} alt={line.product_name} className="h-16 w-16 object-cover rounded flex-shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-start gap-2">
                  <p className="font-medium flex-1"
                    onDoubleClick={() => line.product_id && navigate(`/products/${line.product_id}`)}
                    title={line.product_id ? "Double-click to open product" : ""}
                    style={line.product_id ? { cursor: "pointer" } : undefined}>{line.product_name}</p>
                  {line.product_url && (
                    <a href={line.product_url} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:text-blue-700 flex-shrink-0" title="View product page">
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
                {line.description && <p className="text-sm text-muted-foreground mt-0.5 whitespace-pre-line">{line.description}</p>}
                <div className="grid grid-cols-4 gap-2 mt-2 text-sm">
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground whitespace-nowrap">Cost:</span>
                    <input type="number" step="0.01" min="0"
                      value={toDisplayValue(line.cost_price, DEFAULT_VAT, priceIncVat)}
                      onChange={e => updateLine(line.id, 'cost_price', fromDisplayValue(e.target.value, DEFAULT_VAT, priceIncVat))}
                      className="w-20 border border-input rounded px-1.5 py-0.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground whitespace-nowrap">Sell:</span>
                    <input type="number" step="0.01" min="0"
                      value={toDisplayValue(line.sell_price, DEFAULT_VAT, priceIncVat)}
                      onChange={e => updateLine(line.id, 'sell_price', fromDisplayValue(e.target.value, DEFAULT_VAT, priceIncVat))}
                      className="w-20 border border-input rounded px-1.5 py-0.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground whitespace-nowrap">Margin:</span>
                    <input type="number" step="0.01" value={line.margin_percent ?? 0}
                      onChange={e => updateLine(line.id, 'margin_percent', e.target.value)}
                      className="w-16 border border-input rounded px-1.5 py-0.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />%
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground whitespace-nowrap">Qty:</span>
                    <input type="number" min="1" value={line.quantity ?? 1}
                      onChange={e => updateLine(line.id, 'quantity', e.target.value)}
                      className="w-16 border border-input rounded px-1.5 py-0.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                  </div>
                </div>
                {line.received && <p className="text-xs text-green-600 mt-1">✓ Received</p>}
              </div>
              <button onClick={() => deleteLine(line.id)} className="text-red-500 hover:text-red-700 flex-shrink-0">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Add Part */}
        <div className="border border-border rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">Add Part</h3>
            {vat.on && <VatToggle incVat={priceIncVat} setIncVat={setPriceIncVat} size="sm" />}
          </div>

          {/* URL Import */}
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 space-y-2">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
              <Link className="h-3.5 w-3.5" /> Import from eBay / Product URL
            </p>
            <div className="flex gap-2">
              <Input
                placeholder="Paste eBay order page URL or any product URL..."
                value={importUrl}
                onChange={e => setImportUrl(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleImportFromUrl()}
                className="flex-1 text-sm bg-white dark:bg-slate-900"
              />
              <Button onClick={handleImportFromUrl} disabled={importing || !importUrl.trim()} size="sm" className="gap-1.5 bg-blue-600 hover:bg-blue-700 whitespace-nowrap">
                {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link className="h-3.5 w-3.5" />}
                {importing ? 'Importing...' : 'Import'}
              </Button>
            </div>
            {importError && <p className="text-xs text-red-600">{importError}</p>}
            {importing && <p className="text-xs text-blue-600 animate-pulse">Reading page and extracting details with AI...</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Product Name *</label>
              <Input placeholder="e.g. SSD 500GB" value={newLine.product_name} onChange={e => handleNewLineChange('product_name', e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Description</label>
              <Input placeholder="Optional details" value={newLine.description} onChange={e => handleNewLineChange('description', e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Cost Price (£){vat.on ? (priceIncVat ? ' inc VAT' : ' ex VAT') : ''}</label>
              <Input type="number" placeholder="0.00" step="0.01"
                value={toDisplayValue(newLine.cost_price, DEFAULT_VAT, priceIncVat)}
                onChange={e => handleNewLineChange('cost_price', fromDisplayValue(e.target.value, DEFAULT_VAT, priceIncVat))} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Sell Price (£){vat.on ? (priceIncVat ? ' inc VAT' : ' ex VAT') : ''}</label>
              <Input type="number" placeholder="0.00" step="0.01"
                value={toDisplayValue(newLine.sell_price, DEFAULT_VAT, priceIncVat)}
                onChange={e => handleNewLineChange('sell_price', fromDisplayValue(e.target.value, DEFAULT_VAT, priceIncVat))} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Margin %</label>
              <Input type="number" placeholder="0.00" value={newLine.margin_percent} onChange={e => handleNewLineChange('margin_percent', e.target.value)} step="0.01" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Quantity</label>
              <Input type="number" placeholder="1" value={newLine.quantity} onChange={e => handleNewLineChange('quantity', e.target.value)} min="1" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Photo URL</label>
              <Input placeholder="https://..." value={newLine.photo_url} onChange={e => handleNewLineChange('photo_url', e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Product / Order URL</label>
              <Input placeholder="https://..." value={newLine.product_url} onChange={e => handleNewLineChange('product_url', e.target.value)} />
            </div>
          </div>

          {newLine.photo_url && (
            <div className="flex items-center gap-2">
              <img src={newLine.photo_url} alt="Preview" className="h-12 w-12 object-cover rounded border border-border" onError={e => e.target.style.display='none'} />
              <span className="text-xs text-muted-foreground">Photo preview</span>
            </div>
          )}

          <Button onClick={addLine} disabled={!newLine.product_name} className="w-full gap-2">
            <Plus className="h-4 w-4" /> Add Line Item
          </Button>
        </div>

        {/* Totals */}
        <div className="border border-border rounded-lg p-3 bg-slate-50 dark:bg-slate-800/50">
          <div className="grid grid-cols-3 gap-4 text-sm font-medium">
            <div>Total Cost: <span className="text-lg">£{totalCost.toFixed(2)}</span></div>
            <div>Total Sell: <span className="text-lg">£{totalSellPrice.toFixed(2)}</span></div>
            <div>Total Margin: <span className="text-lg">£{(totalSellPrice - totalCost).toFixed(2)}</span></div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
      </Card>
    </div>
  );
}