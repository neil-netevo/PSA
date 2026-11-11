// New quote numbers: NET-YYYY-MMDD-#### (Netevo). Quotes made before the change keep their
// old CIT- (ClickIT) numbers; revisions keep their quote's number with a suffix.
export const QUOTE_PREFIX = "NET";

export function generateQuoteNumber(date = new Date()) {
  const d = date;
  return `${QUOTE_PREFIX}-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
}
