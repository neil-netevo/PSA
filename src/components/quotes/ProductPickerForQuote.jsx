import { useState, useEffect } from "react";
import { productPriceFor, isBusinessClient, hasBusinessPrice } from "@/lib/pricing";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Search, Package, Link as LinkIcon, Loader2, CheckCircle2, X, Plus, ShoppingCart, PenLine, CheckCircle } from "lucide-react";
import ProductFormModal from "@/components/products/ProductFormModal";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const newId = () => `i${Math.random().toString(36).slice(2, 10)}`;
const marginOf = (cost, sell) => (sell > 0 && cost > 0 ? r2(((sell - cost) / sell) * 100) : 0);

/** A quote line from cost / sell / qty. VAT figures are filled in by recalcTotals when saved. */
export function makeQuoteItem({ name, description = "", cost = 0, sell = 0, qty = 1, ...rest }) {
  const unit = r2(sell);
  const q = Math.max(1, Number(qty) || 1);
  return {
    id: newId(), name: name || "Item", description, tech_specs: "", why_needed: "",
    image_url: "", supplier_url: "", vendor: "",
    ...rest,
    cost_price_ex_vat: r2(cost),
    unit_price: unit,
    quantity: q,
    total_price: r2(unit * q),
    margin_percent: marginOf(Number(cost), unit),
  };
}

const vendorFromUrl = (url) => {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const names = { "amazon.co.uk": "Amazon UK", "ebay.co.uk": "eBay UK", "scan.co.uk": "Scan", "ebuyer.com": "Ebuyer", "box.co.uk": "Box", "overclockers.co.uk": "Overclockers", "cclonline.com": "CCL Online", "currys.co.uk": "Currys", "argos.co.uk": "Argos", "novatech.co.uk": "Novatech", "dell.com": "Dell", "lenovo.com": "Lenovo", "hp.com": "HP" };
    return names[host] || host;
  } catch { return ""; }
};

const TABS = [
  { id: "db", label: "PSA products", icon: Package },
  { id: "url", label: "Supplier link", icon: LinkIcon },
  { id: "pcpp", label: "PCPartPicker", icon: ShoppingCart },
  { id: "custom", label: "Custom item", icon: PenLine },
];

export default function ProductPickerForQuote({ onAdd, onClose, vat = { on: false, rate: 0 }, rate = 0, defaultMarkup = 20, initialTab = "db", clientId = null }) {
  // Business and Both clients get a product's business price, when it has one.
  const [client, setClient] = useState(null);
  useEffect(() => {
    if (!clientId) return;
    base44.entities.Client.get(clientId).then(setClient).catch(() => {});
  }, [clientId]);
  const k = 1 + (vat.on ? rate : 0) / 100;
  const [tab, setTab] = useState(initialTab);
  const [addedCount, setAddedCount] = useState(0);
  const add = (items) => { const list = Array.isArray(items) ? items : [items]; onAdd(list); setAddedCount((n) => n + list.length); };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Package className="w-4 h-4 text-primary" /> Add items to this section
            {addedCount > 0 && <span className="text-xs font-normal text-green-600 ml-2">{addedCount} added</span>}
          </DialogTitle>
        </DialogHeader>

        <div className="flex shrink-0 border-b border-border overflow-x-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setTab(id)}
              className={`px-4 py-2 text-sm font-medium border-b-2 whitespace-nowrap flex items-center gap-1.5 transition-colors ${tab === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
          {tab === "db" && <ProductsTab k={k} vat={vat} onAdd={add} client={client} />}
          {tab === "url" && <SupplierTab k={k} vat={vat} defaultMarkup={defaultMarkup} onAdd={add} />}
          {tab === "pcpp" && <PcppTab k={k} vat={vat} defaultMarkup={defaultMarkup} onAdd={add} />}
          {tab === "custom" && <ItemForm key="custom" k={k} vat={vat} defaultMarkup={defaultMarkup} onAdd={add} />}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 pt-2 border-t border-border mt-2">
          <p className="text-xs text-muted-foreground">After adding, use <strong>Edit</strong> on any item to change its details, picture or price.</p>
          <Button variant="outline" onClick={onClose} className="gap-2 shrink-0"><X className="w-4 h-4" /> Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ── PSA products ─────────────────────────────────────────────────────────────── */
function ProductsTab({ k, vat, onAdd, client }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [added, setAdded] = useState(new Set());
  const [inline, setInline] = useState(null); // { productId, qty, price, name }
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    Promise.all([base44.entities.Product.list("name", 5000), base44.entities.ProductCategory.list()])
      .then(([p, c]) => { setProducts(p.filter((x) => x.is_active !== false)); setCategories(c); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const costOf = (p) => Number(p.cost_price || p.buy_price || 0);
  const q = search.trim().toLowerCase();
  const matches = q
    ? products.filter((p) => [p.name, p.short_description, p.sku, p.vendor, p.supplier].some((v) => String(v || "").toLowerCase().includes(q)))
    : products;
  const filtered = matches.slice(0, 200);

  const addProduct = (p, qty, price, name) => {
    onAdd(makeQuoteItem({
      product_id: p.id,
      name: name || p.name,
      description: p.short_description || p.description || "",
      tech_specs: p.specs || "",
      image_url: p.photo_url || p.image_url || "",
      supplier_url: (p.suppliers || []).find((s) => s.url)?.url || "",
      vendor: p.vendor || p.supplier || "",
      cost: costOf(p), sell: Number(price), qty,
    }));
    setAdded((s) => new Set([...s, p.id]));
    setInline(null);
  };

  const onCreated = async () => {
    const [latest] = await base44.entities.Product.list("-created_date", 1).catch(() => []);
    setShowCreate(false);
    if (latest) {
      setProducts((ps) => [latest, ...ps.filter((x) => x.id !== latest.id)]);
      setSearch(latest.name || "");
      setInline({ productId: latest.id, qty: 1, price: productPriceFor(latest, client), name: latest.name });
    }
  };

  const open = (p) => setInline({ productId: p.id, qty: 1, price: productPriceFor(p, client), name: p.name });

  return (
    <div className="flex flex-col flex-1 min-h-0 pt-3">
      <div className="flex shrink-0 gap-2 mb-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search name, SKU, supplier…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" autoFocus />
        </div>
        <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => setShowCreate(true)}>
          <Plus className="w-3.5 h-3.5" /> New product
        </Button>
      </div>
      {loading ? (
        <div className="flex items-center justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : (
        <div className="overflow-y-auto flex-1 space-y-1.5 pr-1">
          {filtered.length === 0 && <p className="text-center text-sm text-muted-foreground py-8">No products found. Try the Supplier link or Custom item tab.</p>}
          {filtered.map((p) => {
            const isOpen = inline?.productId === p.id;
            const cost = costOf(p);
            return (
              <div key={p.id} className={`border rounded-lg ${isOpen ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"}`}>
                <div className="flex items-center gap-3 p-2.5 cursor-pointer" onClick={() => !isOpen && open(p)}>
                  {(p.photo_url || p.image_url) ? (
                    <img src={p.photo_url || p.image_url} alt="" className="w-10 h-10 object-contain rounded border border-border flex-shrink-0 bg-white" onError={(e) => (e.target.style.display = "none")} />
                  ) : (
                    <div className="w-10 h-10 bg-muted rounded border border-border flex items-center justify-center flex-shrink-0"><Package className="w-5 h-5 text-muted-foreground/40" /></div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{p.name}</p>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                      {p.sku && <span>SKU: {p.sku}</span>}
                      {productPriceFor(p, client) > 0 && <span className="text-green-600 font-medium">£{productPriceFor(p, client).toFixed(2)}{isBusinessClient(client) && hasBusinessPrice(p) && <span className="ml-1 text-[10px] uppercase text-blue-700">business</span>}</span>}
                      {cost > 0 && <span className="text-amber-600">Cost £{cost.toFixed(2)}</span>}
                      {p.maintain_stock !== false && p.stock_quantity != null && <span>{p.stock_quantity > 0 ? `${p.stock_quantity} in stock` : "None in stock"}</span>}
                    </div>
                  </div>
                  {isOpen ? (
                    <button onClick={(e) => { e.stopPropagation(); setInline(null); }} className="text-muted-foreground hover:text-foreground p-1"><X className="w-4 h-4" /></button>
                  ) : added.has(p.id) ? (
                    <span className="text-xs text-green-600 flex items-center gap-1 shrink-0"><CheckCircle2 className="w-3.5 h-3.5" /> Added · add again</span>
                  ) : (
                    <Button size="sm" className="shrink-0">+ Add</Button>
                  )}
                </div>
                {isOpen && (
                  <div className="px-3 pb-3 pt-2 border-t border-primary/20 grid grid-cols-2 sm:grid-cols-[1fr_5rem_7rem_auto] gap-2 items-end">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="text-xs text-muted-foreground block mb-1">Name on quote</label>
                      <Input value={inline.name} onChange={(e) => setInline((a) => ({ ...a, name: e.target.value }))} className="h-8 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Qty</label>
                      <Input type="number" min={1} value={inline.qty} onChange={(e) => setInline((a) => ({ ...a, qty: e.target.value }))} className="h-8 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground block mb-1">Sell £{vat.on ? " ex VAT" : ""}</label>
                      <Input type="number" step="0.01" min={0} value={inline.price} onChange={(e) => setInline((a) => ({ ...a, price: e.target.value }))} className="h-8 text-sm" />
                    </div>
                    <Button size="sm" className="bg-green-600 hover:bg-green-700 gap-1.5 col-span-2 sm:col-span-1"
                      onClick={() => addProduct(p, inline.qty, inline.price, inline.name)}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Add £{r2(Number(inline.price || 0) * (Number(inline.qty) || 1) * k).toFixed(2)}
                    </Button>
                    {cost > 0 && Number(inline.price) > 0 && (
                      <p className="col-span-full text-xs text-muted-foreground">Margin {marginOf(cost, Number(inline.price))}% on cost £{cost.toFixed(2)}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {matches.length > filtered.length && <p className="text-center text-xs text-muted-foreground py-2">Showing 200 of {matches.length}. Search to narrow it down.</p>}
        </div>
      )}
      {showCreate && <ProductFormModal product={null} categories={categories} onClose={() => setShowCreate(false)} onSave={onCreated} />}
    </div>
  );
}

/* ── Editable item form (supplier link + custom) ───────────────────────────────── */
function ItemForm({ k, vat, defaultMarkup, onAdd, initial = {}, fromSupplier = false }) {
  const blank = (init) => {
    const cost = init.cost ?? "";
    return {
      name: init.name || "", description: init.description || "", supplier_url: init.supplier_url || "",
      vendor: init.vendor || "", image_url: init.image_url || "", qty: 1,
      cost: cost === "" ? "" : String(cost), markup: String(defaultMarkup),
      sell: cost === "" ? "" : String(r2(Number(cost) * (1 + defaultMarkup / 100))),
      save_product: false,
    };
  };
  const [f, setF] = useState(() => blank(initial));
  const [saving, setSaving] = useState(false);
  const set = (field, v) => setF((s) => ({ ...s, [field]: v }));
  const setCost = (v) => setF((s) => ({ ...s, cost: v, sell: v === "" ? s.sell : String(r2(Number(v) * (1 + (Number(s.markup) || 0) / 100))) }));
  const setMarkup = (v) => setF((s) => ({ ...s, markup: v, sell: s.cost === "" ? s.sell : String(r2(Number(s.cost) * (1 + (Number(v) || 0) / 100))) }));
  const setSell = (v) => setF((s) => ({ ...s, sell: v, markup: Number(s.cost) > 0 && v !== "" ? String(r2((Number(v) / Number(s.cost) - 1) * 100)) : s.markup }));

  const cost = Number(f.cost) || 0;
  const sell = Number(f.sell) || 0;
  const qty = Math.max(1, Number(f.qty) || 1);

  const submit = async () => {
    if (!f.name.trim()) return;
    setSaving(true);
    const vendor = f.vendor || vendorFromUrl(f.supplier_url);
    let product_id;
    if (f.save_product) {
      const p = await base44.entities.Product.create({
        name: f.name.trim(), short_description: f.description, cost_price: cost, sell_price: sell,
        margin_percent: marginOf(cost, sell), product_type: "Physical", maintain_stock: false,
        ...(f.image_url ? { photo_url: f.image_url } : {}),
        ...(vendor ? { vendor } : {}),
        ...(f.supplier_url || vendor ? { suppliers: [{ name: vendor, url: f.supplier_url, cost_price: cost, is_preferred: true }] } : {}),
      }).catch(() => null);
      product_id = p?.id;
    }
    onAdd(makeQuoteItem({
      name: f.name.trim(), description: f.description, image_url: f.image_url, supplier_url: f.supplier_url,
      vendor, cost, sell, qty, ...(product_id ? { product_id } : {}),
    }));
    setSaving(false);
    setF(blank({}));
  };

  return (
    <div className="space-y-3 pt-3">
      <div className="flex gap-3">
        {f.image_url ? <img src={f.image_url} alt="" className="w-20 h-20 object-contain rounded border border-border bg-white flex-shrink-0" onError={(e) => (e.target.style.display = "none")} /> : null}
        <div className="flex-1 space-y-2">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Name *</label>
            <Input autoComplete="off" data-1p-ignore data-lpignore="true" data-bwignore="true" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Samsung 990 EVO 1TB NVMe SSD" autoFocus={!fromSupplier} />
          </div>
          <div>
            <label className="text-xs text-muted-foreground block mb-1">Description (the customer sees this)</label>
            <Textarea value={f.description} onChange={(e) => set("description", e.target.value)} className="min-h-[56px] text-sm" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-muted-foreground block mb-1">Supplier link</label>
          <Input value={f.supplier_url} onChange={(e) => set("supplier_url", e.target.value)} placeholder="https://…" className="text-sm" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground block mb-1">Supplier name</label>
          <Input autoComplete="off" data-1p-ignore data-lpignore="true" data-bwignore="true" value={f.vendor} onChange={(e) => set("vendor", e.target.value)} placeholder={vendorFromUrl(f.supplier_url) || "e.g. Scan"} className="text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label className="text-xs text-muted-foreground block mb-1">Picture link</label>
          <Input value={f.image_url} onChange={(e) => set("image_url", e.target.value)} placeholder="https://…/image.jpg" className="text-sm" />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
        <div>
          <label className="text-xs text-muted-foreground block mb-1">Qty</label>
          <Input type="number" min={1} value={f.qty} onChange={(e) => set("qty", e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-amber-600 block mb-1">Cost £{vat.on ? " ex VAT" : ""}</label>
          <Input type="number" step="0.01" min={0} value={f.cost} onChange={(e) => setCost(e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-muted-foreground block mb-1">Markup %</label>
          <Input type="number" step="1" value={f.markup} onChange={(e) => setMarkup(e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-blue-600 block mb-1">Sell £{vat.on ? " ex VAT" : ""}</label>
          <Input type="number" step="0.01" min={0} value={f.sell} onChange={(e) => setSell(e.target.value)} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={f.save_product} onChange={(e) => set("save_product", e.target.checked)} className="h-4 w-4 accent-primary" />
          Also save to PSA products
        </label>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            {cost > 0 && sell > 0 && <>Margin {marginOf(cost, sell)}% · </>}
            Line total{vat.on ? " inc VAT" : ""}: <strong className="text-foreground">£{r2(sell * qty * k).toFixed(2)}</strong>
          </span>
          <Button onClick={submit} disabled={!f.name.trim() || saving} className="gap-1.5">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add to quote
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ── Supplier link: read the page, then edit before adding ─────────────────────── */
function SupplierTab({ k, vat, defaultMarkup, onAdd }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fetched, setFetched] = useState(null);
  const [incVat, setIncVat] = useState(true);
  const [n, setN] = useState(0);
  const [done, setDone] = useState("");

  const fetchIt = async () => {
    const u = url.trim();
    if (!u) return;
    setBusy(true); setErr(""); setFetched(null); setDone("");
    try {
      const res = await base44.functions.invoke("scrapeProductUrl", { url: u });
      const d = res?.data?.data || {};
      if (!d.product_name && !d.cost_price) throw new Error("No product details found on that page");
      const price = Number(d.cost_price) || 0;
      const cost = vat.on && incVat ? r2(price / 1.2) : price;
      setFetched({ name: d.product_name || "", description: d.description || "", image_url: d.photo_url || "", supplier_url: u, vendor: d.seller || vendorFromUrl(u), cost: price ? cost : "" });
    } catch (e) {
      setErr(`${e?.response?.data?.error || e.message || "Could not read that page"}. Fill the details in below instead.`);
      setFetched({ supplier_url: u, vendor: vendorFromUrl(u) });
    }
    setN((x) => x + 1);
    setBusy(false);
  };

  return (
    <div className="pt-3 space-y-2">
      <p className="text-sm text-muted-foreground">Paste a product page from any supplier (Scan, Amazon, Ebuyer, Dell…). The name, price and picture are read from the page, then you can change anything before adding.</p>
      <div className="flex gap-2">
        <Input placeholder="https://www.scan.co.uk/products/…" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && fetchIt()} className="flex-1" autoFocus />
        <Button onClick={fetchIt} disabled={!url.trim() || busy} className="gap-1.5 shrink-0">
          {busy ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Reading…</> : "Fetch details"}
        </Button>
      </div>
      {vat.on && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
          <input type="checkbox" checked={incVat} onChange={(e) => setIncVat(e.target.checked)} className="h-3.5 w-3.5" /> Website prices include VAT (take it off for the cost)
        </label>
      )}
      {err && <p className="text-xs text-amber-600">{err}</p>}
      {done && <p className="text-sm text-green-600 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Added “{done}”. Paste another link to add more.</p>}
      {fetched && <ItemForm key={n} k={k} vat={vat} defaultMarkup={defaultMarkup} initial={fetched} fromSupplier
        onAdd={(item) => { onAdd(item); setDone(item.name); setFetched(null); setUrl(""); setErr(""); }} />}
    </div>
  );
}

/* ── PCPartPicker list → items ─────────────────────────────────────────────────── */
function PcppTab({ k, vat, defaultMarkup, onAdd }) {
  const [mode, setMode] = useState("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [parts, setParts] = useState(null);
  const [markup, setMarkup] = useState(defaultMarkup);
  const [done, setDone] = useState(0);

  // Retail prices include VAT: reclaimable when VAT registered, otherwise part of the cost.
  const costOf = (p) => r2((parseFloat(p.price) || 0) / (vat.on ? 1.2 : 1));
  const sellOf = (p) => (p.sell !== undefined && p.sell !== "" ? Number(p.sell) : r2(costOf(p) * (1 + (Number(markup) || 0) / 100)));

  const parse = async () => {
    setBusy(true); setErr(""); setParts(null); setDone(0);
    const res = await base44.functions.invoke("parsePCPartPicker", mode === "url" ? { url: url.trim() } : { text: text.trim() })
      .catch((e) => ({ data: { error: e?.response?.data?.error || e.message } }));
    if (res.data?.error) setErr(res.data.error);
    else if (!(res.data?.parts || []).length) setErr("No parts found in that list.");
    else setParts(res.data.parts.map((p) => ({ ...p, name: p.name || p.part || "Part", selected: true, sell: undefined })));
    setBusy(false);
  };

  const upd = (i, patch) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const chosen = (parts || []).filter((p) => p.selected);
  const total = chosen.reduce((s, p) => s + sellOf(p) * (p.quantity || 1), 0);

  const addAll = () => {
    onAdd(chosen.map((p) => makeQuoteItem({
      name: p.name, description: p.component || p.part_type || "", supplier_url: p.url || "", vendor: p.vendor || "",
      cost: costOf(p), sell: sellOf(p), qty: p.quantity || 1,
    })));
    setDone(chosen.length);
    setParts(null);
  };

  return (
    <div className="pt-3 space-y-3">
      <div className="flex gap-2">
        {[["url", "List link"], ["paste", "Paste list text"]].map(([m, l]) => (
          <button key={m} onClick={() => setMode(m)} className={`flex-1 py-1.5 rounded-lg border text-sm font-medium ${mode === m ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-muted"}`}>{l}</button>
        ))}
      </div>
      {mode === "url" ? (
        <div className="flex gap-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://uk.pcpartpicker.com/list/…" className="flex-1" onKeyDown={(e) => e.key === "Enter" && url.trim() && parse()} />
          <Button onClick={parse} disabled={busy || !url.trim()} className="shrink-0">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Fetch parts"}</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="On PCPartPicker choose Markup → Text, copy it and paste it here" className="text-sm" />
          <Button onClick={parse} disabled={busy || !text.trim()} className="w-full">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Read parts"}</Button>
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      {done > 0 && <p className="text-sm text-green-600 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> {done} parts added to this section.</p>}

      {parts && (
        <>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="text-xs text-muted-foreground">Markup %</label>
            <Input type="number" value={markup} onChange={(e) => setMarkup(e.target.value)} className="w-20 h-8 text-sm" />
            <span className="text-xs text-muted-foreground">{parts.length} parts · {chosen.length} ticked · £{r2(total * k).toFixed(2)}{vat.on ? " inc VAT" : ""}</span>
          </div>
          <div className="space-y-1.5">
            {parts.map((p, i) => (
              <div key={i} className={`flex items-center gap-2 p-2 rounded-lg border ${p.selected ? "border-primary/40 bg-primary/5" : "border-border opacity-60"}`}>
                <button onClick={() => upd(i, { selected: !p.selected })} className="shrink-0" title={p.selected ? "Leave out" : "Include"}>
                  {p.selected ? <CheckCircle className="h-4 w-4 text-primary" /> : <div className="h-4 w-4 rounded-full border-2 border-border" />}
                </button>
                <div className="flex-1 min-w-0">
                  <Input value={p.name} onChange={(e) => upd(i, { name: e.target.value })} className="h-7 text-sm" />
                  <p className="text-[11px] text-muted-foreground mt-0.5">{[p.component || p.part_type, p.vendor, `cost £${costOf(p).toFixed(2)}`, (p.quantity || 1) > 1 ? `×${p.quantity}` : ""].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="w-24 shrink-0">
                  <label className="text-[10px] text-muted-foreground">Sell £ each</label>
                  <Input type="number" step="0.01" value={p.sell ?? sellOf(p)} onChange={(e) => upd(i, { sell: e.target.value })} className="h-7 text-sm" />
                </div>
              </div>
            ))}
          </div>
          <Button onClick={addAll} disabled={!chosen.length} className="w-full gap-1.5"><Plus className="h-4 w-4" /> Add {chosen.length} parts to this section</Button>
        </>
      )}
    </div>
  );
}
