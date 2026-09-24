/**
 * Helpers to resolve the actual supplier charge (cost price) for a product or
 * line item, shared across all cost-reporting reports.
 *
 * The Product entity stores multiple suppliers in a `suppliers` array, each
 * with its own `cost_price` and an `is_preferred` flag. The "actual supplier
 * charge" is the preferred supplier's cost price; if none is marked preferred,
 * the first supplier's cost is used. Only when no supplier entries exist do we
 * fall back to the product's generic `cost_price` field.
 */

/**
 * Returns the preferred supplier's cost price for a product, falling back to
 * the product's generic `cost_price` when no supplier entries exist.
 */
export function getPreferredSupplierCost(product) {
  if (!product) return 0;
  const suppliers = Array.isArray(product.suppliers) ? product.suppliers : [];
  if (suppliers.length > 0) {
    const preferred = suppliers.find(s => s && s.is_preferred);
    const chosen = preferred || suppliers[0];
    const cost = parseFloat(chosen?.cost_price);
    if (!isNaN(cost) && cost > 0) return cost;
  }
  const cost = parseFloat(product.cost_price);
  return !isNaN(cost) ? cost : 0;
}

/**
 * Returns the name of the preferred supplier for a product, falling back to the
 * product's `supplier` then `vendor` field.
 */
export function getPreferredSupplierName(product) {
  if (!product) return "—";
  const suppliers = Array.isArray(product.suppliers) ? product.suppliers : [];
  if (suppliers.length > 0) {
    const preferred = suppliers.find(s => s && s.is_preferred);
    const chosen = preferred || suppliers[0];
    if (chosen?.name) return chosen.name;
  }
  return product.supplier || product.vendor || "—";
}

/**
 * Resolves the actual unit cost price to charge for a line item.
 *
 * @param {object} item  - the invoice/schedule line item (may carry a cost_price snapshot)
 * @param {object} product - the matching Product record
 * @param {object} [opts]
 * @param {boolean} [opts.useLivePrice=false] - when true, always use the current
 *   product/preferred-supplier cost (for schedules with keep_prices_updated),
 *   ignoring any stale snapshot stored on the line item.
 * @returns {number} unit cost price
 */
export function resolveUnitCost(item, product, opts = {}) {
  const liveCost = getPreferredSupplierCost(product);
  if (opts.useLivePrice) return liveCost;
  const itemCost = parseFloat(item?.cost_price);
  if (!isNaN(itemCost) && itemCost > 0) return itemCost;
  return liveCost;
}