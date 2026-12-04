// How long a client has been a customer (Client.customer_since, falling back to when the record was made).
export const customerSinceDate = (c) => {
  const d = c?.customer_since || c?.created_date;
  const t = d ? new Date(String(d).length === 10 ? `${d}T12:00:00` : d) : null;
  return t && !isNaN(t) ? t : null;
};

/** "9 years 3 months", "5 months", "2 weeks", "today". */
export function customerFor(c, now = new Date()) {
  const d = customerSinceDate(c);
  if (!d) return "";
  let months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months--;
  if (months >= 1) {
    const y = Math.floor(months / 12), m = months % 12;
    return [y && `${y} year${y === 1 ? "" : "s"}`, m && `${m} month${m === 1 ? "" : "s"}`].filter(Boolean).join(" ");
  }
  const days = Math.floor((now - d) / 86_400_000);
  if (days >= 14) return `${Math.floor(days / 7)} weeks`;
  if (days >= 1) return `${days} day${days === 1 ? "" : "s"}`;
  return "today";
}

/** Short form for lists: "9y 3m", "5m", "2w", "new". */
export function customerForShort(c, now = new Date()) {
  const d = customerSinceDate(c);
  if (!d) return "";
  let months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months--;
  if (months >= 1) { const y = Math.floor(months / 12), m = months % 12; return [y && `${y}y`, m && `${m}m`].filter(Boolean).join(" "); }
  const days = Math.floor((now - d) / 86_400_000);
  return days >= 7 ? `${Math.floor(days / 7)}w` : "new";
}
