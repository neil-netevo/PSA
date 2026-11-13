import { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Package, Loader2, X, CheckCircle, ExternalLink, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

export default function CreatePartsOrderFromQuoteModal({ quote, client, onClose }) {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [notes, setNotes] = useState(`Parts for quote ${quote.quote_number}${client ? ` — ${client.company_name}` : ""}`);
  const [selectedItems, setSelectedItems] = useState(() => {
    // Pre-select all items from approved sections (or all if no section approval)
    const approvedSections = quote.approved_sections || [];
    const hasApproval = approvedSections.length > 0;
    const items = [];
    (quote.sections || []).forEach(section => {
      const sectionApproved = !hasApproval || approvedSections.includes(section.id);
      (section.items || []).forEach(item => {
        items.push({
          id: `${section.id}__${item.id}`,
          sectionTitle: section.title,
          name: item.name,
          description: item.description || "",
          quantity: item.quantity || 1,
          cost_price: item.cost_price_ex_vat || 0,
          sell_price: item.unit_price || 0,
          image_url: item.image_url || "",
          supplier_url: item.supplier_url || "",
          selected: sectionApproved,
        });
      });
    });
    return items;
  });

  const toggleItem = (id) => {
    setSelectedItems(prev => prev.map(i => i.id === id ? { ...i, selected: !i.selected } : i));
  };

  const updateQty = (id, qty) => {
    setSelectedItems(prev => prev.map(i => i.id === id ? { ...i, quantity: Math.max(1, parseInt(qty) || 1) } : i));
  };

  const selected = selectedItems.filter(i => i.selected);
  const totalCost = selected.reduce((s, i) => s + (i.cost_price || 0) * (i.quantity || 1), 0);
  const totalSell = selected.reduce((s, i) => s + (i.sell_price || 0) * (i.quantity || 1), 0);

  const handleCreate = async () => {
    if (selected.length === 0) {
      toast.error("Select at least one item");
      return;
    }
    setCreating(true);
    try {
      // Get next order number
      let orderNumber = "PO-001";
      try {
        const res = await base44.functions.invoke("getNextPartsOrderNumber", {});
        orderNumber = res?.data?.number || orderNumber;
      } catch (_) {}

      // Create the PartsOrder
      const order = await base44.entities.PartsOrder.create({
        order_number: orderNumber,
        status: "draft",
        notes: notes,
        total_cost: totalCost,
        total_sell_price: totalSell,
        custom_fields: {
          quote_id: quote.id,
          quote_number: quote.quote_number,
          client_id: quote.client_id,
        },
      });

      // Create PartsOrderLine for each selected item
      await Promise.all(selected.map(item =>
        base44.entities.PartsOrderLine.create({
          order_id: order.id,
          product_name: item.name,
          description: item.description,
          photo_url: item.image_url,
          product_url: item.supplier_url,
          quantity: item.quantity,
          cost_price: item.cost_price,
          sell_price: item.sell_price,
          margin_percent: item.sell_price > 0 && item.cost_price > 0
            ? parseFloat(((item.sell_price - item.cost_price) / item.sell_price * 100).toFixed(2))
            : 0,
        })
      ));

      toast.success(`Parts order ${orderNumber} created with ${selected.length} items`);
      onClose();
      navigate(`/parts-orders?highlight=${order.id}`);
    } catch (err) {
      toast.error("Failed to create parts order: " + (err?.message || "Unknown error"));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="keep-light bg-white rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh]" style={{ colorScheme: 'light' }}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Package className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="text-lg font-bold text-slate-900">Create Parts Order</h3>
              <p className="text-xs text-slate-500">From quote {quote.quote_number}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Notes */}
          <div>
            <label className="text-xs font-medium text-slate-600 block mb-1">Order Notes</label>
            <Input value={notes} onChange={e => setNotes(e.target.value)} className="text-sm text-black bg-white border-slate-300" />
          </div>

          {/* Items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                Items ({selected.length} of {selectedItems.length} selected)
              </p>
              <div className="flex gap-2">
                <button onClick={() => setSelectedItems(p => p.map(i => ({ ...i, selected: true })))} className="text-xs text-blue-600 hover:underline">Select all</button>
                <span className="text-slate-300">|</span>
                <button onClick={() => setSelectedItems(p => p.map(i => ({ ...i, selected: false })))} className="text-xs text-slate-500 hover:underline">Clear</button>
              </div>
            </div>

            {selectedItems.length === 0 && (
              <div className="text-center py-8 text-slate-400 text-sm flex flex-col items-center gap-2">
                <AlertTriangle className="w-6 h-6" />
                No items found in this quote
              </div>
            )}

            <div className="space-y-2">
              {selectedItems.map(item => (
                <label
                  key={item.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                    item.selected ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={item.selected}
                    onChange={() => toggleItem(item.id)}
                    className="mt-1 flex-shrink-0 rounded"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500 truncate">{item.sectionTitle}</p>
                    {item.description && <p className="text-xs text-slate-400 truncate mt-0.5">{item.description}</p>}
                    <div className="flex items-center gap-4 mt-1.5 flex-wrap">
                      {item.cost_price > 0 && (
                        <span className="text-xs text-slate-600">Cost: <span className="font-medium">£{item.cost_price.toFixed(2)}</span></span>
                      )}
                      {item.sell_price > 0 && (
                        <span className="text-xs text-slate-600">Sell: <span className="font-medium">£{item.sell_price.toFixed(2)}</span></span>
                      )}
                      {item.supplier_url && (
                        <a href={item.supplier_url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
                          className="text-xs text-blue-600 hover:underline flex items-center gap-0.5">
                          <ExternalLink className="w-3 h-3" /> Supplier
                        </a>
                      )}
                    </div>
                  </div>
                  {item.selected && (
                    <div className="flex items-center gap-1.5 flex-shrink-0" onClick={e => e.preventDefault()}>
                      <label className="text-xs text-slate-500">Qty:</label>
                      <Input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={e => updateQty(item.id, e.target.value)}
                        className="w-16 h-7 text-xs text-center text-black bg-white border-slate-300"
                      />
                    </div>
                  )}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl">
          <div className="flex items-center justify-between">
            <div className="text-sm text-slate-600 space-y-0.5">
              {selected.length > 0 && (
                <>
                  <p><span className="font-medium">{selected.length}</span> items selected</p>
                  {totalCost > 0 && <p className="text-xs">Total cost: <span className="font-semibold text-red-600">£{totalCost.toFixed(2)}</span> · Sell: <span className="font-semibold text-green-600">£{totalSell.toFixed(2)}</span></p>}
                </>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={creating} className="text-slate-700 border-slate-300">Cancel</Button>
              <Button onClick={handleCreate} disabled={creating || selected.length === 0} className="bg-blue-600 hover:bg-blue-700 gap-2">
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                Create Parts Order
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}