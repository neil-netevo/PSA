// Microsoft 365 Message Center (Teams, Outlook, Exchange Online, SharePoint, OneDrive… service changes)
// through Microsoft Graph with an app registration in our own tenant (read-only ServiceMessage.Read.All).
// The client secret is kept encrypted in AppSetting ms_updates/m365_conn, or comes from .env
// (M365_TENANT_ID, M365_CLIENT_ID, M365_CLIENT_SECRET).
import { decrypt, encrypt } from './social.ts';

const DAY = 86_400_000;
type Conn = { tenant_id: string; client_id: string; secret: string; source: 'settings' | 'env' };

async function connRow(sr: any) {
  const [row] = await sr.entities.AppSetting.filter({ category: 'ms_updates', key: 'm365_conn' }).catch(() => []);
  let v: any = null;
  try { v = row?.value ? JSON.parse(row.value) : null; } catch { /* none */ }
  return { row, v };
}

export async function m365Conn(sr: any): Promise<Conn | null> {
  const { v } = await connRow(sr);
  if (v?.tenant_id && v?.client_id && v?.secret_enc) {
    try { return { tenant_id: v.tenant_id, client_id: v.client_id, secret: await decrypt(v.secret_enc), source: 'settings' }; } catch { /* key changed */ }
  }
  const t = Deno.env.get('M365_TENANT_ID'), c = Deno.env.get('M365_CLIENT_ID'), s = Deno.env.get('M365_CLIENT_SECRET');
  return t && c && s ? { tenant_id: t, client_id: c, secret: s, source: 'env' } : null;
}

/** What the settings page may see (never the secret). */
export async function m365Status(sr: any) {
  const { v } = await connRow(sr);
  const c = await m365Conn(sr);
  return { connected: !!c, source: c?.source || null, tenant_id: c?.tenant_id || '', client_id: c?.client_id || '', last_ok: v?.last_ok || null, last_error: v?.last_error || '' };
}

export async function saveM365Conn(sr: any, tenant_id: string, client_id: string, secret: string) {
  const { row } = await connRow(sr);
  const value = JSON.stringify({ tenant_id, client_id, secret_enc: await encrypt(secret), last_ok: new Date().toISOString(), last_error: '' });
  if (row) await sr.entities.AppSetting.update(row.id, { value });
  else await sr.entities.AppSetting.create({ category: 'ms_updates', key: 'm365_conn', value });
}
export async function noteM365Result(sr: any, error: string) {
  const { row, v } = await connRow(sr);
  if (!row || !v) return;
  await sr.entities.AppSetting.update(row.id, { value: JSON.stringify({ ...v, ...(error ? { last_error: error.slice(0, 300) } : { last_ok: new Date().toISOString(), last_error: '' }) }) }).catch(() => {});
}
export async function clearM365Conn(sr: any) {
  const { row } = await connRow(sr);
  if (row) await sr.entities.AppSetting.delete(row.id);
}

async function token(c: Omit<Conn, 'source'>) {
  if (!/^[0-9a-f-]{36}$|^[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.tenant_id)) throw new Error('The tenant ID should look like 00000000-0000-0000-0000-000000000000 or yourcompany.onmicrosoft.com');
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(c.tenant_id)}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.client_id, client_secret: c.secret, scope: 'https://graph.microsoft.com/.default' }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Microsoft sign-in failed: ${String(j.error_description || j.error || r.status).split('\r\n')[0]}`);
  return j.access_token as string;
}

/** Message Center posts changed between two dates (newest first). */
export async function messageCenter(c: Omit<Conn, 'source'>, from: Date, to: Date, max = 300) {
  const t = await token(c);
  const f = `lastModifiedDateTime ge ${from.toISOString()} and lastModifiedDateTime lt ${to.toISOString()}`;
  let url: string | null = `https://graph.microsoft.com/v1.0/admin/serviceAnnouncement/messages?$filter=${encodeURIComponent(f)}&$top=100`;
  const out: any[] = [];
  while (url && out.length < max) {
    const r: Response = await fetch(url, { headers: { authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(30_000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = j?.error?.message || r.status;
      throw new Error(r.status === 403 || r.status === 401 ? `Microsoft refused (${m}). Give the app the ServiceMessage.Read.All application permission and grant admin consent.` : `Message Center: ${m}`);
    }
    out.push(...(j.value || []));
    url = j['@odata.nextLink'] || null;
  }
  return out.sort((a, b) => String(b.lastModifiedDateTime).localeCompare(String(a.lastModifiedDateTime)));
}

export async function testM365(c: Omit<Conn, 'source'>) {
  const msgs = await messageCenter(c, new Date(Date.now() - 7 * DAY), new Date(), 100);
  return { messages_last_week: msgs.length };
}

// ── Weeks (Monday to Monday, UK) ──────────────────────────────────────────
export function weekOf(d: Date) {
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start.getTime() + 7 * DAY);
  // ISO week number
  const th = new Date(start.getTime() + 3 * DAY);
  const jan4 = new Date(Date.UTC(th.getUTCFullYear(), 0, 4));
  const wk = 1 + Math.round(((th.getTime() - jan4.getTime()) / DAY - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return { start, end, key: `${th.getUTCFullYear()}-W${String(wk).padStart(2, '0')}` };
}

const text = (h: string) => String(h || '').replace(/<(br|p|li|div|h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

/** The short list kept on the digest record. */
export const messageRow = (m: any) => ({
  id: m.id, title: m.title, services: m.services || [], category: m.category, severity: m.severity, major: !!m.isMajorChange,
  start: m.startDateTime || null, action_by: m.actionRequiredByDateTime || null, modified: m.lastModifiedDateTime, tags: m.tags || [],
});

/** The source text Claude works from: every post, full text, oldest first. */
export function messagesText(msgs: any[]) {
  return [...msgs].reverse().map((m) => `### ${m.id}: ${m.title}
Services: ${(m.services || []).join(', ')} | Category: ${m.category} | ${m.isMajorChange ? 'MAJOR CHANGE | ' : ''}Severity: ${m.severity}${m.actionRequiredByDateTime ? ` | Action required by ${m.actionRequiredByDateTime.slice(0, 10)}` : ''}${m.startDateTime ? ` | Published ${m.startDateTime.slice(0, 10)}` : ''}
${text(m.body?.content).slice(0, 3500)}`).join('\n\n');
}

export const mcLink = (id: string) => `https://admin.microsoft.com/Adminportal/Home#/MessageCenter/:/messages/${id}`;

export function servicePrompt(week: string, msgs: any[], company: string) {
  return `You are writing the weekly Microsoft 365 services brief for ${company}, a UK IT support company, from our Microsoft 365 Message Center for ${week} (${msgs.length} posts).
These are changes to Microsoft's online services (Teams, Outlook, Exchange Online, SharePoint, OneDrive, Copilot, the admin centres and so on), not Windows.
The brief is read by our technicians and turned into a post for our clients (small businesses, not IT people), so they understand what's changing and can ask for anything they don't like to be switched off.

The Message Center posts:
"""
${messagesText(msgs)}
"""

Rules:
- One change per Message Center post, in the order given, with mc_id set to its ID. Don't skip any and don't invent any. Posts that only retire something are kind "removed"; posts that are only updates to dates of an earlier post are kind "change" and say what moved.
- area is the service (e.g. "Teams", "Outlook", "SharePoint").
- what_changed: plain UK English, 1-2 sentences, what people will see and when it starts.
- for_clients: true only if ordinary staff at a small business would notice it or need to do something; false for admin-only, enterprise-only (Purview, Viva Glint, Intune for large estates) and developer changes.
- action_by: the "action required by" date if there is one (YYYY-MM-DD), else empty.
- undo.possible: "setting" if a user or an admin can switch it off or set it back; "not_possible" if nobody can; "not_needed" for fixes and security improvements. Never use "remove_update" here.
- For undo: say honestly whether an admin can switch it off or set it back (give the exact Microsoft 365 admin centre, Teams admin centre, Exchange admin centre or SharePoint admin centre path, or the PowerShell cmdlet if Microsoft gives one), whether a user can turn it off for themselves (client_steps), or whether it can't be undone. Only include a command if Microsoft's post or documentation gives it.
- known_issues: only real problems the posts describe.`;
}
