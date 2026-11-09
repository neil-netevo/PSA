import { useState, useEffect } from "react";
import { vatFor, supplierCost } from "@/lib/vat";
import { base44 } from "@/api/base44Client";
import { Search, X, Package, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function TargetProductPicker({ onSelect, onClose, margin = 0 }) {
  const [allProducts, setAllProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cacheEmpty, setCacheEmpty] = useState(false);

  useEffect(() => {
    base44.entities.TargetProduct.list('-updated_date', 5000).then(p => {
      setAllProducts(p);
      setCacheEmpty(p.length === 0);
      setLoading(false);
    });
  }, []);

  const filtered = search.trim().length < 2 ? [] : allProducts.filter(p => {
    const q = search.toLowerCase();
    return p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q) || p.barcode?.includes(q) || p.vendor?.toLowerCase().includes(q);
  }).slice(0, 50);

  const handleRefresh = async () => {
    setRefreshing(true);
    await base44.functions.invoke('refreshTargetCache', {});
    const p = await base44.entities.TargetProduct.list('-updated_date', 5000);
    setAllProducts(p);
    setCacheEmpty(p.length === 0);
    setRefreshing(false);
  };

  const handleSelect = (p) => {
    // Supplier prices are ex-VAT; when not VAT registered the VAT is part of the cost.
    const vat = vatFor();
    const rate = p.vat_rate ?? 20;
    const cost = supplierCost(p.cost_price || 0, rate, vat);
    const sell = margin > 0
      ? parseFloat((cost * (1 + margin / 100)).toFixed(2))
      : supplierCost(p.sell_price || 0, rate, vat);
    onSelect({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      product_id: p.manufacturer_code,
      vendor: p.vendor,
      supplier: 'Target Components',
      cost_price: cost,
      sell_price: sell,
      margin_percent: margin,
      sub_category: p.sub_category,
      description: p.description,
      long_description: p.long_description,
      photo_url: p.photo_url,
      stock_quantity: p.stock_quantity || 0,
      vat_rate: rate,
      prices_include_vat: !vat.on,
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[80vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="text-base font-semibold text-foreground">Search Target Components Catalog</h3>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>

        <div className="p-3 border-b border-border">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              autoFocus
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, SKU, barcode or brand..."
              className="pl-9"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">Loading catalog...</div>
          ) : cacheEmpty ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center px-6">
              <Package className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">Catalog not loaded yet</p>
              <p className="text-xs text-muted-foreground">Click refresh to download the latest Target Components catalog via FTP.</p>
              <Button onClick={handleRefresh} disabled={refreshing} className="gap-2 mt-1">
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Downloading...' : 'Download Catalog'}
              </Button>
            </div>
          ) : search.trim().length < 2 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground text-sm gap-1">
              <Search className="h-8 w-8 mb-2 opacity-30" />
              <p>{allProducts.length.toLocaleString()} products available</p>
              <p className="text-xs">Type at least 2 characters to search</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">No products found for "{search}"</div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map(p => (
                <button
                  key={p.id}
                  onClick={() => handleSelect(p)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
                >
                  {p.photo_url
                    ? <img src={p.photo_url} className="w-10 h-10 object-contain rounded border border-border bg-white flex-shrink-0" alt="" />
                    : <div className="w-10 h-10 rounded border border-border bg-muted flex items-center justify-center flex-shrink-0"><Package className="h-4 w-4 text-muted-foreground" /></div>
                  }
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.sku} {p.vendor ? `· ${p.vendor}` : ''} {p.sub_category ? `· ${p.sub_category}` : ''}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-medium text-green-600">£{(p.cost_price || 0).toFixed(2)} cost</p>
                    <p className="text-xs text-muted-foreground">Stock: {p.stock_quantity || 0}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-border flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={handleRefresh} disabled={refreshing} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh catalog'}
          </Button>
          <span className="text-xs text-muted-foreground">Auto-updates nightly at midnight</span>
        </div>
      </div>
    </div>
  );
}