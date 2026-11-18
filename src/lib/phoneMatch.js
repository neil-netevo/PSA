// Same rules as base44/shared/phoneMatch.ts: a live client's own numbers, then a live client's
// contacts, then the same for archived clients. "Unknown Client" is never matched.

export function normPhone(p) {
  let d = String(p ?? "").replace(/\D/g, "");
  if (d.startsWith("44") && d.length >= 12) d = d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  return d;
}

export function matchPhone(clients, contacts, number) {
  const n = normPhone(number);
  if (n.length < 6) return null;
  const hit = (f) => !!f && normPhone(f) === n;
  const usable = (clients || []).filter((c) => c.company_name !== "Unknown Client");
  const byId = new Map(usable.map((c) => [c.id, c]));
  for (const archived of [false, true]) {
    const client = usable.find((c) => !!c.archived === archived && [c.phone, c.mobile, c.home_phone, c.caller_id].some(hit));
    if (client) return { client, contact: null };
    for (const ct of contacts || []) {
      if (![ct.phone, ct.mobile].some(hit)) continue;
      const owner = byId.get(ct.client_id);
      if (owner && !!owner.archived === archived) return { client: owner, contact: ct };
    }
  }
  return null;
}
