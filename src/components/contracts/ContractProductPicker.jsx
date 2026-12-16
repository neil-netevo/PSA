import { useState } from "react";
import { useVat, lineRate } from "@/lib/vat";
import { Package, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ProductPickerModal from "@/components/shared/ProductPickerModal";
import { productPriceFor } from "@/lib/pricing";

/**
 * Contract line-items picker — same UX as the recurring schedule modal.
 * Props:
 *   lineItems: array of { description, qty, price, vat_rate, product_id }
 *   discountType: "none" | "percentage" | "fixed"
 *   discountValue: number
 *   onChange: ({ lineItems, discountType, discountValue, totals }) => void
 */
export default function ContractProductPicker({ lineItems = [], discountType = "none", discountValue = 0, onChange, client = null }) {
  const vatSetting = useVat();
  const [showPicker, setShowPicker] = useState(false);

  const emit = (items, dtype, dval) => {
    const totals = calcTotals(items, dtype, dval);
    onChange({ lineItems: items, discountType: dtype, discountValue: dval, totals });
  };

  const calcTotals = (items, dtype, dval) => {
    const subtotal = items.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
    const discountAmount =
      dtype === "percentage" ? subtotal * ((parseFloat(dval) || 0) / 100) :
      dtype === "fixed" ? (parseFloat(dval) || 0) : 0;
    const subtotalAfterDiscount = subtotal - discountAmount;
    const rawVat = items.reduce((s, i) => s + (i.price || 0) * (i.qty || 1) * lineRate(i.vat_rate, vatSetting) / 100, 0);
    const vat = subtotal > 0 ? rawVat * (subtotalAfterDiscount / subtotal) : 0;
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(discountAmount * 100) / 100,
      subtotal_after_discount: Math.round(subtotalAfterDiscount * 100) / 100,
      vat: Math.round(vat * 100) / 100,
      total: Math.round((subtotalAfterDiscount + vat) * 100) / 100,
    };
  };

  const handleAddProduct = (product) => {
    const newItem = {
      description: product.name,
      short_description: product.short_description || "",
      qty: 1,
      price: productPriceFor(product, client), // business price for Business / Both clients
      vat_rate: product.vat_rate ?? 20,
      product_id: product.id,
    };
    const updated = [...lineItems, newItem];
    emit(updated, discountType, discountValue);
    setShowPicker(false);
  };

  const updateQty = (idx, delta) => {
    const updated = lineItems.map((item, i) =>
      i === idx ? { ...item, qty: Math.max(1, (item.qty || 1) + delta) } : item
    );
    emit(updated, discountType, discountValue);
  };

  const setQty = (idx, val) => {
    const updated = lineItems.map((item, i) =>
      i === idx ? { ...item, qty: Math.max(1, parseInt(val) || 1) } : item
    );
    emit(updated, discountType, discountValue);
  };

  const removeItem = (idx) => {
    const updated = lineItems.filter((_, i) => i !== idx);
    emit(updated, discountType, discountValue);
  };

  const setDiscount = (dtype, dval) => {
    emit(lineItems, dtype, dval ?? discountValue);
  };

  const totals = calcTotals(lineItems, discountType, discountValue);

  return (
    <div className="space-y-2">
      {/* Add Product Button */}
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setShowPicker(true)} className="gap-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" /> Add Product
        </Button>
        <span className="text-xs text-slate-400">or select from categories</span>
      </div>

      {/* Line Items */}
      {lineItems.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border-b border-slate-200">
            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5 text-blue-500" />
              Line Items ({lineItems.length})
            </span>
            <span className="text-xs text-slate-500">Total: £{totals.total.toFixed(2)}{totals.discount > 0 ? " (after discount)" : ""}</span>
          </div>

          {/* Items */}
          <div className="divide-y divide-slate-100">
            {lineItems.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between px-3 py-2 text-xs group hover:bg-slate-50">
                <div className="flex-1 min-w-0 mr-2">
                  <p className="font-medium text-slate-800 truncate">{item.description}</p>
                  {item.short_description && <p className="text-slate-400 truncate">{item.short_description}</p>}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => updateQty(idx, -1)}
                      className="h-6 w-6 flex items-center justify-center rounded border border-slate-200 bg-white hover:bg-slate-100 text-xs"
                    >−</button>
                    <Input
                      type="number"
                      min={1}
                      value={item.qty || 1}
                      onChange={e => setQty(idx, e.target.value)}
                      className="h-6 w-12 text-xs text-center px-1"
                    />
                    <button
                      onClick={() => updateQty(idx, 1)}
                      className="h-6 w-6 flex items-center justify-center rounded border border-slate-200 bg-white hover:bg-slate-100 text-xs"
                    >+</button>
                  </div>
                  <span className="font-medium text-slate-800 w-16 text-right">
                    £{((item.price || 0) * (item.qty || 1)).toFixed(2)}
                  </span>
                  <button
                    onClick={() => removeItem(idx)}
                    className="text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Discount + Totals */}
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 w-20 flex-shrink-0">Discount</span>
              <select
                value={discountType}
                onChange={e => setDiscount(e.target.value, discountValue)}
                className="bg-white border border-slate-200 text-slate-700 text-xs rounded px-2 py-1"
              >
                <option value="none">None</option>
                <option value="percentage">% Percentage</option>
                <option value="fixed">£ Fixed Amount</option>
              </select>
              {discountType !== "none" && (
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountValue || ""}
                  onChange={e => setDiscount(discountType, parseFloat(e.target.value) || 0)}
                  placeholder={discountType === "percentage" ? "e.g. 10" : "e.g. 5.00"}
                  className="h-7 w-24 text-xs"
                />
              )}
              {discountType !== "none" && totals.discount > 0 && (
                <span className="text-xs text-red-500 ml-auto">−£{totals.discount.toFixed(2)}</span>
              )}
            </div>
            <div className="flex justify-end gap-4 text-xs text-slate-500">
              <span>Subtotal: £{totals.subtotal.toFixed(2)}</span>
              {totals.discount > 0 && <span className="text-red-500">Discount: −£{totals.discount.toFixed(2)}</span>}
              {vatSetting.on && <span>VAT: £{totals.vat.toFixed(2)}</span>}
              <span className="font-bold text-slate-800">Total: £{totals.total.toFixed(2)}</span>
            </div>
          </div>
        </div>
      )}

      {showPicker && (
        <ProductPickerModal onSelect={handleAddProduct} onClose={() => setShowPicker(false)} />
      )}
    </div>
  );
}