// Local Lead Finder (Spec 6): Companies House companies near Hixon, scored and approved into Prospects.
// Scheduled: workflow "Lead Finder - Refresh" (hourly: monthly bulk import, daily rescore, weekly
// trigger checks within the API rate limit) and "Lead Finder - Monday Task".
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  latestBulk, zipText, csvRecords, importBulk, CompaniesHouse, checkCompany, dueForCheck, reopenAndRescore, loadSettings, saveSettings,
  approve, reject, needsContact, contactAdded, mondayTask, list, counts, learning, DEFAULT_SETTINGS, FACTOR_LABELS, SEGMENT_ORDER,
} from '../../shared/leadFinder.ts';
import { ukDay } from '../../shared/sendTimes.ts';
import {
  WebReader, runCheck, dueForContactCheck, differences, applyFound, keepStored, contactCheckCounts, searchPrompt, SEARCH_SCHEMA,
} from '../../shared/contactFinder.ts';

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

// ── Contact check (website, phone, email, social pages) ──
const webSearchOn = () => !!(Deno.env.get('ANTHROPIC_API_KEY') || '').trim() && (Deno.env.get('CONTACT_CHECK_WEB_SEARCH') || 'on').toLowerCase() !== 'off';
function contactDeps(sr: any) {
  const key = chKey();
  return {
    reader: new WebReader(),
    ch: key ? new CompaniesHouse(key) : null,
    search: webSearchOn() ? async (c: any) => await sr.integrations.Core.InvokeLLM({ prompt: searchPrompt(c), add_context_from_internet: true, response_json_schema: SEARCH_SCHEMA }) : null,
  };
}
let contactRun: Promise<any> | null = null;
/** Check prospects one at a time until the list or the time runs out. */
async function runContactChecks(db: any, sr: any, opts: { all?: boolean; minutes?: number; max?: number } = {}) {
  const deadline = Date.now() + (opts.minutes ?? 8) * 60_000;
  const deps = contactDeps(sr);
  let checked = 0, differ = 0, errors = 0;
  const due = (await dueForContactCheck(db, new Date(), { all: opts.all })).slice(0, opts.max ?? 1000);
  for (const c of due) {
    if (Date.now() > deadline) break;
    deps.reader = new WebReader(); // fresh robots.txt cache per company
    const r = await runCheck(db, c, deps);
    checked++;
    if (r.status === 'Differences') differ++;
    if (r.status === 'Error') errors++;
  }
  return { checked, differences: differ, errors, remaining: Math.max(0, due.length - checked) };
}
function startContactRun(db: any, sr: any, all: boolean) {
  if (contactRun) return { already_running: true };
  contactRun = (async () => {
    await setState(db, { contact_running: true, contact_started_at: new Date().toISOString(), contact_error: null });
    try {
      const r = await runContactChecks(db, sr, { all, minutes: 120 });
      await setState(db, { contact_running: false, contact_last: { ...r, finished_at: new Date().toISOString() } });
      return r;
    } catch (e) {
      await setState(db, { contact_running: false, contact_error: (e as Error).message });
      throw e;
    } finally { contactRun = null; }
  })();
  contactRun.catch((e) => console.error('contact check:', (e as Error).message));
  return { started: true };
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
      // New and month-old prospects: contact check, a few each hour (skipped while a manual run is going).
      if (!contactRun) out.contacts = await runContactChecks(db, sr, { minutes: 2, max: 10 }).catch((e) => ({ error: (e as Error).message }));
      // Weekly trigger and accounts checks, a slice at a time inside the rate limit (and the 10-minute step limit).
      const key = chKey();
      if (!key) return ok({ ...out, checks: 'skipped: COMPANIES_HOUSE_API_KEY is not set' });
      const ch = new CompaniesHouse(key);
      const s = await loadSettings(db);
      const deadline = Date.now() + 6 * 60_000;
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
      return ok({ state, counts: await counts(db), api_key: !!chKey(), importing: !!importing, contact_running: !!contactRun });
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
    // Contact check: only the prospects whose website, phone, email or social pages differ from the PSA.
    if (action === 'contact_differences') {
      const { state } = await getState(db);
      return ok({ rows: await differences(db), counts: await contactCheckCounts(db), running: !!contactRun, last: state.contact_last || null, error: state.contact_error || null, web_search: webSearchOn(), api_key: !!chKey() });
    }
    if (action === 'contact_check') {
      if (body.client_id) {
        const [c] = await db.Client.filter({ id: String(body.client_id) });
        if (!c) return fail('Client not found', 404);
        return ok({ check: await runCheck(db, c, contactDeps(sr)) });
      }
      if (!manager) return fail('Only admins and managers can check every prospect', 403);
      return ok(startContactRun(db, sr, body.all !== false));
    }
    if (action === 'contact_apply' || action === 'contact_keep') {
      const id = String(body.check_id || '');
      const fields = (body.fields || []).map(String).filter(Boolean);
      if (!id || !fields.length) return fail('Choose the details to update');
      if (action === 'contact_keep') return ok(await keepStored(db, id, fields));
      // Saved through the person's own access, like the other edits; the Client trigger starts a sequence for a new email.
      const r = await applyFound({ ContactCheck: db.ContactCheck, Client: { filter: db.Client.filter.bind(db.Client), update: base44.entities.Client.update.bind(base44.entities.Client) } }, id, fields, user.email);
      const started = r.client ? await contactAdded(db, r.client).catch(() => null) : null;
      return ok({ updated: r.updated, sequence_tag: started?.tag || null });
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
