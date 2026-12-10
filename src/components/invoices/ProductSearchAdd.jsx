import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Plus, Package, List } from "lucide-react";
import { fetchAll } from "@/lib/fetchAll";
import { productPriceFor, isBusinessClient, hasBusinessPrice } from "@/lib/pricing";

// Products and categories are loaded once per page load and shared by every invoice form.
let cache = null;
export function loadCatalogue() {
  if (!cache) {
    cache = Promise.all([fetchAll("Product", "name"), fetchAll("ProductCategory", "name")])
      .catch((e) => { cache = null; throw e; });
  }
  return cache;
}

const norm = (s) => String(s || "").toLowerCase();

/**
 * One box to add invoice lines: type to search products (name, SKU, barcode, description),
 * optionally narrowed to a category, pick with the mouse or ↑ ↓ Enter. If nothing fits,
 * "Add … as a new line" adds what you typed as a manual line.
 */
export default function ProductSearchAdd({ onProduct, onManual, onBrowse, client = null }) {
  const [products, setProducts] = useState(null);
  const [cats, setCats] = useState([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    loadCatalogue().then(([p, c]) => { setProducts(p.filter((x) => x.is_active !== false)); setCats(c); }).catch(() => setProducts([]));
  }, []);
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // Categories as "Parent › Child" paths, in tree order.
  const catOptions = useMemo(() => {
    const kids = (pid) => cats.filter((c) => (c.parent_id || "") === pid).sort((a, b) => norm(a.name).localeCompare(norm(b.name)));
    const out = [];
    const walk = (pid, path, depth) => {
      if (depth > 5) return;
      for (const c of kids(pid)) { const p = [...path, c.name]; out.push({ id: c.id, label: p.join(" › ") }); walk(c.id, p, depth + 1); }
    };
    walk("", [], 0);
    return out;
  }, [cats]);

  const inCat = useMemo(() => {
    if (!cat) return null;
    const ids = new Set([cat]);
    let grew = true;
    while (grew) { grew = false; for (const c of cats) if (c.parent_id && ids.has(c.parent_id) && !ids.has(c.id)) { ids.add(c.id); grew = true; } }
    return ids;
  }, [cat, cats]);

  const results = useMemo(() => {
    if (!products) return [];
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length && !inCat) return [];
    const scored = [];
    for (const p of products) {
      if (inCat && !inCat.has(p.category_id)) continue;
      const name = norm(p.name);
      const hay = `${name} ${norm(p.sku)} ${norm(p.barcode)} ${norm(p.short_description)} ${norm(p.description)}`;
      if (!words.every((w) => hay.includes(w))) continue;
      let score = 0;
      if (words.length) {
        if (norm(p.sku) === norm(q).trim() || norm(p.barcode) === norm(q).trim()) score -= 100;
        if (name.startsWith(words[0])) score -= 20;
        score -= words.filter((w) => name.includes(w)).length * 5;
      }
      scored.push([score, p]);
    }
    scored.sort((a, b) => a[0] - b[0] || norm(a[1].name).localeCompare(norm(b[1].name)));
    return scored.slice(0, 40).map((x) => x[1]);
  }, [products, q, inCat]);

  const typed = q.trim();
  // When no product's name or code has all the words typed, offer "add as a new line" first,
  // so Enter adds what was typed rather than a product that only mentions it in its description.
  const words = norm(typed).split(/\s+/).filter(Boolean);
  const nameHit = results.some((p) => words.every((w) => `${norm(p.name)} ${norm(p.sku)} ${norm(p.barcode)}`.includes(w)));
  const manualOpt = typed ? [{ manual: typed }] : [];
  const options = nameHit || !typed ? [...results.map((p) => ({ p })), ...manualOpt] : [...manualOpt, ...results.map((p) => ({ p }))];

  const pick = (o) => {
    if (!o) return;
    if (o.p) onProduct(o.p); else onManual(o.manual);
    setQ(""); setHi(0); setOpen(!!cat);
    input.current?.focus();
  };

  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, options.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(options[hi]); }
    else if (e.key === "Escape") { setOpen(false); }
  };

  const showList = open && (typed || cat);

  return (
    <div ref={box} className="relative flex items-center gap-1.5 w-full sm:w-auto">
      <select value={cat} onChange={(e) => { setCat(e.target.value); setHi(0); setOpen(true); input.current?.focus(); }}
        title="Show the products in a category"
        className="h-7 max-w-[11rem] rounded-md bg-white border border-slate-300 text-slate-900 text-xs px-1.5">
        <option value="">All categories</option>
        {catOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      <div className="relative flex-1 sm:w-72">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          placeholder={products ? "Type to find a product, or a new item…" : "Loading products…"}
          className="w-full h-7 rounded-md bg-white border border-slate-300 text-slate-900 text-xs pl-7 pr-2 focus:outline-none focus:ring-1 focus:ring-blue-500" />
      </div>
      {onBrowse && (
        <button type="button" onClick={onBrowse} title="Browse all products" className="h-7 w-7 flex items-center justify-center rounded-md border border-slate-300 text-slate-500 hover:bg-slate-50">
          <List className="h-3.5 w-3.5" />
        </button>
      )}
      {showList && (
        <div className="absolute right-0 top-8 z-[70] w-full sm:w-[30rem] max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl text-slate-900">
          {results.length === 0 && products && (
            <p className="px-3 py-2 text-xs text-slate-500">{typed ? "No products match." : "No products in this category."}</p>
          )}
          {options.map((o, i) => (
            <button type="button" key={o.p ? o.p.id : "manual"} onMouseEnter={() => setHi(i)} onClick={() => pick(o)}
              className={`w-full text-left px-3 py-1.5 flex items-center gap-2 text-xs border-b border-slate-100 last:border-0 ${i === hi ? "bg-blue-50" : ""}`}>
              {o.p ? (
                <>
                  <Package className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block truncate font-medium">{o.p.name}</span>
                    {(o.p.sku || o.p.short_description) && <span className="block truncate text-[11px] text-slate-500">{[o.p.sku, o.p.short_description].filter(Boolean).join(" · ")}</span>}
                  </span>
                  {o.p.product_type !== "Service" && o.p.stock_quantity != null && <span className="text-[11px] text-slate-500 shrink-0">{o.p.stock_quantity} in stock</span>}
                  {isBusinessClient(client) && hasBusinessPrice(o.p) && <span className="text-[10px] font-semibold uppercase tracking-wide text-blue-700 bg-blue-100 rounded px-1 shrink-0">Business</span>}
                  <span className="text-green-700 font-medium shrink-0">£{productPriceFor(o.p, client).toFixed(2)}</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  <span className="flex-1 truncate">Add <strong>"{o.manual}"</strong> as a new line</span>
                  <span className="text-[11px] text-slate-400 shrink-0">enter the price on the line</span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
