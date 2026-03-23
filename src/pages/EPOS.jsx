import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Search, Plus, Trash2, ShoppingCart, Printer, X, CreditCard, Banknote, Building } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function EPOS() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("All");
  const [cart, setCart] = useState([]);
  const [client, setClient] = useState(null);
  const [clientSearch, setClientSearch] = useState("");
  const [walkIn, setWalkIn] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [paymentType, setPaymentType] = useState("Cash");
  const [amountTendered, setAmountTendered] = useState("");
  const [depositAmount, setDepositAmount] = useState("");
  const [showPayModal, setShowPayModal] = useState(false);
  const [manualItem, setManualItem] = useState({ name: "", price: 0 });
  const [showManual, setShowManual] = useState(false);
  const [lastSale, setLastSale] = useState(null);
  const [loading, setLoading] = useState(true);
  const barcodeRef = useRef();

  useEffect(() => {
    Promise.all([
      base44.entities.Product.filter({ is_active: true }),
      base44.entities.ProductCategory.list(),
      base44.entities.Client.filter({ status: "Active" })
    ]).then(([p, c, cl]) => { setProducts(p); setCategories(c); setClients(cl); setLoading(false); });
  }, []);

  const filteredProducts = products
    .filter(p => p.product_type !== "Service" ? true : true)
    .filter(p => {
      const q = search.toLowerCase();
      return p.name?.toLowerCase().includes(q) || p.barcode?.includes(q) || p.sku?.toLowerCase().includes(q);
    })
    .filter(p => catFilter === "All" || p.category_id === catFilter);

  const addToCart = (product, qty = 1) => {
    setCart(prev => {
      const existing = prev.find(i => i.product_id === product.id);
      if (existing) return prev.map(i => i.product_id === product.id ? { ...i, qty: i.qty + qty } : i);
      return [...prev, { product_id: product.id, name: product.name, price: product.sell_price, vat_rate: product.vat_rate || 20, qty }];
    });
  };

  const removeFromCart = (idx) => setCart(prev => prev.filter((_, i) => i !== idx));
  const updateQty = (idx, qty) => {
    if (qty <= 0) { removeFromCart(idx); return; }
    setCart(prev => prev.map((i, n) => n === idx ? { ...i, qty } : i));
  };
  const updatePrice = (idx, price) => setCart(prev => prev.map((i, n) => n === idx ? { ...i, price: parseFloat(price) || 0 } : i));

  const subtotal = cart.reduce((s, i) => s + (i.price * i.qty), 0);
  const vatAmount = cart.reduce((s, i) => s + (i.price * i.qty * (i.vat_rate / 100)), 0);
  const total = subtotal + vatAmount;
  const change = parseFloat(amountTendered || 0) - total;

  const handleBarcodeScan = (e) => {
    if (e.key === "Enter") {
      const prod = products.find(p => p.barcode === search);
      if (prod) { addToCart(prod); setSearch(""); }
    }
  };

  const completeSale = async () => {
    const saleData = {
      sale_number: `EPOS${Date.now().toString().slice(-6)}`,
      client_id: client?.id || null,
      client_name: walkIn ? walkInName : client?.company_name,
      items: cart,
      subtotal, vat_amount: vatAmount, total,
      amount_paid: parseFloat(amountTendered || total),
      change: Math.max(0, change),
      payment_type: paymentType,
      deposit_amount: parseFloat(depositAmount || 0),
      status: depositAmount ? "Deposit Taken" : "Completed",
      served_by: "Operator"
    };
    const sale = await base44.entities.Sale.create(saleData);
    // Update stock
    for (const item of cart) {
      const prod = products.find(p => p.id === item.product_id);
      if (prod && prod.product_type !== "Service") {
        await base44.entities.Product.update(prod.id, { stock_quantity: (prod.stock_quantity || 0) - item.qty });
      }
    }
    setLastSale(sale);
    setCart([]);
    setShowPayModal(false);
    setAmountTendered("");
  };

  const printReceipt = () => {
    const w = window.open("", "_blank");
    w.document.write(`<html><body style="font-family:monospace;font-size:12px;width:280px">
      <h3 style="text-align:center">ClickIT Services</h3>
      <p style="text-align:center">Sale #${lastSale?.sale_number}</p>
      <hr/>
      ${cart.map(i => `<div>${i.name} x${i.qty} £${(i.price * i.qty).toFixed(2)}</div>`).join("")}
      <hr/>
      <div>Subtotal: £${subtotal.toFixed(2)}</div>
      <div>VAT: £${vatAmount.toFixed(2)}</div>
      <div><b>Total: £${total.toFixed(2)}</b></div>
      <div>Paid: £${parseFloat(amountTendered || total).toFixed(2)}</div>
      ${change > 0 ? `<div>Change: £${change.toFixed(2)}</div>` : ""}
      <p style="text-align:center;margin-top:20px">Thank you!</p>
    </body></html>`);
    w.document.close(); w.print();
  };

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "";

  return (
    <div className="flex h-[calc(100vh-52px)] bg-slate-950 text-white overflow-hidden">
      {/* Product Grid */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-slate-900 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input ref={barcodeRef} value={search} onChange={e => setSearch(e.target.value)} onKeyDown={handleBarcodeScan}
                placeholder="Search or scan barcode..." className="pl-9 bg-slate-800 border-slate-700 text-white" />
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowManual(true)} className="border-slate-700 text-slate-300 flex-shrink-0">
              <Plus className="h-4 w-4 mr-1" /> Manual
            </Button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {["All", ...categories.map(c => c.name)].map(cat => (
              <button key={cat} onClick={() => setCatFilter(cat === "All" ? "All" : categories.find(c => c.name === cat)?.id || "All")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex-shrink-0 transition-colors ${(cat === "All" && catFilter === "All") || (catFilter !== "All" && getCatName(catFilter) === cat) ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"}`}>{cat}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 content-start">
          {loading ? <div className="col-span-4 text-center text-slate-500 py-12">Loading...</div>
            : filteredProducts.map(p => (
              <button key={p.id} onClick={() => addToCart(p)}
                className="bg-slate-900 border border-slate-800 rounded-xl p-3 hover:border-blue-500 hover:bg-slate-800 transition-all text-left active:scale-95">
                {p.photo_url && <img src={p.photo_url} className="w-full h-20 object-cover rounded-lg mb-2" alt="" />}
                <p className="text-sm font-medium text-white leading-snug">{p.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">{p.sku}</p>
                <p className="text-green-400 font-bold mt-1">£{(p.sell_price || 0).toFixed(2)}</p>
                {p.stock_quantity !== undefined && p.product_type !== "Service" && (
                  <p className={`text-xs mt-0.5 ${p.stock_quantity <= 0 ? "text-red-400" : "text-slate-500"}`}>
                    Stock: {p.stock_quantity}
                  </p>
                )}
              </button>
            ))}
        </div>
      </div>

      {/* Cart */}
      <div className="w-80 flex flex-col bg-slate-900 border-l border-slate-800">
        {/* Client selector */}
        <div className="p-3 border-b border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-slate-400">Customer</span>
            <label className="flex items-center gap-1 text-xs text-slate-400 cursor-pointer">
              <input type="checkbox" checked={walkIn} onChange={e => { setWalkIn(e.target.checked); setClient(null); }} className="rounded" />
              Walk-in
            </label>
          </div>
          {walkIn ? (
            <Input value={walkInName} onChange={e => setWalkInName(e.target.value)} placeholder="Customer name (optional)" className="bg-slate-800 border-slate-700 text-white text-sm h-8" />
          ) : (
            <select value={client?.id || ""} onChange={e => setClient(clients.find(c => c.id === e.target.value) || null)}
              className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-1.5">
              <option value="">Walk-in / No client</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </select>
          )}
        </div>

        {/* Cart items */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="flex items-center gap-2 mb-2">
            <ShoppingCart className="h-4 w-4 text-blue-400" />
            <span className="text-sm font-medium text-white">{cart.length} item{cart.length !== 1 ? "s" : ""}</span>
          </div>
          {cart.length === 0 && <p className="text-slate-500 text-sm text-center py-8">Cart is empty</p>}
          {cart.map((item, idx) => (
            <div key={idx} className="bg-slate-800 rounded-lg p-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-white font-medium leading-snug flex-1">{item.name}</p>
                <button onClick={() => removeFromCart(idx)} className="text-slate-500 hover:text-red-400 flex-shrink-0"><X className="h-4 w-4" /></button>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <button onClick={() => updateQty(idx, item.qty - 1)} className="w-6 h-6 rounded bg-slate-700 text-white text-sm flex items-center justify-center">-</button>
                <span className="text-sm text-white w-6 text-center">{item.qty}</span>
                <button onClick={() => updateQty(idx, item.qty + 1)} className="w-6 h-6 rounded bg-slate-700 text-white text-sm flex items-center justify-center">+</button>
                <input type="number" value={item.price} onChange={e => updatePrice(idx, e.target.value)} className="flex-1 bg-slate-700 border border-slate-600 rounded px-2 py-0.5 text-sm text-white w-16" />
                <span className="text-green-400 text-sm font-medium">£{(item.price * item.qty).toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="border-t border-slate-800 p-3 space-y-1">
          <div className="flex justify-between text-sm text-slate-400"><span>Subtotal</span><span>£{subtotal.toFixed(2)}</span></div>
          <div className="flex justify-between text-sm text-slate-400"><span>VAT</span><span>£{vatAmount.toFixed(2)}</span></div>
          <div className="flex justify-between text-lg font-bold text-white"><span>Total</span><span>£{total.toFixed(2)}</span></div>
          <div className="flex gap-2 pt-2">
            <Button className="flex-1 bg-red-600 hover:bg-red-700 text-sm h-9" variant="ghost" onClick={() => setCart([])}>Clear</Button>
            <Button className="flex-1 bg-green-600 hover:bg-green-700 text-sm h-9" onClick={() => setShowPayModal(true)} disabled={cart.length === 0}>Pay</Button>
          </div>
          {lastSale && (
            <Button variant="outline" size="sm" className="w-full border-slate-700 text-slate-300 mt-1" onClick={printReceipt}>
              <Printer className="h-4 w-4 mr-1" /> Print Receipt
            </Button>
          )}
        </div>
      </div>

      {/* Manual Item Modal */}
      {showManual && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 w-72">
            <h3 className="text-white font-semibold mb-3">Add Manual Item</h3>
            <Input value={manualItem.name} onChange={e => setManualItem(m => ({ ...m, name: e.target.value }))} placeholder="Item description" className="bg-slate-800 border-slate-700 text-white mb-2" />
            <Input type="number" value={manualItem.price} onChange={e => setManualItem(m => ({ ...m, price: parseFloat(e.target.value) || 0 }))} placeholder="Price" className="bg-slate-800 border-slate-700 text-white mb-3" />
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 border-slate-700 text-slate-300" onClick={() => setShowManual(false)}>Cancel</Button>
              <Button className="flex-1 bg-blue-600 hover:bg-blue-700" onClick={() => {
                if (manualItem.name) { addToCart({ id: `manual-${Date.now()}`, name: manualItem.name, sell_price: manualItem.price, vat_rate: 20, product_type: "Service" }); }
                setManualItem({ name: "", price: 0 }); setShowManual(false);
              }}>Add</Button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-5 w-80">
            <h3 className="text-white font-semibold mb-4">Payment — £{total.toFixed(2)}</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Payment Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {[["Cash", Banknote], ["Card", CreditCard], ["Account", Building]].map(([type, Icon]) => (
                    <button key={type} onClick={() => setPaymentType(type)}
                      className={`flex flex-col items-center gap-1 p-2 rounded-lg border transition-colors ${paymentType === type ? "border-blue-500 bg-blue-500/20 text-blue-400" : "border-slate-700 text-slate-400 hover:border-slate-600"}`}>
                      <Icon className="h-5 w-5" />
                      <span className="text-xs">{type}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {["Part Payment", "Deposit", "Bank Transfer"].map(type => (
                    <button key={type} onClick={() => setPaymentType(type)}
                      className={`flex items-center justify-center p-2 rounded-lg border text-xs transition-colors ${paymentType === type ? "border-blue-500 bg-blue-500/20 text-blue-400" : "border-slate-700 text-slate-400 hover:border-slate-600"}`}>
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Amount Tendered</label>
                <Input type="number" value={amountTendered} onChange={e => setAmountTendered(e.target.value)} placeholder={total.toFixed(2)} className="bg-slate-800 border-slate-700 text-white" />
              </div>
              {["Deposit", "Part Payment"].includes(paymentType) && (
                <div>
                  <label className="text-xs text-slate-400 mb-1 block">Deposit / Part Amount</label>
                  <Input type="number" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} className="bg-slate-800 border-slate-700 text-white" />
                </div>
              )}
              {amountTendered && change >= 0 && (
                <div className="bg-green-500/20 rounded-lg p-2 text-center">
                  <p className="text-green-400 font-bold text-lg">Change: £{change.toFixed(2)}</p>
                </div>
              )}
            </div>
            <div className="flex gap-2 mt-4">
              <Button variant="outline" className="flex-1 border-slate-700 text-slate-300" onClick={() => setShowPayModal(false)}>Cancel</Button>
              <Button className="flex-1 bg-green-600 hover:bg-green-700" onClick={completeSale}>Complete Sale</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}