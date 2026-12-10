// Local Lead Finder (Spec 6): Companies House companies near Hixon, scored and approved into Prospects.
// Scheduled: workflow "Lead Finder - Refresh" (hourly: monthly bulk import, daily rescore, weekly
// trigger checks within the API rate limit) and "Lead Finder - Monday Task".
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  latestBulk, zipText, csvRecords, importBulk, CompaniesHouse, checkCompany, dueForCheck, reopenAndRescore, loadSettings, saveSettings,
  approve, reject, needsContact, contactAdded, mondayTask, list, counts, learning, DEFAULT_SETTINGS, FACTOR_LABELS, SEGMENT_ORDER,
} from '../../shared/leadFinder.ts';
import { ukDay } from '../../shared/sendTimes.ts';

const STATE_KEY = 'lead_finder_state';
const SALES = ['admin', 'manager', 'sales'];
const ok = (x: any = {}) => Response.json({ success: true, ...x });
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const chKey = () => (Deno.env.get('COMPANIES_HOUSE_API_KEY') || '').trim();

async function getState(db: any) {
  const [r] = await db.AppSetting.filter({ key: STATE_KEY }).catch(() => []);
  try { return { row: r, state: r?.value ? JSON.parse(r.value) : {} }; } catch { return { row: r, state: {} }; }
}
async function setState(db: any, patch: any) {
  const { row, state } = await getState(db);
  const next = { ...state, ...patch };
  if (row) await db.AppSetting.update(row.id, { value: JSON.stringify(next) });
  else await db.AppSetting.create({ category: 'sales', key: STATE_KEY, value: JSON.stringify(next) });
  return next;
}

let importing: Promise<any> | null = null;
/** Download and import the latest bulk file (all parts, streamed). */
async function runImport(db: any, force = false) {
  if (importing) return { already_running: true };
  importing = (async () => {
    const started = new Date().toISOString();
    try {
      const { date, urls } = await latestBulk();
      if (!date || !urls.length) throw new Error('No bulk file found on the Companies House download page');
      const { state } = await getState(db);
      if (!force && state.bulk_date === date && state.bulk_finished_at) return { up_to_date: date };
      await setState(db, { bulk_running: true, bulk_started_at: started, bulk_error: null, bulk_pending_date: date });
      async function* all() { for (const u of urls) for await (const rec of csvRecords(zipText(u))) yield rec; }
      const stats = await importBulk(db, all(), { fileDate: date });
      await setState(db, { bulk_running: false, bulk_date: date, bulk_finished_at: new Date().toISOString(), bulk_stats: stats });
      return stats;
    } catch (e) {
      await setState(db, { bulk_running: false, bulk_error: (e as Error).message, bulk_failed_at: new Date().toISOString() });
      throw e;
    } finally { importing = null; }
  })();
  return importing;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const db = sr.entities;
  const body = await req.json().catch(() => ({}));
  const user = await base44.auth.me().catch(() => null);
  const { action } = body;

  try {
    // ── Scheduled ──
    if (action === 'tick' || action === 'monday_task') {
      if (user && user.role !== 'admin') return fail('Forbidden', 403);
      if (action === 'monday_task') return ok(await mondayTask(db));
      const { state } = await getState(db);
      const today = ukDay(new Date());
      const out: any = {};
      // Once a day: is there a newer bulk file? (Published monthly.) Run it in this slot if so.
      if (state.bulk_checked !== today && !importing) {
        await setState(db, { bulk_checked: today });
        const { date } = await latestBulk().catch(() => ({ date: null }));
        if (date && date !== state.bulk_date) { out.import = await runImport(db).catch((e) => ({ error: (e as Error).message })); return ok(out); }
      }
      if (state.rescored !== today) { out.rescore = await reopenAndRescore(db); await setState(db, { rescored: today }); }
      // Weekly trigger and accounts checks, a slice at a time inside the rate limit (and the 10-minute step limit).
      const key = chKey();
      if (!key) return ok({ ...out, checks: 'skipped: COMPANIES_HOUSE_API_KEY is not set' });
      const ch = new CompaniesHouse(key);
      const s = await loadSettings(db);
      const deadline = Date.now() + 8 * 60_000;
      let checked = 0, errors = 0; let lastError = '';
      for (const row of await dueForCheck(db)) {
        if (Date.now() > deadline) break;
        try { await checkCompany(db, ch, row, s); checked++; } catch (e) { errors++; lastError = (e as Error).message; if (/401|403/.test(lastError)) break; }
      }
      await setState(db, { checks_last_run: new Date().toISOString(), checks_last: { checked, errors, last_error: lastError || null } });
      return ok({ ...out, checked, errors });
    }

    if (body?.event?.entity_name === 'Client') return ok({ skipped: true });
    if (!user) return fail('Unauthorized', 401);
    if (!SALES.includes(user.role)) return fail('Lead Finder is for sales, managers and admins', 403);
    const manager = ['admin', 'manager'].includes(user.role);

    if (action === 'status') {
      const { state } = await getState(db);
      return ok({ state, counts: await counts(db), api_key: !!chKey(), importing: !!importing });
    }
    if (action === 'import') {
      if (!manager) return fail('Only admins and managers can run the import', 403);
      runImport(db, !!body.force).catch((e) => console.error('lead finder import:', (e as Error).message));
      return ok({ started: true });
    }
    if (action === 'list') return ok(await list(db, body.filters || {}));
    if (action === 'approve') {
      const ids = (body.ids || []).map(String).filter(Boolean);
      if (!ids.length) return fail('Tick the companies to approve');
      const lines = body.opening_lines && typeof body.opening_lines === 'object' ? Object.fromEntries(Object.entries(body.opening_lines).map(([k, v]) => [String(k), String(v ?? '')])) : undefined;
      return ok(await approve(db, ids, { by: user.email, opening_lines: lines }));
    }
    if (action === 'reject') {
      const ids = (body.ids || []).map(String).filter(Boolean);
      if (!ids.length) return fail('Tick the companies to reject');
      return ok(await reject(db, ids, body.reason || null, { by: user.email }));
    }
    if (action === 'needs_contact') return ok({ rows: await needsContact(db) });
    if (action === 'set_contact') {
      const id = String(body.client_id || '');
      const [c] = id ? await db.Client.filter({ id }) : [];
      if (!c) return fail('Client not found', 404);
      const patch: any = {};
      for (const k of ['email', 'phone', 'website']) if (k in (body.fields || {})) patch[k] = String(body.fields[k] ?? '').trim() || null;
      if (patch.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email)) return fail('That email doesn\'t look right');
      await base44.entities.Client.update(c.id, patch);
      const started = await contactAdded(db, { ...c, ...patch });
      return ok({ client: { ...c, ...patch }, sequence_tag: started?.tag || null });
    }
    if (action === 'settings') return ok({ settings: await loadSettings(db), defaults: DEFAULT_SETTINGS, factors: FACTOR_LABELS, segments: SEGMENT_ORDER });
    if (action === 'save_settings') {
      if (!manager) return fail('Only admins and managers can change Lead Finder settings', 403);
      const s = await saveSettings(db, body.settings || {});
      await reopenAndRescore(db); // new weights apply straight away
      return ok({ settings: s });
    }
    if (action === 'learning') return ok(await learning(db));
    return fail('Invalid action');
  } catch (e) {
    return fail((e as Error).message, 500);
  }
});
