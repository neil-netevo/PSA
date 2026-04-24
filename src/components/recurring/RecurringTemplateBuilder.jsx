import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Minus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// ─── Invoice Template Builder ────────────────────────────────────────────────
function InvoiceTemplateBuilder({ clientId, onCreated }) {
  const [items, setItems] = useState([{ name: "", qty: 1, price: 0, vat_rate: 20 }]);
  const [notes, setNotes] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("30 Days");
  const [saving, setSaving] = useState(false);

  const updateItem = (i, field, val) =>
    setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: val } : it));

  const addItem = () => setItems(prev => [...prev, { name: "", qty: 1, price: 0, vat_rate: 20 }]);
  const removeItem = (i) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const subtotal = items.reduce((s, it) => s + (parseFloat(it.price) || 0) * (parseFloat(it.qty) || 1), 0);
  const vatAmount = items.reduce((s, it) => s + (parseFloat(it.price) || 0) * (parseFloat(it.qty) || 1) * ((parseFloat(it.vat_rate) || 0) / 100), 0);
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
        vat_rate: parseFloat(it.vat_rate) || 0,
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

      {/* Line Items */}
      <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-12 gap-1 items-center">
            <input
              className="col-span-5 border border-border rounded px-2 py-1 text-xs bg-background"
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
              type="number" min={0} placeholder="Price"
              value={it.price}
              onChange={e => updateItem(i, 'price', e.target.value)}
            />
            <input
              className="col-span-2 border border-border rounded px-2 py-1 text-xs bg-background"
              type="number" min={0} placeholder="VAT %"
              value={it.vat_rate}
              onChange={e => updateItem(i, 'vat_rate', e.target.value)}
            />
            <div className="col-span-1 text-xs text-right text-muted-foreground">
              £{((parseFloat(it.price) || 0) * (parseFloat(it.qty) || 1)).toFixed(2)}
            </div>
            <button className="col-span-1 flex justify-center" onClick={() => removeItem(i)} disabled={items.length === 1}>
              <Minus className="h-3 w-3 text-red-400" />
            </button>
          </div>
        ))}
        <button onClick={addItem} className="flex items-center gap-1 text-xs text-blue-600 hover:underline mt-1">
          <Plus className="h-3 w-3" /> Add Line
        </button>
      </div>

      {/* Totals */}
      <div className="text-xs text-right space-y-0.5 text-muted-foreground border-t border-border pt-2">
        <div>Subtotal: £{subtotal.toFixed(2)}</div>
        <div>VAT: £{vatAmount.toFixed(2)}</div>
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