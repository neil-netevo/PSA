// Invoice line items are stored two ways: { price, qty } (invoice form) and
// { unit_price, quantity } (ticket parts / payments / managed services).
// Read both so every invoice view and PDF shows the real unit price.
export const itemPrice = (item) => {
  const p = Number(item?.price);
  if (Number.isFinite(p) && p !== 0) return p;
  return Number(item?.unit_price) || (Number.isFinite(p) ? p : 0);
};
export const itemQty = (item) => Number(item?.qty ?? item?.quantity) || 1;
