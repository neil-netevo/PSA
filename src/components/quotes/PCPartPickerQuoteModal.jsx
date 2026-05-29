import { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { X, Link, Loader2, CheckCircle2, Package, ShoppingCart, ClipboardPaste, ChevronDown, ChevronUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// PCPartPicker prices are inc-VAT retail prices — convert to ex-VAT
const exVat = (incVatPrice) => Math.round((incVatPrice / 1.2) * 100) / 100;
const withMarkup = (exVatPrice, markup) => Math.round((exVatPrice * (1 + (parseFloat(markup) || 0) / 100)) * 100) / 100;

export default function PCPartPickerQuoteModal({ onClose, onImport }) {
  const [url, setUrl] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [loading, setLoading] = useState(false);
  const [parts, setParts] = useState(null);
  const [currency, setCurrency] = useState("GBP");
  const [error, setError] = useState("");
  const [selectedParts, setSelectedParts] = useState({});
  const [globalMarkup, setGlobalMarkup] = useState(0);
  const [perItemMarkup, setPerItemMarkup] = useState({});
  const [sectionTitle, setSectionTitle] = useState("PC Parts");

  const fetchParts = async () => {
    if (!url.trim() && !pastedText.trim()) return;
    setLoading(true);
    setError("");
    setParts(null);
    try {
      const html = pastedText.trim().length > 100 ? pastedText.trim() : "";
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

  const togglePart = (idx) => setSelectedParts(s => ({ ...s, [idx]: !s[idx] }));

  const getEffectiveMarkup = (idx) => {
    const pim = perItemMarkup[idx];
    return pim !== undefined && pim !== "" ? parseFloat(pim) || 0 : globalMarkup;
  };

  const symbol = currency === "USD" ? "$" : "£";

  const totals = useMemo(() => {
    if (!parts) return null;
    const chosen = parts.filter((_, i) => selectedParts[i]);
    if (chosen.length === 0) return null;
    const subtotal = chosen.reduce((s, p, relIdx) => {
      const absIdx = parts.indexOf(p);
      return s + withMarkup(exVat(p.price || 0), getEffectiveMarkup(absIdx)) * (p.quantity || 1);
    }, 0);
    const vat = subtotal * 0.2;
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      vat: Math.round(vat * 100) / 100,
      total: Math.round((subtotal + vat) * 100) / 100,
    };
  }, [parts, selectedParts, globalMarkup, perItemMarkup]);

  const handleImport = () => {
    const chosenParts = parts.filter((_, i) => selectedParts[i]);
    if (chosenParts.length === 0) { setError("Select at least one part."); return; }

    const items = chosenParts.map((p, relIdx) => {
      const absIdx = parts.indexOf(p);
      const markup = getEffectiveMarkup(absIdx);
      const unitPrice = withMarkup(exVat(p.price || 0), markup);
      const qty = p.quantity || 1;
      const totalEx = Math.round(unitPrice * qty * 100) / 100;
      const totalInc = Math.round(totalEx * 1.2 * 100) / 100;
      return {
        id: `pcpp_${Date.now()}_${relIdx}`,
        name: p.name,
        description: p.component,
        tech_specs: p.vendor ? `Supplier: ${p.vendor}` : "",
        why_needed: "",
        image_url: "",
        supplier_url: "",
        cost_price_ex_vat: exVat(p.price || 0),
        unit_price: unitPrice,
        unit_price_inc_vat: Math.round(unitPrice * 1.2 * 100) / 100,
        quantity: qty,
        total_price: totalEx,
        total_price_inc_vat: totalInc,
        margin_percent: markup,
      };
    });

    const sectionTotal = Math.round(items.reduce((s, i) => s + i.total_price, 0) * 100) / 100;
    const sectionTotalIncVat = Math.round(sectionTotal * 1.2 * 100) / 100;

    const newSection = {
      id: `section_pcpp_${Date.now()}`,
      title: sectionTitle || "PC Parts",
      description: url ? `Imported from PCPartPicker: ${url}` : "Imported from PCPartPicker",
      category: "hardware",
      is_optional: false,
      layout: "lines",
      compact_mode: false,
      items,
      section_total: sectionTotal,
      section_total_inc_vat: sectionTotalIncVat,
    };

    onImport(newSection);
    onClose();
  };

  const selectedCount = Object.values(selectedParts).filter(Boolean).length;

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-blue-600" /> Import from PCPartPicker to Quote
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* URL */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Link className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input value={url} onChange={e => setUrl(e.target.value)} onKeyDown={e => e.key === "Enter" && fetchParts()}
                placeholder="https://pcpartpicker.com/list/..." className="pl-9 text-sm" />
            </div>
            <Button onClick={fetchParts} disabled={loading || (!url.trim() && !pastedText.trim())} className="bg-blue-600 hover:bg-blue-700">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Fetch Parts"}
            </Button>
          </div>

          {/* Paste toggle */}
          <div>
            <button onClick={() => setShowPaste(v => !v)}
              className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 transition-colors">
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste plain text instead (more reliable)
              {showPaste ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            {showPaste && (
              <div className="mt-2 space-y-1.5">
                <p className="text-xs text-slate-500">On PCPartPicker, click <strong>Markup → Plain Text</strong>, copy all, then paste below:</p>
                <textarea value={pastedText} onChange={e => setPastedText(e.target.value)} rows={5}
                  placeholder="Paste PCPartPicker plain text here..."
                  className="w-full rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-3 py-2 resize-none font-mono" />
              </div>
            )}
          </div>

          {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>}
          {loading && (
            <div className="flex items-center justify-center py-12 gap-3 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Parsing parts list...</span>
            </div>
          )}

          {parts && parts.length > 0 && (
            <>
              {/* Section title + global markup */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Quote Section Name</label>
                  <Input value={sectionTitle} onChange={e => setSectionTitle(e.target.value)} placeholder="PC Parts" className="text-sm" />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Global Markup % (applied to all items unless overridden)</label>
                  <Input type="number" min="0" step="1" value={globalMarkup}
                    onChange={e => setGlobalMarkup(parseFloat(e.target.value) || 0)}
                    placeholder="e.g. 15" className="text-sm" />
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2">
                Prices shown are <strong>ex-VAT</strong> (PCPartPicker prices ÷ 1.2). Set per-item markup to override the global rate.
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
                        <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">Ex-VAT</th>
                        <th className="px-3 py-2 text-center text-xs font-medium text-slate-500 w-24">Markup %</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">Final ex-VAT</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-slate-500">inc-VAT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parts.map((p, i) => {
                        const base = exVat(p.price || 0);
                        const markup = getEffectiveMarkup(i);
                        const final = withMarkup(base, markup);
                        const qty = p.quantity || 1;
                        const hasPerItem = perItemMarkup[i] !== undefined && perItemMarkup[i] !== "";
                        return (
                          <tr key={i} onClick={() => togglePart(i)}
                            className={`border-b border-slate-100 cursor-pointer transition-colors ${selectedParts[i] ? "bg-blue-50" : "hover:bg-slate-50 opacity-60"}`}>
                            <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                              <input type="checkbox" checked={!!selectedParts[i]} onChange={() => togglePart(i)} className="rounded" />
                            </td>
                            <td className="px-3 py-2 text-xs text-slate-500 font-medium whitespace-nowrap">{p.component}</td>
                            <td className="px-3 py-2 text-slate-800 font-medium">
                              {p.name}
                              {qty > 1 && <span className="ml-1 text-xs text-slate-400">×{qty}</span>}
                            </td>
                            <td className="px-3 py-2 text-right text-slate-500 text-xs">
                              {p.price > 0 ? `${symbol}${base.toFixed(2)}` : "—"}
                            </td>
                            <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                              <Input
                                type="number"
                                min="0"
                                step="1"
                                value={perItemMarkup[i] ?? ""}
                                onChange={e => setPerItemMarkup(prev => ({ ...prev, [i]: e.target.value }))}
                                placeholder={`${globalMarkup}`}
                                className={`h-7 text-xs text-center w-20 mx-auto ${hasPerItem ? "border-blue-400 bg-blue-50" : ""}`}
                              />
                            </td>
                            <td className="px-3 py-2 text-right font-medium text-green-700 text-xs">
                              {p.price > 0 ? `${symbol}${final.toFixed(2)}` : "—"}
                            </td>
                            <td className="px-3 py-2 text-right font-medium text-slate-700 text-xs">
                              {p.price > 0 ? `${symbol}${(final * 1.2 * qty).toFixed(2)}` : "—"}
                            </td>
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
                  <div className="flex justify-between text-slate-600"><span>Subtotal ex-VAT ({selectedCount} parts)</span><span>{symbol}{totals.subtotal.toFixed(2)}</span></div>
                  <div className="flex justify-between text-slate-600"><span>VAT (20%)</span><span>{symbol}{totals.vat.toFixed(2)}</span></div>
                  <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1 mt-1"><span>Total inc-VAT</span><span>{symbol}{totals.total.toFixed(2)}</span></div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 p-4 border-t border-slate-200">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {parts && parts.length > 0 && (
            <Button onClick={handleImport} disabled={selectedCount === 0} className="bg-blue-600 hover:bg-blue-700 gap-2">
              <Plus className="h-4 w-4" />
              Add to Quote ({selectedCount} parts)
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}