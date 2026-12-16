import { useState, useEffect, useRef } from "react";
import { productPriceFor } from "@/lib/pricing";
import { useVat, lineRate } from "@/lib/vat";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Search, X, ShoppingCart, Loader2, CheckCircle, ExternalLink, Package } from "lucide-react";
import ProductDetailPopup from "@/components/products/ProductDetailPopup";
import { Button } from "@/components/ui/button";
import PartsOrderForm from "@/components/parts/PartsOrderForm";

export default function PartsSection({ parts, onChange, ticketId, onAutoSave, ticket, onSaveTicket }) {
  // Business and Both clients get a product's business price, when it has one.
  const [priceClient, setPriceClient] = useState(null);
  useEffect(() => {
    if (!ticket?.client_id) { setPriceClient(null); return; }
    base44.entities.Client.get(ticket.client_id).then(setPriceClient).catch(() => setPriceClient(null));
  }, [ticket?.client_id]);
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [inStockOnly, setInStockOnly] = useState(true);
  const [search, setSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [productPopup, setProductPopup] = useState(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [partsOrderId, setPartsOrderId] = useState(null);
  const [linkedOrders, setLinkedOrders] = useState([]);
  const [approvingParts, setApprovingParts] = useState(false);
  const [checkingApproval, setCheckingApproval] = useState(false);
  const [approvalStatus, setApprovalStatus] = useState(null);
  const vat = useVat();
  const [priceIncVatRaw, setPriceIncVat] = useState(false);
  const priceIncVat = priceIncVatRaw && vat.on;
  const [selectedIndices, setSelectedIndices] = useState(new Set());

  const handlePartsOrderSave = async (orderId) => {
    // Fetch all lines from all linked orders and merge into ticket parts
    const lines = await base44.entities.PartsOrderLine.filter({ order_id: orderId });
    // Link lines to this ticket
    if (ticketId && lines.length > 0) {
      await Promise.all(lines.map(l =>
        base44.entities.PartsOrderLine.update(l.id, { linked_tickets: [ticketId] })
      )).catch(() => {});
    }
    // Reload all linked orders
    if (ticketId) {
      const allLines = await base44.entities.PartsOrderLine.filter({ linked_tickets: ticketId }).catch(() => []);
      const orderIds = [...new Set(allLines.map(l => l.order_id).filter(Boolean))];
      if (orderIds.length > 0) {
        const orders = await Promise.all(orderIds.map(id => base44.entities.PartsOrder.get(id).catch(() => null)));
        setLinkedOrders(orders.filter(Boolean));
      }
      // Merge all lines into ticket parts (deduped by order)
      const newParts = allLines.map(l => ({
        name: l.product_name,
        qty: l.quantity || 1,
        unit_price: l.sell_price || 0,
        cost_price: l.cost_price || 0,
        vat_rate: 20,
        product_id: l.product_id || "",
      }));
      onChange(newParts);
      if (onAutoSave) onAutoSave(newParts);
    }
  };
  const searchRef = useRef(null);

  useEffect(() => {
    base44.entities.Product.list("-updated_date", 5000).then(setProducts).catch(() => {});
    base44.entities.ProductCategory.list("name", 500).then(setCategories).catch(() => {});
  }, []);

  const categoryName = (id) => categories.find(c => c.id === id)?.name || "";
  const childCategoryIds = (parentId) => {
    const ids = [parentId];
    const queue = [parentId];
    while (queue.length) {
      const cur = queue.shift();
      categories.filter(c => c.parent_id === cur).forEach(c => { ids.push(c.id); queue.push(c.id); });
    }
    return ids;
  };

  // Load linked parts orders for this ticket
  useEffect(() => {
    if (!ticketId) return;
    base44.entities.PartsOrderLine.filter({ linked_tickets: ticketId })
      .then(lines => {
        const orderIds = [...new Set(lines.map(l => l.order_id).filter(Boolean))];
        if (orderIds.length === 0) { setLinkedOrders([]); return; }
        Promise.all(orderIds.map(id => base44.entities.PartsOrder.get(id).catch(() => null)))
          .then(orders => setLinkedOrders(orders.filter(Boolean)));
      })
      .catch(() => {});
  }, [ticketId]);

  const filtered = products
    .filter(p => {
      if (categoryFilter !== "all") {
        return p.category_id && childCategoryIds(categoryFilter).includes(p.category_id);
      }
      return true;
    })
    .filter(p => !inStockOnly || p.product_type === "Service" || (p.stock_quantity ?? 0) > 0)
    .filter(p => {
      if (!search.trim()) return true;
      return p.name?.toLowerCase().includes(search.toLowerCase()) ||
        p.sku?.toLowerCase().includes(search.toLowerCase()) ||
        p.barcode?.toLowerCase().includes(search.toLowerCase());
    })
    .slice(0, 50);

  const addProduct = (p) => {
    onChange([...parts, {
      name: p.name,
      qty: 1,
      unit_price: productPriceFor(p, priceClient),
      cost_price: p.cost_price || 0,
      vat_rate: p.vat_rate ?? 20,
      product_id: p.id,
    }]);
    setSearch("");
    setShowDropdown(false);
  };

  const addManual = () => onChange([...parts, { name: "", qty: 1, unit_price: 0, cost_price: 0, vat_rate: 20 }]);

  const createPartsOrder = async (indices) => {
    setCreatingOrder(true);
    const itemsToOrder = indices && indices.length > 0 ? indices.map(i => parts[i]).filter(Boolean) : parts;
    const nextRes = await base44.functions.invoke("getNextReceiptNumber", {}).catch(() => ({ data: {} }));
    const orderNumber = `PO-${Date.now().toString().slice(-6)}`;
    const order = await base44.entities.PartsOrder.create({
      order_number: orderNumber,
      status: "draft",
      notes: ticketId ? `Created from ticket` : "",
    });
    // Pre-populate lines from selected parts (or all if none selected)
    if (itemsToOrder.length > 0) {
      await Promise.all(itemsToOrder.map(p => base44.entities.PartsOrderLine.create({
        order_id: order.id,
        product_name: p.name || "Unnamed",
        product_id: p.product_id || "",
        quantity: parseFloat(p.qty) || 1,
        sell_price: parseFloat(p.unit_price) || 0,
        cost_price: parseFloat(p.cost_price) || 0,
        linked_tickets: ticketId ? [ticketId] : [],
        received: false,
        invoiced: false,
      })));
    }
    setPartsOrderId(order.id);
    setCreatingOrder(false);
    // Add to linked orders list immediately
    setLinkedOrders(prev => [...prev, order]);
  };

  const update = (i, field, rawValue) => {
    let value = rawValue;
    if ((field === "unit_price" || field === "cost_price") && priceIncVat) {
      const parsed = parseFloat(rawValue) || 0;
      const vatRate = lineRate(parts[i]?.vat_rate, vat) / 100;
      // Preserve full precision in the stored ex-VAT value; the display rounds to 2 decimals.
      // Rounding here (e.g. 69.99/1.2 = 58.325 → 58.33) loses precision and shows 70.00 on the way back.
      value = parsed / (1 + vatRate);
    }
    onChange(parts.map((r, idx) => idx === i ? { ...r, [field]: value } : r));
  };
  const remove = (i) => {
    onChange(parts.filter((_, idx) => idx !== i));
    setSelectedIndices(prev => {
      const next = new Set();
      prev.forEach(idx => {
        if (idx < i) next.add(idx);
        else if (idx > i) next.add(idx - 1);
      });
      return next;
    });
  };

  const toggleSelect = (i) => {
    setSelectedIndices(prev => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIndices(prev => prev.size === parts.length ? new Set() : new Set(parts.map((_, i) => i)));
  };

  const clearSelection = () => setSelectedIndices(new Set());

  const requestApproval = async () => {
    setApprovingParts(true);
    if (onSaveTicket) await onSaveTicket().catch(() => {});
    const res = await base44.functions.invoke("requestPartsApproval", { ticketId }).catch(() => ({ data: {} }));
    setApprovalStatus(res.data);
    setApprovingParts(false);
  };

  const checkApproval = async () => {
    setCheckingApproval(true);
    const res = await base44.functions.invoke("checkPartsApprovalReply", { ticketId }).catch(() => ({ data: {} }));
    setApprovalStatus(res.data);
    setCheckingApproval(false);
  };

  const subtotal = Math.round(parts.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0), 0) * 100) / 100;
  const vatTotal = Math.round(parts.reduce((s, r) => s + (parseFloat(r.qty) || 0) * (parseFloat(r.unit_price) || 0) * (lineRate(r.vat_rate, vat) / 100), 0) * 100) / 100;

  return (
    <>
    {productPopup && <ProductDetailPopup productId={productPopup.id} productName={productPopup.name} onClose={() => setProductPopup(null)} />}
    {partsOrderId && (
      <PartsOrderForm
        orderId={partsOrderId}
        ticketId={ticketId}
        onClose={() => setPartsOrderId(null)}
        onSave={() => {
          const id = partsOrderId;
          setPartsOrderId(null);
          handlePartsOrderSave(id);
        }}
      />
    )}
    <div className="space-y-3">
      {/* Product search */}
      <div className="relative" ref={searchRef}>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <div className="flex items-center gap-2 bg-background border border-input rounded-md px-3 py-1.5">
              <Search className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
              <input
                value={search}
                onChange={e => { setSearch(e.target.value); setShowDropdown(true); }}
                onFocus={() => setShowDropdown(true)}
                onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
                placeholder="Search products to add..."
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              {search && (
                <button onClick={() => { setSearch(""); }} className="text-muted-foreground hover:text-foreground">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {showDropdown && filtered.length > 0 && (
              <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-900 border border-border rounded-lg shadow-xl overflow-hidden max-h-80 overflow-y-auto">
                {filtered.map(p => (
                  <button key={p.id} onMouseDown={() => addProduct(p)}
                    className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors border-b border-border/50 last:border-0">
                    <div className="min-w-0">
                      <span className="font-medium text-foreground">{p.name}</span>
                      {p.sku && <span className="ml-2 text-xs text-muted-foreground">SKU: {p.sku}</span>}
                      {categoryName(p.category_id) && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">{categoryName(p.category_id)}</span>}
                      {p.product_type && <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{p.product_type}</span>}
                      {p.product_type !== "Service" && (p.stock_quantity ?? 0) <= 0 && (
                        <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300">Out of stock</span>
                      )}
                      {p.product_type !== "Service" && (p.stock_quantity ?? 0) > 0 && (
                        <span className="ml-2 text-xs text-muted-foreground">Stock: {p.stock_quantity}</span>
                      )}
                    </div>
                    <span className="text-sm font-semibold text-foreground ml-4 flex-shrink-0">£{productPriceFor(p, priceClient).toFixed(2)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <select
            value={categoryFilter}
            onChange={e => { setCategoryFilter(e.target.value); setShowDropdown(true); }}
            className="bg-background border border-input rounded-md text-sm text-foreground px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring max-w-[200px]"
          >
            <option value="all">All Categories</option>
            {categories.filter(c => !c.parent_id).sort((a, b) => a.name.localeCompare(b.name)).flatMap(parent => [
              <option key={parent.id} value={parent.id}>{parent.name}</option>,
              ...categories.filter(c => c.parent_id === parent.id).sort((a, b) => a.name.localeCompare(b.name)).map(child => (
                <option key={child.id} value={child.id}>{`  ↳ ${child.name}`}</option>
              ))
            ])}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none whitespace-nowrap">
            <input type="checkbox" checked={inStockOnly} onChange={e => setInStockOnly(e.target.checked)} className="rounded" />
            In stock only
          </label>
        </div>
        {showDropdown && filtered.length === 0 && products.length > 0 && (
          <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-900 border border-border rounded-lg shadow-xl px-3 py-2 text-sm text-muted-foreground">
            No products found. Add manually below.
          </div>
        )}
      </div>

      {/* Line items table */}
      {parts.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-1 w-8">
                  <input type="checkbox" checked={parts.length > 0 && selectedIndices.size === parts.length} onChange={toggleSelectAll} className="rounded" />
                </th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2">Description</th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-16">Qty</th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-32">
                  <div className="flex items-center gap-1.5">
                    <span>Unit Price</span>
                    {vat.on && <div className="flex rounded border border-border overflow-hidden text-[10px]">
                      <button onClick={() => setPriceIncVat(false)} className={`px-1.5 py-0.5 transition-colors ${!priceIncVat ? "bg-slate-700 text-white" : "text-muted-foreground hover:bg-muted"}`}>Ex</button>
                      <button onClick={() => setPriceIncVat(true)} className={`px-1.5 py-0.5 transition-colors ${priceIncVat ? "bg-blue-600 text-white" : "text-muted-foreground hover:bg-muted"}`}>Inc</button>
                    </div>}
                  </div>
                </th>
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-28">Cost Price</th>
                {vat.on && <th className="text-left text-xs font-medium text-muted-foreground pb-2 pr-2 w-20">VAT %</th>}
                <th className="text-left text-xs font-medium text-muted-foreground pb-2 w-20">Total</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {parts.map((row, i) => {
                const lineTotal = Math.round((parseFloat(row.qty) || 0) * (parseFloat(row.unit_price) || 0) * 100) / 100;
                return (
                  <tr key={i} className={`border-b border-border/50 cursor-default ${selectedIndices.has(i) ? "bg-orange-50 dark:bg-orange-900/10" : ""}`}
                    onDoubleClick={() => row.product_id && navigate(`/products/${row.product_id}`)}
                    title={row.product_id ? "Double-click to open product" : ""}>
                    <td className="pr-1 py-1.5">
                      <input type="checkbox" checked={selectedIndices.has(i)} onChange={() => toggleSelect(i)} className="rounded" />
                    </td>
                    <td className="pr-2 py-1.5">
                      <input value={row.name} onChange={e => update(i, "name", e.target.value)} placeholder="Description"
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    <td className="pr-2 py-1.5">
                      <input type="number" min="0" value={row.qty} onChange={e => update(i, "qty", e.target.value)}
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    <td className="pr-2 py-1.5">
                      <input type="number" min="0" step="0.01"
                        value={priceIncVat
                          ? +((parseFloat(row.unit_price || 0)) * (1 + (lineRate(row.vat_rate, vat) / 100))).toFixed(2)
                          : (row.unit_price || 0)}
                        onChange={e => update(i, "unit_price", e.target.value)}
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    <td className="pr-2 py-1.5">
                      <input type="number" min="0" step="0.01"
                        value={priceIncVat
                          ? +((parseFloat(row.cost_price) || 0) * (1 + (lineRate(row.vat_rate, vat) / 100))).toFixed(2)
                          : (row.cost_price ?? "")}
                        onChange={e => update(i, "cost_price", e.target.value)}
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
                    </td>
                    {vat.on && <td className="pr-2 py-1.5">
                      <select value={row.vat_rate} onChange={e => update(i, "vat_rate", parseFloat(e.target.value))}
                        className="w-full bg-background border border-input rounded px-2 py-1 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value={0}>0%</option>
                        <option value={5}>5%</option>
                        <option value={20}>20%</option>
                      </select>
                    </td>}
                    <td className="py-1.5 text-sm text-foreground font-medium">£{lineTotal.toFixed(2)}</td>
                    <td className="py-1.5 pl-1">
                      <button onClick={() => remove(i)} className="text-muted-foreground hover:text-red-500 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Linked Parts Orders */}
      {linkedOrders.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Linked Parts Orders</p>
          {linkedOrders.map(order => (
            <button
              key={order.id}
              onClick={() => setPartsOrderId(order.id)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-700/30 rounded-lg hover:opacity-80 transition-opacity text-left"
            >
              <div className="flex items-center gap-2">
                <Package className="h-3.5 w-3.5 text-orange-500 flex-shrink-0" />
                <span className="text-xs font-medium text-foreground">{order.order_number}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                  order.status === "received" ? "bg-green-100 text-green-700" :
                  order.status === "ordered" ? "bg-blue-100 text-blue-700" :
                  order.status === "approved" ? "bg-purple-100 text-purple-700" :
                  "bg-muted text-muted-foreground"
                }`}>{order.status}</span>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground flex-shrink-0">
                {order.total_cost > 0 && <span>Cost: £{(order.total_cost).toFixed(2)}</span>}
                {order.total_sell_price > 0 && <span>Sell: £{(order.total_sell_price).toFixed(2)}</span>}
                <ExternalLink className="h-3 w-3 text-orange-400" />
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-start gap-3 flex-wrap">
        <Button size="sm" variant="outline" onClick={addManual} className="gap-1 text-xs h-7 self-center">
          <Plus className="h-3.5 w-3.5" /> Add Line Manually
        </Button>
        <Button size="sm" onClick={!creatingOrder ? () => { createPartsOrder(selectedIndices.size > 0 ? [...selectedIndices] : null); clearSelection(); } : undefined} disabled={creatingOrder} className="bg-orange-600 hover:bg-orange-700 text-white gap-1 text-xs h-7 self-center">
          {creatingOrder ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShoppingCart className="h-3.5 w-3.5" />}
          {selectedIndices.size > 0 ? `Create Order (${selectedIndices.size} selected)` : "Create Parts Order"}
        </Button>
        {selectedIndices.size > 0 && (
          <button onClick={clearSelection} className="text-xs text-muted-foreground hover:text-foreground self-center">
            Clear selection
          </button>
        )}

        {/* Workflow steps */}
        <div className="flex items-start gap-1 ml-auto">
          {/* Step 1 */}
          <div className="flex flex-col items-center gap-1">
            <button
              onClick={!ticket?.parts_approval_requested ? requestApproval : undefined}
              disabled={approvingParts || !!ticket?.parts_approval_requested}
              className={`flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold border-2 transition-colors
                ${ticket?.parts_approval_requested
                  ? "bg-blue-500 border-blue-500 text-white"
                  : "border-blue-400 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20"}`}
            >
              {approvingParts ? <Loader2 className="h-3 w-3 animate-spin" /> : "1"}
            </button>
            <span className="text-[10px] text-muted-foreground text-center leading-tight w-16">Request Approval</span>
          </div>

          {/* Connector line */}
          <div className="w-6 h-px bg-border mt-3.5 flex-shrink-0" />

          {/* Step 2 */}
          <div className="flex flex-col items-center gap-1">
            {ticket?.parts_approval_received ? (
              <>
                <div className="flex items-center justify-center w-7 h-7 rounded-full bg-green-500 border-2 border-green-500 text-white">
                  <CheckCircle className="h-3.5 w-3.5" />
                </div>
                <span className="text-[10px] text-green-600 dark:text-green-400 text-center leading-tight w-16">Approved!</span>
              </>
            ) : (
              <>
                <button
                  onClick={ticket?.parts_approval_requested ? checkApproval : undefined}
                  disabled={checkingApproval || !ticket?.parts_approval_requested}
                  className={`flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold border-2 transition-colors
                    ${ticket?.parts_approval_requested
                      ? "border-amber-400 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                      : "border-border text-muted-foreground opacity-40 cursor-not-allowed"}`}
                >
                  {checkingApproval ? <Loader2 className="h-3 w-3 animate-spin" /> : "2"}
                </button>
                <span className="text-[10px] text-muted-foreground text-center leading-tight w-16">Check Approval</span>
              </>
            )}
          </div>


        </div>
      </div>

      {parts.length > 0 && (
        <div className="flex justify-end gap-6 text-sm border-t border-border pt-3">
          <span className="text-muted-foreground">Subtotal: <span className="font-medium text-foreground">£{subtotal.toFixed(2)}</span></span>
          {vat.on && <span className="text-muted-foreground">VAT: <span className="font-medium text-foreground">£{vatTotal.toFixed(2)}</span></span>}
          <span className="text-muted-foreground">Total: <span className="font-bold text-foreground">£{(subtotal + vatTotal).toFixed(2)}</span></span>
        </div>
      )}
    </div>
    </>
  );
}