// Bounced and rejected email addresses. Every email the PSA sends goes past server/lib/emailguard.ts,
// which skips addresses that are active here; campaigns also skip clients flagged email_bounced.
// The flag is tied to the address, so changing a client's email address clears it.
//   hard bounce, invalid address, Resend suppression or failure → skipped straight away
//   temporary bounce (mailbox full, server busy) → skipped after SOFT_LIMIT of them
//   spam complaint → no more marketing (campaign consent), but invoices and tickets still go
export const SOFT_LIMIT = 3;
export const normEmail = (s: any) => String(s || '').trim().replace(/^.*<([^>]+)>.*$/, '$1').trim().toLowerCase();
const clientName = (c: any) => c?.company_name || [c?.first_name, c?.last_name].filter(Boolean).join(' ') || '';

/** Clients whose email is this address (stored case may differ). */
async function clientsWith(sr: any, addr: string, raw?: string, clientId?: string) {
  const seen = new Map<string, any>();
  for (const v of [...new Set([addr, raw].filter(Boolean))]) {
    for (const c of await sr.entities.Client.filter({ email: v }, '-created_date', 50).catch(() => [])) seen.set(c.id, c);
  }
  if (clientId && !seen.has(clientId)) {
    const [c] = await sr.entities.Client.filter({ id: clientId }).catch(() => []);
    if (c && normEmail(c.email) === addr) seen.set(c.id, c);
  }
  return [...seen.values()];
}

export type BounceKind = 'hard' | 'soft' | 'invalid' | 'suppressed' | 'failed' | 'complaint';

export async function recordBounce(sr: any, e: { email: string; kind: BounceKind; reason?: string; subject?: string; client_id?: string; send_id?: string; at?: string }) {
  const addr = normEmail(e.email);
  if (!/^[^\s@]+@[^\s@]+$/.test(addr)) return null;
  const at = e.at || new Date().toISOString();
  const [row] = await sr.entities.EmailSuppression.filter({ email: addr }).catch(() => []);
  const hard = (row?.hard_count || 0) + (['hard', 'invalid', 'suppressed', 'failed'].includes(e.kind) ? 1 : 0);
  const soft = (row?.soft_count || 0) + (e.kind === 'soft' ? 1 : 0);
  const blocks = ['hard', 'invalid', 'suppressed', 'failed'].includes(e.kind) || (e.kind === 'soft' && soft >= SOFT_LIMIT);
  const active = !!row?.active || blocks;
  const clients = await clientsWith(sr, addr, e.email, e.client_id);
  const data: any = {
    email: addr, active, kind: e.kind, reason: String(e.reason || '').slice(0, 500), hard_count: hard, soft_count: soft,
    first_at: row?.first_at || at, last_at: at, last_subject: String(e.subject || '').slice(0, 200),
    client_ids: [...new Set([...(row?.client_ids || []), ...clients.map((c) => c.id)])],
    history: [...(row?.history || []), { at, kind: e.kind, reason: String(e.reason || '').slice(0, 200), subject: String(e.subject || '').slice(0, 120), send_id: e.send_id || null }].slice(-10),
    ...(blocks && !row?.active ? { skipped_count: 0, cleared_at: null, cleared_by: null } : {}),
  };
  const saved = row ? { ...row, ...data, ...(await sr.entities.EmailSuppression.update(row.id, data)) } : await sr.entities.EmailSuppression.create(data);
  if (active) {
    const why = e.kind === 'soft' ? `${soft} temporary bounces (${e.reason || 'mailbox full or unavailable'})` : e.reason || e.kind;
    for (const c of clients) {
      if (!c.email_bounced || normEmail(c.email_bounced_address) !== addr) {
        await sr.entities.Client.update(c.id, { email_bounced: true, email_bounced_address: addr, email_bounce_reason: why.slice(0, 300), email_bounced_at: at }).catch(() => {});
      }
    }
  }
  return { suppression: saved, newly_blocked: active && !row?.active, clients: clients.map((c) => ({ id: c.id, name: clientName(c) })) };
}

/** Start sending to an address again (the client fixed their mailbox, or it was a mistake). */
export async function clearBounce(sr: any, email: string, by: string) {
  const addr = normEmail(email);
  const [row] = await sr.entities.EmailSuppression.filter({ email: addr }).catch(() => []);
  if (row) await sr.entities.EmailSuppression.update(row.id, { active: false, soft_count: 0, cleared_at: new Date().toISOString(), cleared_by: by });
  const clients = await clientsWith(sr, addr, email);
  for (const id of row?.client_ids || []) if (!clients.some((c) => c.id === id)) { const [c] = await sr.entities.Client.filter({ id }).catch(() => []); if (c) clients.push(c); }
  for (const c of clients) {
    if (c.email_bounced && (!c.email_bounced_address || normEmail(c.email_bounced_address) === addr || normEmail(c.email) === addr)) {
      await sr.entities.Client.update(c.id, { email_bounced: false, email_bounce_reason: null, email_bounced_address: null }).catch(() => {});
    }
  }
  return { cleared: !!row, clients: clients.length };
}

/** Is the client's current address blocked? (A flag for an older address doesn't count.) */
export const clientBounced = (c: any) => !!c?.email_bounced && (!c.email_bounced_address || normEmail(c.email_bounced_address) === normEmail(c.email));
