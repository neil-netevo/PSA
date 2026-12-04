// Settings → Phone → "Contacts on your phone": the login for the read-only CardDAV address book
// (server/lib/carddav.ts) that DAVx⁵ on the phone subscribes to. Admins only.
//   get | setup (new password, shown once) | disable
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const KEY = { category: 'contacts_sync', key: 'carddav' };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
// Easy to type on a phone: 4 groups of 5 letters/digits without look-alikes.
function password() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(20));
  return [...r].map((x) => abc[x % abc.length]).join('').match(/.{5}/g)!.join('-');
}
function hookBase() {
  const explicit = (Deno.env.get('WEBHOOK_BASE_URL') || '').replace(/\/$/, '');
  if (explicit) return explicit;
  const pub = (Deno.env.get('PUBLIC_HOSTS') || '').split(',').map((h) => h.trim()).filter(Boolean)[0];
  return pub ? `https://${pub}` : (Deno.env.get('APP_URL') || '').replace(/\/$/, '');
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return Response.json({ error: 'Only admins can set up contact syncing' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const db = b.asServiceRole.entities;
  const [row] = await db.AppSetting.filter(KEY).catch(() => []);
  let v: any = {};
  try { v = row?.value ? JSON.parse(row.value) : {}; } catch { /* none */ }
  const save = async (nv: any) => { if (row) await db.AppSetting.update(row.id, { value: JSON.stringify(nv) }); else await db.AppSetting.create({ ...KEY, value: JSON.stringify(nv) }); };

  const clients = await db.Client.filter({ client_type: 'Managed Services' }, '-created_date', 1000).catch(() => []);
  const live = clients.filter((c: any) => !c.archived && c.status !== 'Inactive');
  const ids = new Set(live.map((c: any) => c.id));
  const contacts = live.length ? (await db.ClientContact.list('-created_date', 5000).catch(() => [])).filter((k: any) => ids.has(k.client_id)) : [];
  const info = (extra: any = {}) => ({
    enabled: !!v.enabled, username: v.username || 'netevo', server: `${hookBase()}/dav/`,
    clients: live.length, contacts: contacts.length, last_sync_at: v.last_sync_at || null, last_client: v.last_client || '',
    set_up_at: v.set_up_at || null, set_up_by: v.set_up_by || '', ...extra,
  });

  if (body.action === 'setup') {
    const pw = password();
    v = { ...v, enabled: true, username: v.username || 'netevo', token_hash: await sha256(pw), set_up_at: new Date().toISOString(), set_up_by: user.email };
    await save(v);
    return Response.json(info({ password: pw }));
  }
  if (body.action === 'disable') {
    v = { ...v, enabled: false, token_hash: '' };
    await save(v);
    return Response.json(info());
  }
  return Response.json(info());
});
