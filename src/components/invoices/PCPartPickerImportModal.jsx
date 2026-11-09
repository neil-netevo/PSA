import { useState, useMemo } from "react";
import { useVat } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { X, Link, Loader2, CheckCircle2, Package, ShoppingCart, ClipboardPaste, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function PCPartPickerImportModal({ clients, onClose, onImported }) {
  const [url, setUrl] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [loading, setLoading] = useState(false);
  const [parts, setParts] = useState(null);
  const [currency, setCurrency] = useState("GBP");
  const [error, setError] = useState("");
  const [selectedParts, setSelectedParts] = useState({});
  const [creating, setCreating] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [globalMarkup, setGlobalMarkup] = useState(0);
  const [hideNotes, setHideNotes] = useState(false);

  // PCPartPicker prices include VAT. When VAT registered, convert to ex-VAT (VAT is added on
  // the invoice); when not, the full price is the cost and no VAT is added.
  const vat = useVat();
  const exVat = (incVatPrice) => Math.round((incVatPrice / (vat.on ? 1.2 : 1)) * 100) / 100;
  // Apply markup to ex-VAT price
  const withMarkup = (exVatPrice, markup) => Math.round((exVatPrice * (1 + (markup || 0) / 100)) * 100) / 100;

  const fetchParts = async () => {
    if (!url.trim() && !pastedText.trim()) return;
    setLoading(true);
    setError("");
    setParts(null);

    try {
      let html = "";
      if (pastedText.trim().length > 100) {
        html = pastedText.trim();
      }

      const res = await base44.functions.invoke("parsePCPartPicker", {
        url: url.trim() || "https://pcpartpicker.com/list/",
        html
      });
      const data = res.data;
      if (data.error) throw new Error(data.error);
      if (!data.parts || data.parts.length === 0) {
        setError("No parts found. Try pasting the plain text from the PCPartPicker 'Plain Text' button.");
      } else {
        setParts(data.parts);
        setCurrency(data.currency || "GBP");
        const sel = {};
        data.parts.forEach((p, i) => { sel[i] = true; });
        setSelectedParts(sel);
      }
    } catch (err) {
      setError(err.message || "Failed to fetch parts");
    } finally {
      setLoading(false);
    }
  };

  const togglePart = (idx) => {
    setSelectedParts(s => ({ ...s, [idx]: !s[idx] }));
  };

  const calcTotals = (items) => {
    const subtotal = items.reduce((s, i) => s + (i.price * i.qty), 0);
    const vat_amount = items.reduce((s, i) => s + (i.price * i.qty * (vat.on ? vat.rate : 0) / 100), 0);
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      vat_amount: Math.round(vat_amount * 100) / 100,
      total: Math.round((subtotal + vat_amount) * 100) / 100
    };
  };

  const createInvoice = async () => {
    const chosenParts = parts.filter((_, i) => selectedParts[i]);
    if (chosenParts.length === 0) { setError("Select at least one part."); return; }

    setCreating(true);
    try {
      const items = chosenParts.map(p => {
        const exVatPrice = exVat(p.price || 0);
        const finalPrice = withMarkup(exVatPrice, globalMarkup);
        return {
          description: p.name,
          short_description: p.component,
          notes: (!hideNotes && p.vendor) ? `Supplier: ${p.vendor}` : "",
          hide_notes_from_pdf: hideNotes,
          qty: p.quantity || 1,
          price: finalPrice,
          vat_rate: vat.on ? vat.rate : 0,
          margin_percent: globalMarkup || 0,
        };
      });

      const totals = calcTotals(items);
      const numRes = await base44.functions.invoke("getNextInvoiceNumber", {});
      const invoiceNumber = numRes.data?.invoice_number || "";
      const today = new Date().toISOString().split("T")[0];

      const invoice = await base44.entities.Invoice.create({
        invoice_number: invoiceNumber,
        client_id: selectedClientId || "",
        status: "Draft",
        invoice_date: today,
        source_type: "Manual",
        notes: `Imported from PCPartPicker: ${url}`,
        items,
        payments: [],
        amount_paid: 0,
        ...totals,
      });

      onImported(invoice.id);
    } catch (err) {
      setError(err.message || "Failed to create invoice");
      setCreating(false);
    }
  };

  const selectedCount = Object.values(selectedParts).filter(Boolean).length;
  const symbol = currency === "USD" ? "$" : "£";

  // Compute preview totals with markup applied to ex-VAT prices
  const totals = useMemo(() => {
    if (!parts) return null;
    const chosen = parts.filter((_, i) => selectedParts[i]);
    if (chosen.length === 0) return null;
    const items = chosen.map(p => ({ price: withMarkup(exVat(p.price || 0), globalMarkup), qty: p.quantity || 1 }));
    return calcTotals(items);
  }, [parts, selectedParts, globalMarkup]);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-blue-600" /> Import from PCPartPicker
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* URL input */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Link className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                value={url}
                onChange={e => setUrl(e.target.value)}
                onKeyDown={e => e.key === "Enter" && fetchParts()}
                placeholder="https://pcpartpicker.com/list/..."
                className="pl-9 text-sm"
              />
            </div>
            <Button onClick={fetchParts} disabled={loading || (!url.trim() && !pastedText.trim())} className="bg-blue-600 hover:bg-blue-700">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Fetch Parts"}
            </Button>
          </div>

          {/* Paste plain text toggle */}
          <div>
            <button
              onClick={() => setShowPaste(v => !v)}
              className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 transition-colors"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste plain text instead (more reliable)
              {showPaste ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            {showPaste && (
              <div className="mt-2 space-y-1.5">
                <p className="text-xs text-slate-500">
                  On PCPartPicker, click <strong>Markup → Plain Text</strong>, copy all, then paste below:
                </p>
                <textarea
                  value={pastedText}
                  onChange={e => setPastedText(e.target.value)}
                  rows={5}
                  placeholder="Paste PCPartPicker plain text here..."
                  className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-3 py-2 resize-none font-mono"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>
          )}

          {loading && (
            <div className="flex items-center justify-center py-12 gap-3 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Parsing parts list...</span>
            </div>
          )}

          {parts && parts.length > 0 && (
            <>
              {/* Client + options row */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Client (optional)</label>
                  <select value={selectedClientId} onChange={e => setSelectedClientId(e.target.value)}
                    className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-sm px-3 py-2">
                    <option value="">— No client —</option>
                    {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Global Markup %</label>
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={globalMarkup}
                    onChange={e => setGlobalMarkup(parseFloat(e.target.value) || 0)}
                    placeholder="e.g. 15"
                    className="text-sm"
                  />
                </div>
              </div>

              {/* Hide notes toggle */}
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input type="checkbox" checked={hideNotes} onChange={e => setHideNotes(e.target.checked)} className="rounded" />
                Hide supplier notes on invoice & PDF
              </label>

              {/* Info banner */}
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2">
                {vat.on ? <>Prices shown are <strong>ex-VAT</strong> (PCPartPicker prices ÷ 1.2)</> : <>Prices shown are PCPartPicker prices (no VAT is added)</>}{globalMarkup > 0 ? ` with ${globalMarkup}% markup applied` : ""}.
              </div>

              {/* Parts table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                    <Package className="h-4 w-4 text-slate-400" /> {parts.length} parts found
                  </span>
                  <div className="flex gap-2 text-xs">
                    <button onClick={() => { const s = {}; parts.forEach((_, i) => { s[i] = true; }); setSelectedParts(s); }} className="text-blue-600 hover:underline">All</button>
                    <button onClick={() => setSelectedParts({})} className="text-slate-500 hover:underline">None</button>
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 w-8"></th>
                        <th className="px-3 py-2 text-left text-xs font-medium text-slate-500">Component</th>
                        <th className="px-3 py-2 text-left text-xs font-medium text-slate-500">Product</th>
                        <th className="px-3 py-2 text-left text-xs font-medium text-slate-500">Vendor</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">Ex-VAT Price</th>
                        {globalMarkup > 0 && <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">With Markup</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {parts.map((p, i) => {
                        const exVatPrice = exVat(p.price || 0);
                        const markedUp = withMarkup(exVatPrice, globalMarkup);
                        return (
                          <tr key={i} onClick={() => togglePart(i)}
                            className={`border-b border-slate-100 cursor-pointer transition-colors ${selectedParts[i] ? "bg-blue-50" : "hover:bg-slate-50"}`}>
                            <td className="px-3 py-2">
                              <input type="checkbox" checked={!!selectedParts[i]} onChange={() => togglePart(i)} className="rounded" onClick={e => e.stopPropagation()} />
                            </td>
                            <td className="px-3 py-2 text-xs text-slate-500 font-medium whitespace-nowrap">{p.component}</td>
                            <td className="px-3 py-2 text-slate-800 font-medium">{p.name}</td>
                            <td className="px-3 py-2 text-xs text-slate-500">{p.vendor || "—"}</td>
                            <td className={`px-3 py-2 text-right font-medium ${globalMarkup > 0 ? "text-slate-400 line-through text-xs" : "text-slate-900"}`}>
                              {p.price > 0 ? `${symbol}${exVatPrice.toFixed(2)}` : "—"}
                            </td>
                            {globalMarkup > 0 && (
                              <td className="px-3 py-2 text-right font-medium text-green-700">
                                {p.price > 0 ? `${symbol}${markedUp.toFixed(2)}` : "—"}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totals */}
              {totals && selectedCount > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm space-y-1">
                  <div className="flex justify-between text-slate-600"><span>Subtotal{vat.on ? " ex-VAT" : ""} ({selectedCount} parts)</span><span>{symbol}{totals.subtotal.toFixed(2)}</span></div>
                  {vat.on && <div className="flex justify-between text-slate-600"><span>VAT ({vat.rate}%)</span><span>{symbol}{totals.vat_amount.toFixed(2)}</span></div>}
                  <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1 mt-1"><span>Total{vat.on ? " inc-VAT" : ""}</span><span>{symbol}{totals.total.toFixed(2)}</span></div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 border-t border-slate-200">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {parts && parts.length > 0 && (
            <Button onClick={createInvoice} disabled={creating || selectedCount === 0} className="bg-blue-600 hover:bg-blue-700 gap-2">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {creating ? "Creating..." : `Create Invoice (${selectedCount} parts)`}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}