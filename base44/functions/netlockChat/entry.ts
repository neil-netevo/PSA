// NetLock tray chat requests → PSA.
//
// NetLock's Public API has no chat endpoints, so this reads NetLock's MySQL (read-only user)
// table enduser_chat_requests. A request is only open for about 2 minutes and has to be
// accepted in the NetLock console; the chat itself then runs live between the console and the
// tray and is not stored anywhere, so the PSA can't reply. What it does:
//   - records every request as a NetlockChatRequest, matched to the Asset (rmm_node_id nl_<id>)
//     and its client (or the client with that netlock_tenant_id);
//   - creates a Notification (entity_type NetlockChatRequest) for each staff user when a new
//     request is still waiting, which AppLayout pops up as a toast.
//
// Scheduled every minute (workflow "NetLock Chat Requests"): each run keeps checking every few
// seconds for ~55s, so a request shows in the PSA within a few seconds.
// { action: "refresh" } does a single check (the "Check now" button).
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import mysql from 'npm:mysql2@3.11.0/promise';

const STAFF = ['admin', 'manager', 'technician'];
const OPEN = ['pending', 'offered'];
const RUN_FOR_MS = 55_000;
const EVERY_MS = 4_000;

let running = false;
let pool: any = null;
// request_id → { id, sig } of the PSA record, so unchanged rows aren't written again.
const known = new Map<string, { id: string; sig: string }>();
// One check at a time (the scheduled loop and "Check now" share it), so a request is never created twice.
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

function getPool() {
  if (pool) return pool;
  const env = (k: string) => Deno.env.get(k) || '';
  if (!env('NETLOCK_MYSQL_HOST')) throw new Error('NETLOCK_MYSQL_HOST is not set');
  pool = mysql.createPool({
    host: env('NETLOCK_MYSQL_HOST'), port: Number(env('NETLOCK_MYSQL_PORT') || 3306),
    user: env('NETLOCK_MYSQL_USER'), password: env('NETLOCK_MYSQL_PASSWORD'), database: env('NETLOCK_MYSQL_DATABASE'),
    connectionLimit: 2, connectTimeout: 8000, dateStrings: true, timezone: 'Z',
  });
  return pool;
}

// NetLock stores these as UTC without a zone.
const iso = (v: any) => (v ? new Date(String(v).replace(' ', 'T') + 'Z').toISOString() : null);

async function fetchRequests() {
  const [rows] = await getPool().query(
    `SELECT r.id, r.request_id, r.device_id, r.tenant_id, r.username, r.message, r.state, r.accepted_by,
            r.operator_name, r.cancel_reason, r.created_at, r.expires_at, r.resolved_at,
            d.device_name, d.tenant_name, d.location_name
       FROM enduser_chat_requests r LEFT JOIN devices d ON d.id = r.device_id
      WHERE r.created_at >= UTC_TIMESTAMP() - INTERVAL 2 DAY OR r.state IN ('pending', 'offered')
      ORDER BY r.id DESC LIMIT 200`);
  return rows as any[];
}

const clientName = (c: any) => c?.company_name || [c?.first_name, c?.last_name].filter(Boolean).join(' ') || c?.name || '';

async function match(db: any, row: any) {
  const asset = (await db.Asset.filter({ rmm_node_id: `nl_${row.device_id}` }).catch(() => []))[0];
  let client: any = null;
  if (asset?.client_id) client = (await db.Client.filter({ id: asset.client_id }).catch(() => []))[0];
  if (!client && row.tenant_id != null) {
    client = (await db.Client.filter({ netlock_tenant_id: String(row.tenant_id) }).catch(() => []))[0]
      || (await db.Client.filter({ netlock_tenant_id: Number(row.tenant_id) }).catch(() => []))[0];
  }
  return { asset, client };
}

async function notifyStaff(db: any, rec: any) {
  const users = await db.User.list().catch(() => []);
  const who = rec.client_name || rec.tenant_name || 'A client';
  const title = `Chat request: ${who}${rec.device_name ? ` (${rec.device_name})` : ''}`;
  const message = `${rec.username || 'The user'} on ${rec.device_name || 'their PC'} wants to chat`
    + (rec.message ? `: "${rec.message}"` : '.') + ' Accept it in NetLock within 2 minutes.';
  await Promise.all(users.filter((u: any) => STAFF.includes(u.role) && !u.disabled && u.email).map((u: any) =>
    db.Notification.create({
      user_email: u.email, type: 'client_chat', title, message,
      link: `/client-chats?request=${rec.id}`, entity_type: 'NetlockChatRequest', entity_id: rec.id, is_read: false,
    }).catch(() => {})));
}

async function syncOnce(db: any) {
  const rows = await fetchRequests();
  let created = 0, updated = 0, notified = 0;
  for (const row of rows) {
    const fields: any = {
      state: row.state, accepted_by: row.accepted_by || null, operator_name: row.operator_name || null,
      cancel_reason: row.cancel_reason || null, resolved_at: iso(row.resolved_at),
      device_name: row.device_name || null, tenant_name: row.tenant_name || null, location_name: row.location_name || null,
    };
    const sig = JSON.stringify(fields);
    let k = known.get(row.request_id);
    if (!k) {
      const existing = (await db.NetlockChatRequest.filter({ request_id: row.request_id }).catch(() => []))[0];
      if (existing) {
        k = { id: existing.id, sig: '' };
        known.set(row.request_id, k);
      }
    }
    if (k) {
      if (k.sig !== sig) {
        await db.NetlockChatRequest.update(k.id, fields);
        k.sig = sig;
        updated++;
      }
      continue;
    }
    const { asset, client } = await match(db, row);
    const rec = await db.NetlockChatRequest.create({
      ...fields, request_id: row.request_id, netlock_id: Number(row.id),
      netlock_device_id: Number(row.device_id), netlock_tenant_id: row.tenant_id != null ? Number(row.tenant_id) : null,
      asset_id: asset?.id || null, client_id: client?.id || null,
      client_name: clientName(client) || null, client_first_name: client?.first_name || null,
      username: row.username || null, message: row.message || null,
      requested_at: iso(row.created_at), expires_at: iso(row.expires_at),
    });
    known.set(row.request_id, { id: rec.id, sig });
    created++;
    const stillOpen = OPEN.includes(row.state) && (!row.expires_at || new Date(iso(row.expires_at)!).getTime() > Date.now());
    if (stillOpen) {
      await notifyStaff(db, rec);
      await db.NetlockChatRequest.update(rec.id, { notified_at: new Date().toISOString() }).catch(() => {});
      notified++;
    }
  }
  return { checked: rows.length, created, updated, notified };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const db = b.asServiceRole.entities;

  if (body?.action === 'refresh') {
    try {
      return Response.json({ ok: true, ...(await serial(() => syncOnce(db))) });
    } catch (e) {
      return Response.json({ ok: false, error: String((e as Error)?.message || e) }, { status: 502 });
    }
  }

  if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  if (running) return Response.json({ skipped: true, reason: 'previous run still going' });
  running = true;
  const started = Date.now();
  const totals = { passes: 0, created: 0, updated: 0, notified: 0, errors: [] as string[] };
  try {
    while (Date.now() - started < RUN_FOR_MS) {
      try {
        const r = await serial(() => syncOnce(db));
        totals.created += r.created; totals.updated += r.updated; totals.notified += r.notified;
      } catch (e) {
        const msg = String((e as Error)?.message || e).slice(0, 200);
        if (!totals.errors.includes(msg)) totals.errors.push(msg);
        // Connection trouble: drop the pool so the next pass reconnects.
        try { await pool?.end(); } catch { /* ignore */ }
        pool = null;
      }
      totals.passes++;
      await new Promise((r) => setTimeout(r, EVERY_MS));
    }
  } finally {
    running = false;
  }
  return Response.json({ ok: totals.errors.length === 0, ...totals });
});
