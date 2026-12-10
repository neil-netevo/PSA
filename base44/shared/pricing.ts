// Business pricing: a product can carry an optional business_sell_price, used for clients
// whose category is Business or Both. Blank or 0 means everyone pays sell_price.
// Both prices are on the same VAT basis, so callers treat the result exactly like sell_price.

export const isBusinessClient = (c: any): boolean =>
  c?.client_category === 'Business' || c?.client_category === 'Both';

export const hasBusinessPrice = (p: any): boolean => Number(p?.business_sell_price) > 0;

export function productPriceFor(p: any, client: any): number {
  if (isBusinessClient(client) && hasBusinessPrice(p)) return Number(p.business_sell_price);
  return Number(p?.sell_price) || 0;
}
