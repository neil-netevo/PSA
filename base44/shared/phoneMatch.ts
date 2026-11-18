// Match a phone number to a client for calls, texts, voicemail alerts and click-to-call.
// Order: a live client's own numbers, then a live client's contacts, then the same for archived
// clients (so a number shared with an archived duplicate goes to the live record). The
// "Unknown Client" placeholder is never matched.

/** National digits only: "+44 7700 900123", "07700900123" and "447700900123" all give "7700900123". */
export function normPhone(p: unknown): string {
  let d = String(p ?? '').replace(/\D/g, '');
  if (d.startsWith('44') && d.length >= 12) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  return d;
}

export type PhoneDirectory = { clients: any[]; contacts: any[] };
export type PhoneMatch = { client: any; contact: any | null; name: string } | null;

// The server returns at most 5,000 records per request, so page through.
async function listAll(entity: any, sort: string): Promise<any[]> {
  const out: any[] = [];
  for (let skip = 0; ; skip += 5000) {
    const batch = await entity.list(sort, 5000, skip).catch(() => []);
    out.push(...(batch || []));
    if (!batch || batch.length < 5000) return out;
  }
}

export async function loadPhoneDirectory(b: any): Promise<PhoneDirectory> {
  const [clients, contacts] = await Promise.all([
    listAll(b.asServiceRole.entities.Client, 'company_name'),
    listAll(b.asServiceRole.entities.ClientContact, 'created_date'),
  ]);
  return { clients, contacts };
}

export const clientName = (c: any) => c ? (c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim()) : '';
export const contactName = (c: any) => c ? `${c.first_name || ''} ${c.last_name || ''}`.trim() : '';

export function matchPhone(dir: PhoneDirectory, number: unknown): PhoneMatch {
  const n = normPhone(number);
  if (n.length < 6) return null;
  const hit = (f: unknown) => !!f && normPhone(f) === n;
  const usable = dir.clients.filter((c) => c.company_name !== 'Unknown Client');
  const byId = new Map(usable.map((c) => [c.id, c]));
  for (const archived of [false, true]) {
    const pool = usable.filter((c) => !!c.archived === archived);
    const client = pool.find((c) => [c.phone, c.mobile, c.home_phone, c.caller_id].some(hit));
    if (client) return { client, contact: null, name: clientName(client) };
    for (const ct of dir.contacts) {
      if (![ct.phone, ct.mobile].some(hit)) continue;
      const owner = byId.get(ct.client_id);
      if (owner && !!owner.archived === archived) {
        const who = contactName(ct);
        return { client: owner, contact: ct, name: who ? `${who} (${clientName(owner)})` : clientName(owner) };
      }
    }
  }
  return null;
}

export async function findByPhone(b: any, number: unknown): Promise<PhoneMatch> {
  return matchPhone(await loadPhoneDirectory(b), number);
}
