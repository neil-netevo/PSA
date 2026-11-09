import { useState, useEffect, useRef } from "react";
import { useVat, lineRate } from "@/lib/vat";

import { base44 } from "@/api/base44Client";
import { Plus, Minus, Check, Search, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// ─── Product Search Inline ────────────────────────────────────────────────────
function ProductSearch({ onSelect }) {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    base44.entities.Product.list().then(p => { setProducts(p); setLoaded(true); });
  }, []);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = loaded
    ? products.filter(p => {
        const q = query.toLowerCase();
        return !q || p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q);
      }).slice(0, 20)
    : [];

  const handleSelect = (p) => {
    onSelect(p);
    setQuery("");
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground pointer-events-none" />
        <input
          className="w-full border border-blue-300 rounded px-2 py-1 pl-6 text-xs bg-background placeholder:text-muted-foreground"
          placeholder="Search product..."
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
        />
      </div>
      {open && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {!loaded && <div className="px-3 py-2 text-xs text-muted-foreground">Loading...</div>}
          {loaded && filtered.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">No products found</div>}
          {filtered.map(p => (
            <button
              key={p.id}
              className="w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center justify-between gap-2 border-b border-border/50 last:border-0"
              onMouseDown={e => { e.preventDefault(); handleSelect(p); }}
            >
              <span className="truncate font-medium">{p.name}</span>
              <span className="text-green-600 flex-shrink-0 font-medium">£{(p.sell_price || 0).toFixed(2)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Invoice Template Builder ────────────────────────────────────────────────
function InvoiceTemplateBuilder({ clientId, onCreated }) {
  const vat = useVat();
  const [items, setItems] = useState([{ name: "", qty: 1, price: 0, vat_rate: 20 }]);
  const [notes, setNotes] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("30 Days");
  const [saving, setSaving] = useState(false);

  const updateItem = (i, field, val) =>
    setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: val } : it));

  const addItem = () => setItems(prev => [...prev, { name: "", qty: 1, price: 0, vat_rate: 20 }]);
  const removeItem = (i) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const addFromProduct = (p) => {
    setItems(prev => [...prev, {
      name: p.name,
      qty: 1,
      price: p.sell_price || 0,
      vat_rate: p.vat_rate ?? 20,
    }]);
  };

  const subtotal = items.reduce((s, it) => s + (parseFloat(it.price) || 0) * (parseFloat(it.qty) || 1), 0);
  const vatAmount = Math.round(items.reduce((s, it) => s + (parseFloat(it.price) || 0) * (parseFloat(it.qty) || 1) * (lineRate(it.vat_rate, vat) / 100), 0) * 100) / 100;
  const total = subtotal + vatAmount;

  const handleCreate = async () => {
    setSaving(true);
    const today = new Date().toISOString().split('T')[0];
    const inv = await base44.entities.Invoice.create({
      invoice_date: today,
      status: "Draft",
      client_id: clientId || undefined,
      items: items.map(it => ({
        name: it.name,
        qty: parseFloat(it.qty) || 1,
        price: parseFloat(it.price) || 0,
        vat_rate: lineRate(it.vat_rate, vat),
        total: (parseFloat(it.price) || 0) * (parseFloat(it.qty) || 1),
      })),
      subtotal,
      vat_amount: vatAmount,
      total,
      notes,
      payment_terms: paymentTerms,
      is_recurring: true,
    });
    setSaving(false);
    onCreated(inv);
  };

  return (
    <div className="space-y-3 border border-blue-200 rounded-lg p-3 bg-blue-50/40">
      <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">New Invoice Template</p>

      {/* Product search to add a line */}
      <div className="flex items-center gap-2">
        <Package className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
        <div className="flex-1">
          <ProductSearch onSelect={addFromProduct} />
        </div>
        <span className="text-xs text-muted-foreground whitespace-nowrap">or add manually ↓</span>
      </div>

      {/* Line Items */}
      <div className="space-y-1">
        {/* Header */}
        <div className="grid grid-cols-12 gap-1 text-xs text-muted-foreground font-medium px-0.5">
          <div className={vat.on ? "col-span-5" : "col-span-7"}>Description</div>
          <div className="col-span-1 text-center">Qty</div>
          <div className="col-span-2">Price £</div>
          {vat.on && <div className="col-span-2">VAT %</div>}
          <div className="col-span-1 text-right">Total</div>
          <div className="col-span-1" />
        </div>
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-12 gap-1 items-center">
            <input
              className={`${vat.on ? "col-span-5" : "col-span-7"} border border-border rounded px-2 py-1 text-xs bg-background`}
              placeholder="Description"
              value={it.name}
              onChange={e => updateItem(i, 'name', e.target.value)}
            />
            <input
              className="col-span-1 border border-border rounded px-2 py-1 text-xs bg-background text-center"
              type="number" min={1} placeholder="Qty"
              value={it.qty}
              onChange={e => updateItem(i, 'qty', e.target.value)}
            />
            <input
              className="col-span-2 border border-border rounded px-2 py-1 text-xs bg-background"
              type="number" min={0} placeholder="0.00"
              value={it.price}
              onChange={e => updateItem(i, 'price', e.target.value)}
            />
            {vat.on && <input
              className="col-span-2 border border-border rounded px-2 py-1 text-xs bg-background"
              type="number" min={0} placeholder="20"
              value={it.vat_rate}
              onChange={e => updateItem(i, 'vat_rate', e.target.value)}
            />}
            <div className="col-span-1 text-xs text-right text-muted-foreground">
              £{((parseFloat(it.price) || 0) * (parseFloat(it.qty) || 1)).toFixed(2)}
            </div>
            <button className="col-span-1 flex justify-center" onClick={() => removeItem(i)} disabled={items.length === 1}>
              <Minus className="h-3 w-3 text-red-400" />
            </button>
          </div>
        ))}
        <button onClick={addItem} className="flex items-center gap-1 text-xs text-blue-600 hover:underline mt-1">
          <Plus className="h-3 w-3" /> Add blank line
        </button>
      </div>

      {/* Totals */}
      <div className="text-xs text-right space-y-0.5 text-muted-foreground border-t border-border pt-2">
        <div>Subtotal: £{subtotal.toFixed(2)}</div>
        {vat.on && <div>VAT: £{vatAmount.toFixed(2)}</div>}
        <div className="font-semibold text-foreground">Total: £{total.toFixed(2)}</div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1">Payment Terms</label>
          <select value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)}
            className="w-full border border-border rounded px-2 py-1.5 text-xs bg-background">
            {["Immediate", "7 Days", "14 Days", "30 Days", "60 Days"].map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1">Notes</label>
          <input className="w-full border border-border rounded px-2 py-1.5 text-xs bg-background"
            placeholder="Optional notes" value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
      </div>

      <Button size="sm" className="w-full gap-1 bg-blue-600 hover:bg-blue-700 text-white"
        onClick={handleCreate} disabled={saving || items.every(it => !it.name)}>
        <Check className="h-3.5 w-3.5" />
        {saving ? "Creating..." : "Create Invoice Template"}
      </Button>
    </div>
  );
}

// ─── Ticket Template Builder ─────────────────────────────────────────────────
function TicketTemplateBuilder({ clientId, onCreated }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [ticketType, setTicketType] = useState("Managed Services");
  const [priority, setPriority] = useState("Normal");
  const [saving, setSaving] = useState(false);

  const handleCreate = async () => {
    setSaving(true);
    const ticket = await base44.entities.Ticket.create({
      title,
      description,
      ticket_type: ticketType,
      status: "New",
      priority,
      client_id: clientId || undefined,
      is_recurring: true,
    });
    setSaving(false);
    onCreated(ticket);
  };

  return (
    <div className="space-y-3 border border-purple-200 rounded-lg p-3 bg-purple-50/40">
      <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide">New Ticket Template</p>

      <div>
        <label className="text-xs font-medium text-muted-foreground block mb-1">Title *</label>
        <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Monthly Maintenance Check" />
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground block mb-1">Description</label>
        <textarea
          className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background resize-none"
          rows={3}
          placeholder="Describe the recurring task..."
          value={description}
          onChange={e => setDescription(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1">Type</label>
          <select value={ticketType} onChange={e => setTicketType(e.target.value)}
            className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background">
            {["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects", "Onboarding"].map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground block mb-1">Priority</label>
          <select value={priority} onChange={e => setPriority(e.target.value)}
            className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background">
            {["Critical", "High", "Normal", "Medium", "Low"].map(p => <option key={p}>{p}</option>)}
          </select>
        </div>
      </div>

      <Button size="sm" className="w-full gap-1 bg-purple-600 hover:bg-purple-700 text-white"
        onClick={handleCreate} disabled={saving || !title}>
        <Check className="h-3.5 w-3.5" />
        {saving ? "Creating..." : "Create Ticket Template"}
      </Button>
    </div>
  );
}

export { InvoiceTemplateBuilder, TicketTemplateBuilder };