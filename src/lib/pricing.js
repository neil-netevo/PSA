// Business pricing (mirrors base44/shared/pricing.ts): a product's optional business_sell_price
// is used for clients whose category is Business or Both; otherwise sell_price.
// Both prices are on the same VAT basis, so treat the result exactly like sell_price.

export const isBusinessClient = (c) => c?.client_category === "Business" || c?.client_category === "Both";

export const hasBusinessPrice = (p) => Number(p?.business_sell_price) > 0;

export function productPriceFor(p, client) {
  if (isBusinessClient(client) && hasBusinessPrice(p)) return Number(p.business_sell_price);
  return Number(p?.sell_price) || 0;
}
