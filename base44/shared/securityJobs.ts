// Shared plumbing for the security sync jobs (ThreatDown, NetLock): run log, snapshots,
// and folded tickets (one open ticket per key; later events become notes on it).

type B = any;
const svc = (b: B) => b.asServiceRole.entities;

export const CLOSED_TICKET_STATUSES = ['Resolved', 'Closed', 'Completed', 'Collected', 'Cancelled'];
export const NETEVO_INTERNAL_CLIENT = 'Netevo';

/** YYYY-MM in UK time. */
export function ukPeriod(d = new Date()): string {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit' }).formatToParts(d);
  return `${p.find((x) => x.type === 'year')!.value}-${p.find((x) => x.type === 'month')!.value}`;
}
export function previousPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** Writes the 'current' row and this month's row for a client + source. */
export async function upsertSnapshots(b: B, clientId: string, source: string, metrics: any) {
  const now = new Date().toISOString();
  for (const period of ['current', ukPeriod()]) {
    const [row] = await svc(b).SecuritySnapshot.filter({ client_id: clientId, source, period });
    const data = { client_id: clientId, source, period, taken_at: now, metrics };
    if (row) await svc(b).SecuritySnapshot.update(row.id, data);
    else await svc(b).SecuritySnapshot.create(data);
  }
}

/**
 * Opens a ticket for `key` unless one is already open, in which case `note` is added to it.
 * The key is stored as a tag ("sec:<key>") so the open ticket can be found again.
 */
export async function foldedTicket(b: B, o: {
  key: string; client_id: string; title: string; description: string; note: string;
  priority?: 'Critical' | 'High' | 'Normal' | 'Low'; ticket_type?: string; asset_id?: string; tags?: string[];
}): Promise<{ ticket_id: string; ticket_number: string; created: boolean }> {
  const tag = `sec:${o.key}`;
  const open = (await svc(b).Ticket.filter({ client_id: o.client_id }, '-created_date', 5000))
    .find((t: any) => Array.isArray(t.tags) && t.tags.includes(tag) && !CLOSED_TICKET_STATUSES.includes(t.status));
  if (open) {
    await svc(b).TicketNote.create({ ticket_id: open.id, content: o.note, note_type: 'private', is_public: false,
      send_notification: 'none', author_name: 'Security sync' });
    return { ticket_id: open.id, ticket_number: open.ticket_number, created: false };
  }
  let ticket_number = '';
  try { ticket_number = (await b.functions.invoke('getNextTicketNumber', {}))?.data?.ticket_number || ''; } catch { /* fall back */ }
  if (!ticket_number) ticket_number = `SEC${Date.now().toString().slice(-6)}`;
  const t = await svc(b).Ticket.create({
    ticket_number, title: o.title, description: o.description,
    ticket_type: o.ticket_type || 'Managed Services', status: 'New', priority: o.priority || 'High',
    client_id: o.client_id, ...(o.asset_id ? { asset_id: o.asset_id } : {}),
    notify_client_on_status_change: false,
    tags: ['security', 'auto-created', tag, ...(o.tags || [])],
  });
  return { ticket_id: t.id, ticket_number, created: true };
}

/**
 * Runs a job and logs it as an IntegrationSyncRun. A nightly job that has now failed twice
 * in a row opens (or adds to) one internal Netevo ticket.
 */
export async function loggedRun(b: B, job: string, trigger: 'schedule' | 'manual', nightly: boolean, fn: () => Promise<any>) {
  const run = await svc(b).IntegrationSyncRun.create({ job, trigger, started_at: new Date().toISOString() });
  let ok = true, counts: any = {}, error = '';
  try { counts = (await fn()) ?? {}; }
  catch (e) { ok = false; error = (e as Error).message?.slice(0, 2000) || String(e); console.error(`[${job}]`, error); }
  await svc(b).IntegrationSyncRun.update(run.id, { finished_at: new Date().toISOString(), ok, counts, error });
  if (nightly) await pruneRuns(b).catch(() => {});

  if (!ok && nightly && trigger === 'schedule') {
    const recent = (await svc(b).IntegrationSyncRun.filter({ job, trigger: 'schedule' }, '-started_at', 3))
      .filter((r: any) => r.id !== run.id && r.finished_at);
    if (recent[0] && recent[0].ok === false) {
      const [netevo] = await svc(b).Client.filter({ company_name: NETEVO_INTERNAL_CLIENT });
      if (netevo) {
        await foldedTicket(b, {
          key: `syncfail:${job}`, client_id: netevo.id, ticket_type: 'Internal IT', priority: 'High',
          title: `Security sync failing: ${job}`,
          description: `The nightly "${job}" job has failed two nights in a row.\n\nLatest error:\n${error}\n\nSettings → Security Integrations shows each run.`,
          note: `Failed again ${new Date().toISOString()}:\n${error}`,
        }).catch((e) => console.error('[loggedRun] could not open failure ticket', e));
      }
    }
  }
  return { ok, counts, error, run_id: run.id };
}

/** Last run of each job, newest first, for the admin screen. */
export async function lastRuns(b: B, jobs: string[]) {
  const out: Record<string, any> = {};
  for (const job of jobs) {
    const [r] = await svc(b).IntegrationSyncRun.filter({ job }, '-started_at', 1);
    out[job] = r ? { started_at: r.started_at, finished_at: r.finished_at, ok: r.ok, counts: r.counts, error: r.error, trigger: r.trigger } : null;
  }
  return out;
}

/** Keeps 90 days of run history. */
async function pruneRuns(b: B, days = 90) {
  const cut = Date.now() - days * 86400_000;
  const oldest = await svc(b).IntegrationSyncRun.list('started_at', 1000);
  for (const r of oldest) {
    if (!r.started_at || Date.parse(r.started_at) >= cut) break;
    await svc(b).IntegrationSyncRun.delete(r.id);
  }
}
