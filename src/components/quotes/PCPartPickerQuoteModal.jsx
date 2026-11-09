import { useState } from "react";
import { useVat } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { ShoppingCart, X, Loader2, Plus, CheckCircle, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNavigate } from "react-router-dom";

function extractDomain(url) {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.replace("www.", "");
    const aliases = { "amazon.co.uk": "Amazon UK", "amazon.com": "Amazon US", "ebay.co.uk": "eBay UK", "ebay.com": "eBay US", "scan.co.uk": "Scan", "ebuyer.com": "Ebuyer", "box.co.uk": "Box.co.uk", "overclockers.co.uk": "Overclockers", "cclonline.com": "CCL Online" };
    return aliases[host] || host;
  } catch { return null; }
}

export default function PCPartPickerQuoteModal({ clientId, ticketId, onClose, onCreated }) {
  // Supplier prices include VAT. When VAT registered it's reclaimable, so cost is ex-VAT;
  // when not, the VAT is a real cost and the full price is used.
  const vat = useVat();
  const k = 1 + (vat.on ? vat.rate : 0) / 100;
  const supplierCost = (incPrice) => Math.round(((parseFloat(incPrice) || 0) / (vat.on ? 1.2 : 1)) * 100) / 100;
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [mode, setMode] = useState("url"); // "url" | "paste"
  const [loading, setLoading] = useState(false);
  const [parts, setParts] = useState(null);
  const [markup, setMarkup] = useState(20);
  const [quoteTitle, setQuoteTitle] = useState("PC Build Quote");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const fetchParts = async () => {
    setLoading(true);
    setError("");
    setParts(null);
    const res = await base44.functions.invoke("parsePCPartPicker", {
      url: mode === "url" ? url.trim() : undefined,
      text: mode === "paste" ? pastedText.trim() : undefined,
    }).catch(e => ({ data: { error: e.message } }));
    if (res.data?.error) {
      setError(res.data.error);
    } else {
      const fetched = (res.data?.parts || []).map(p => ({ ...p, selected: true }));
      setParts(fetched);
    }
    setLoading(false);
  };

  const togglePart = (idx) => {
    setParts(prev => prev.map((p, i) => i === idx ? { ...p, selected: !p.selected } : p));
  };

  const applyMarkup = (costPrice) => {
    const mp = parseFloat(markup) || 0;
    return Math.round(costPrice * (1 + mp / 100) * 100) / 100;
  };

  // Ensure a Vendor record exists for each vendor name; create basic one if missing
  const ensureVendors = async (vendorNames) => {
    const allVendors = await base44.entities.Vendor.list().catch(() => []);
    for (const name of vendorNames) {
      if (!name || name === "Unspecified") continue;
      const exists = allVendors.some(v => v.name.toLowerCase() === name.toLowerCase());
      if (!exists) {
        // Derive website from known aliases
        const websiteMap = {
          "Amazon UK": "https://www.amazon.co.uk",
          "Amazon US": "https://www.amazon.com",
          "eBay UK": "https://www.ebay.co.uk",
          "eBay US": "https://www.ebay.com",
          "Scan": "https://www.scan.co.uk",
          "Ebuyer": "https://www.ebuyer.com",
          "Overclockers": "https://www.overclockers.co.uk",
          "CCL Online": "https://www.cclonline.com",
          "Box.co.uk": "https://www.box.co.uk",
          "Ingram Micro": "https://www.ingrammicro.com",
          "Tech Data": "https://www.techdata.com",
        };
        await base44.entities.Vendor.create({
          name,
          vendor_type: "Supplier",
          website: websiteMap[name] || "",
          notes: "Auto-created from PCPartPicker import",
        }).catch(() => {});
      }
    }
  };

  const createQuote = async () => {
    const selected = (parts || []).filter(p => p.selected);
    if (!selected.length) return;
    setCreating(true);

    // Map vendor names to their website base URLs for supplier_url fallback
    const vendorUrlMap = {
      "amazon uk": "https://www.amazon.co.uk", "amazon": "https://www.amazon.co.uk",
      "amazon us": "https://www.amazon.com",
      "ebay uk": "https://www.ebay.co.uk", "ebay": "https://www.ebay.co.uk",
      "scan": "https://www.scan.co.uk", "scan.co.uk": "https://www.scan.co.uk",
      "ebuyer": "https://www.ebuyer.com", "ebuyer.com": "https://www.ebuyer.com",
      "overclockers": "https://www.overclockers.co.uk", "overclockers.co.uk": "https://www.overclockers.co.uk",
      "ccl online": "https://www.cclonline.com", "ccl": "https://www.cclonline.com",
      "box": "https://www.box.co.uk", "box limited": "https://www.box.co.uk", "box.co.uk": "https://www.box.co.uk",
      "ingram micro": "https://www.ingrammicro.com",
      "tech data": "https://www.techdata.com",
    };

    const items = selected.map(p => {
      const costExVat = supplierCost(p.price);
      const sell = applyMarkup(costExVat);
      // Use vendor from parsed data to derive supplier_url if no direct url
      const vendorName = p.vendor || "";
      const supplierUrl = p.url || vendorUrlMap[vendorName.toLowerCase()] || "";
      return {
        id: crypto.randomUUID(),
        name: p.name || p.part || "Part",
        description: p.component || p.part_type || "",
        supplier_url: supplierUrl,
        vendor: vendorName,
        cost_price_ex_vat: costExVat,
        unit_price: sell,
        unit_price_inc_vat: Math.round(sell * k * 100) / 100,
        quantity: p.quantity || 1,
        total_price: sell,
        total_price_inc_vat: Math.round(sell * k * 100) / 100,
      };
    });

    // Ensure vendor records exist for all unique domains found in item URLs
    const vendorNames = [...new Set(items.map(i => extractDomain(i.supplier_url)).filter(Boolean))];
    await ensureVendors(vendorNames);

    const sectionTotal = items.reduce((s, i) => s + i.unit_price, 0);
    const q = await base44.entities.Quote.create({
      client_id: clientId,
      title: quoteTitle,
      status: "draft",
      quote_date: new Date().toISOString().split("T")[0],
      vat_rate: vat.on ? vat.rate : 0,
      custom_fields: { ticket_id: ticketId },
      sections: [{
        id: crypto.randomUUID(),
        title: "PC Components",
        category: "hardware",
        is_optional: false,
        layout: 1,
        section_total: sectionTotal,
        section_total_inc_vat: Math.round(sectionTotal * k * 100) / 100,
        items,
      }],
      subtotal: sectionTotal,
      vat_amount: Math.round(sectionTotal * (k - 1) * 100) / 100,
      total: Math.round(sectionTotal * k * 100) / 100,
    });

    setCreating(false);
    if (onCreated) onCreated(q);
    navigate(`/quote/${q.id}`);
  };

  const selectedParts = (parts || []).filter(p => p.selected);
  const subtotal = selectedParts.reduce((s, p) => {
    const costExVat = supplierCost(p.price);
    return s + applyMarkup(costExVat);
  }, 0);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl shadow-xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-orange-500" /> Import from PCPartPicker → Quote
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Quote Title</label>
            <Input value={quoteTitle} onChange={e => setQuoteTitle(e.target.value)} placeholder="PC Build Quote" />
          </div>

          {/* Mode toggle */}
          <div className="flex gap-2">
            <button onClick={() => setMode("url")}
              className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${mode === "url" ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-muted"}`}>
              URL Import
            </button>
            <button onClick={() => setMode("paste")}
              className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${mode === "paste" ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-muted"}`}>
              Paste Text
            </button>
          </div>

          {mode === "url" ? (
            <div className="flex gap-2">
              <Input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://pcpartpicker.com/list/..." className="flex-1" />
              <Button onClick={fetchParts} disabled={loading || !url.trim()} className="gap-1.5 flex-shrink-0">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Fetch"}
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={pastedText}
                onChange={e => setPastedText(e.target.value)}
                rows={5}
                placeholder="Paste PCPartPicker list text here..."
                className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none"
              />
              <Button onClick={fetchParts} disabled={loading || !pastedText.trim()} className="gap-1.5 w-full">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Parse Parts"}
              </Button>
            </div>
          )}

          {error && <p className="text-sm text-red-500 bg-red-50 dark:bg-red-900/20 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

          {parts !== null && (
            <>
              <div className="flex items-center gap-3">
                <label className="text-xs font-medium text-muted-foreground whitespace-nowrap">Markup %</label>
                <Input type="number" min={0} value={markup} onChange={e => setMarkup(e.target.value)} className="w-24 h-8 text-sm" />
                <span className="text-xs text-muted-foreground">Applied to all sell prices</span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-medium text-foreground">{parts.length} parts found</p>
                  <span className="text-xs text-muted-foreground">{selectedParts.length} selected · Subtotal: £{subtotal.toFixed(2)}</span>
                </div>
                {parts.map((p, idx) => {
                  const costExVat = supplierCost(p.price);
                  const sell = applyMarkup(costExVat);
                  return (
                    <div key={idx}
                      onClick={() => togglePart(idx)}
                      className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${p.selected ? "border-blue-300 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-700/40" : "border-border bg-muted/30 opacity-60"}`}>
                      {p.selected ? <CheckCircle className="h-4 w-4 text-blue-500 flex-shrink-0" /> : <div className="h-4 w-4 rounded-full border-2 border-border flex-shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{p.name || p.part}</p>
                        {p.part_type && <p className="text-xs text-muted-foreground">{p.part_type}</p>}
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-xs text-muted-foreground">Cost{vat.on ? " (ex VAT)" : ""}: £{costExVat.toFixed(2)}</p>
                        <p className="text-sm font-semibold text-foreground">Sell: £{sell.toFixed(2)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={createQuote}
            disabled={creating || !selectedParts.length}
            className="bg-blue-600 hover:bg-blue-700 gap-1.5"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {creating ? "Creating..." : `Create Quote (${selectedParts.length} parts)`}
          </Button>
        </div>
      </div>
    </div>
  );
}