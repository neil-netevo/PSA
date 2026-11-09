import { useState, useEffect } from "react";
import { vatFor } from "@/lib/vat";
import { createPortal } from "react-dom";
import { base44 } from "@/api/base44Client";
import { X, Package, Globe, ExternalLink, Phone, Mail, User, FileText, Building2, Tag, MapPin } from "lucide-react";
import VendorPopup from "@/components/vendors/VendorPopup";

export default function ProductDetailPopup({ product: initialProduct, productId, productName, onClose }) {
  const [product, setProduct] = useState(initialProduct || null);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(!initialProduct);
  const [vendorPopup, setVendorPopup] = useState(null);

  useEffect(() => {
    if (initialProduct) {
      // If product passed directly, just load vendors
      base44.entities.Vendor.list().then(vs => {
        setVendors(vs);
        setLoading(false);
      }).catch(() => setLoading(false));
    } else {
      // Otherwise fetch by ID or name
      Promise.all([
        productId ? base44.entities.Product.filter({ id: productId }).then(r => r[0] || null) : Promise.resolve(null),
        base44.entities.Vendor.list()
      ]).then(([prod, vs]) => {
        setProduct(prod);
        setVendors(vs);
        setLoading(false);
      }).catch(() => setLoading(false));
    }
  }, [productId, initialProduct]);

  const findVendor = (name) => vendors.find(v => v.name === name);

  const row = (label, value) => value ? (
    <div className="flex gap-2 text-sm">
      <span className="text-muted-foreground w-28 flex-shrink-0">{label}</span>
      <span className="text-foreground font-medium">{value}</span>
    </div>
  ) : null;

  const popup = (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[70] p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-2xl flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {product?.photo_url
              ? <img src={product.photo_url} className="w-10 h-10 rounded-lg object-cover flex-shrink-0" alt="" />
              : <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0"><Package className="h-5 w-5 text-muted-foreground" /></div>}
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-foreground truncate">{product?.name || productName || "Product"}</h2>
              {product?.sku && <p className="text-xs text-muted-foreground">SKU: {product.sku}</p>}
            </div>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1 flex-shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading && <p className="text-sm text-muted-foreground text-center py-6">Loading...</p>}

          {!loading && !product && (
            <p className="text-sm text-muted-foreground text-center py-6">Product details not found in catalogue.</p>
          )}

          {!loading && product && (
            <>
              {/* Pricing */}
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Pricing</p>
                <div className="space-y-1.5">
                  {row("Sell Price", product.sell_price != null ? `£${Number(product.sell_price).toFixed(2)}` : null)}
                  {row("Cost Price", product.cost_price != null ? `£${Number(product.cost_price).toFixed(2)}` : null)}
                  {row("Margin", product.margin_percent != null ? `${product.margin_percent}%` : null)}
                  {vatFor().on && row("VAT Rate", product.vat_rate != null ? `${product.vat_rate}%` : null)}
                </div>
              </div>

              {/* Details */}
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Details</p>
                <div className="space-y-1.5">
                  {row("Type", product.product_type)}
                  {row("Condition", product.condition)}
                  {row("Barcode", product.barcode)}
                  {row("Stock", product.maintain_stock ? String(product.stock_quantity ?? 0) : "Not tracked")}
                  {row("Location", product.location)}
                  {row("Warranty", product.warranty)}
                </div>
              </div>

              {/* Description */}
              {(product.description || product.short_description) && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Description</p>
                  {product.short_description && <p className="text-sm text-foreground">{product.short_description}</p>}
                  {product.description && (
                    <div className="text-sm text-muted-foreground mt-1" dangerouslySetInnerHTML={{ __html: product.description }} />
                  )}
                </div>
              )}

              {/* Links */}
              {product.pdf && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Resources</p>
                  <a href={product.pdf} target="_blank" rel="noreferrer"
                    className="inline-flex items-center gap-2 text-sm text-blue-600 hover:underline">
                    <FileText className="h-3.5 w-3.5" /> View Datasheet / PDF
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              {/* Vendor & Supplier */}
              {(product.vendor || product.supplier) && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Vendor & Supplier</p>
                  <div className="space-y-2">
                    {product.vendor && (
                      <div className="flex items-center justify-between bg-muted/50 border border-border rounded-lg px-3 py-2">
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <p className="text-xs text-muted-foreground">Vendor</p>
                            <p className="text-sm font-medium text-foreground">{product.vendor}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {findVendor(product.vendor)?.website && (
                            <a href={findVendor(product.vendor).website.startsWith("http") ? findVendor(product.vendor).website : `https://${findVendor(product.vendor).website}`}
                              target="_blank" rel="noreferrer"
                              className="p-1.5 rounded-md hover:bg-accent text-blue-600" title="Open website">
                              <Globe className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {findVendor(product.vendor)?.phone && (
                            <a href={`tel:${findVendor(product.vendor).phone}`}
                              className="p-1.5 rounded-md hover:bg-accent text-foreground" title={findVendor(product.vendor).phone}>
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {findVendor(product.vendor) && (
                            <button onClick={() => setVendorPopup(findVendor(product.vendor))}
                              className="px-2 py-1 text-xs rounded-md bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 transition-colors">
                              Details
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {product.supplier && (
                      <div className="flex items-center justify-between bg-muted/50 border border-border rounded-lg px-3 py-2">
                        <div className="flex items-center gap-2">
                          <Tag className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <p className="text-xs text-muted-foreground">Supplier</p>
                            <p className="text-sm font-medium text-foreground">{product.supplier}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {findVendor(product.supplier)?.website && (
                            <a href={findVendor(product.supplier).website.startsWith("http") ? findVendor(product.supplier).website : `https://${findVendor(product.supplier).website}`}
                              target="_blank" rel="noreferrer"
                              className="p-1.5 rounded-md hover:bg-accent text-blue-600" title="Open website">
                              <Globe className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {findVendor(product.supplier)?.phone && (
                            <a href={`tel:${findVendor(product.supplier).phone}`}
                              className="p-1.5 rounded-md hover:bg-accent text-foreground" title={findVendor(product.supplier).phone}>
                              <Phone className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {findVendor(product.supplier) && (
                            <button onClick={() => setVendorPopup(findVendor(product.supplier))}
                              className="px-2 py-1 text-xs rounded-md bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 transition-colors">
                              Details
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {vendorPopup && <VendorPopup vendor={vendorPopup} onClose={() => setVendorPopup(null)} />}
    </div>
  );

  return createPortal(popup, document.body);
}