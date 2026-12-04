// Microsoft update briefs (Managed Services → Microsoft Updates). See shared/msUpdates.ts.
//
// actions:
//   check { brief?, days? }   look for new Windows / Microsoft 365 Apps updates (brief: also write their briefs)
//   brief { id }              write (or rewrite) one update's brief, find the devices, maybe draft a post
//   devices { id }            look again at which managed devices have it
//   post { id }               draft the client post (Campaigns → Posts), which goes through normal approval
//   settings { save? }        read or change the settings (and the Microsoft 365 connection status)
//   m365_connect { tenant_id, client_id, client_secret } | m365_disconnect | m365_test   (admin)
//   seen { id }
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor } from '../../shared/company.ts';
import {
  articleHtml, BRIEF_SCHEMA, briefPrompt, changeDigest, devicesForKb, fleetVersions, loadMsSettings, msrcSummary,
  officeReleases, type Release, saveMsSettings, sourceText, undoWhole, windowsReleases,
} from '../../shared/msUpdates.ts';
import { clearM365Conn, m365Conn, m365Status, mcLink, messageCenter, messageRow, noteM365Result, saveM365Conn, servicePrompt, testM365, weekOf } from '../../shared/m365MessageCenter.ts';

const READERS = ['admin', 'manager', 'technician', 'sales'];
const RUNNERS = ['admin', 'manager', 'technician'];
const POSTERS = ['admin', 'manager', 'sales'];
const MAX_BRIEFS_PER_RUN = 6;

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || !READERS.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const sr = base44.asServiceRole;
  const db = sr.entities;
  const body = await req.json().catch(() => ({}));
  const now = () => new Date().toISOString();
  const need = (roles: string[]) => { if (!roles.includes(user.role)) throw Object.assign(new Error('Your role can’t do this'), { status: 403 }); };
  const one = async (id: string) => { const [u] = await db.MsUpdate.filter({ id }); if (!u) throw Object.assign(new Error('Update not found'), { status: 404 }); return u; };

  const notify = async (title: string, message: string, id: string) => {
    const staff = (await db.User.list('-created_date', 200).catch(() => [])).filter((u: any) => !u.disabled && ['admin', 'manager', 'technician'].includes(u.role));
    for (const s of staff) await db.Notification.create({ user_email: s.email, type: 'info', is_read: false, title, message, link: `/ms-updates?id=${id}`, entity_type: 'MsUpdate', entity_id: id }).catch(() => {});
  };

  let fleetCache: Awaited<ReturnType<typeof fleetVersions>> | null = null;
  const fleet = async () => fleetCache ||= await fleetVersions().catch(() => ({ versions: new Set<string>(), devices: [] as any[] }));

  const findDevices = async (u: any) => {
    if (u.kind !== 'windows' || !u.kb) return null;
    const f = await fleet();
    const clients = await db.Client.filter({ netlock_tenant_id: { $ne: null } }, 'company_name', 5000).catch(() => []);
    // Only devices on a version this KB is for.
    const devs = f.devices.filter((d: any) => {
      const os = String(d.operatingSystem || '');
      const v = `Windows ${os.match(/Windows (1[01])/)?.[1]} ${os.match(/\((\d{2}H\d|\d{4})\)/)?.[1]}`;
      return (u.versions || []).includes(v);
    });
    return await devicesForKb(u.kb, devs, clients);
  };

  // Draft the client post: the normal post writer does the email and social text from the brief;
  // the article is our own full list of changes with how to undo each one.
  const makePost = async (u: any) => {
    if (u.post_id) return u.post_id;
    const co: any = await companyFor(base44);
    const b = u.brief || {};
    const idea = await db.ContentIdea.create({
      headline: b.headline || u.title, summary: b.summary_client || '', status: 'accepted', origin: 'ms_update',
      why: 'A Microsoft update our clients are getting: what’s changed and how to change it back.',
      topics: [u.kind === 'windows' ? 'windows-updates' : u.kind === 'm365svc' ? 'microsoft-365-services' : 'microsoft-365'],
      sources: [{ title: u.title, url: u.url }, ...(b.sources || [])].filter((s: any) => /^https?:\/\//.test(s?.url || '')).slice(0, 4),
      found_at: now(), created_by_name: 'Microsoft update briefs',
    });
    const brief = u.kind === 'm365svc'
      ? `This post is our weekly round-up of changes Microsoft is making to Microsoft 365 (Teams, Outlook and so on), ${u.title}. Tell clients plainly what's changing and when, what (if anything) they need to do, and that the article lists every change with how to switch it off, and that we can do that for them. Keep the email short and reassuring. The changes:\n${changeDigest(u)}`
      : `This post is about a Microsoft update our clients will get: ${u.title}. Tell them plainly what's changing, whether they'll notice, our advice (${b.install_advice || ''}), and that the article lists every change with how to switch each one off or get it changed back, and that we can do it for them. Keep the email short and reassuring. The changes:\n${changeDigest(u)}`;
    const r: any = await base44.functions.invoke('campaignPost', { action: 'build', idea_id: idea.id, brief });
    const postId = r?.data?.post_id;
    if (!postId) throw new Error(r?.data?.error || 'The post writer did not make a post');
    await db.Post.update(postId, { article: { title: b.headline || u.title, body_html: articleHtml(u, co.company_phone || '', co.company_trading_name || '') } });
    await db.MsUpdate.update(u.id, { post_id: postId });
    return postId;
  };

  // A week of Microsoft 365 Message Center posts as one brief.
  const writeServiceBrief = async (u: any, opts: { autoPost: boolean }) => {
    const conn = await m365Conn(sr);
    if (!conn) throw new Error('Microsoft 365 isn’t connected (Settings on this page)');
    const msgs = await messageCenter(conn, new Date(u.week_start), new Date(u.week_end));
    const co: any = await companyFor(base44);
    let changes: any[] = [], issues: any[] = [], first: any = null;
    // Big weeks in parts, so every post gets its own line.
    for (let i = 0; i < msgs.length; i += 30) {
      const part = msgs.slice(i, i + 30);
      const res: any = await sr.integrations.Core.InvokeLLM({ prompt: servicePrompt(u.title, part, co.company_trading_name || 'us'), response_json_schema: BRIEF_SCHEMA });
      first ||= res;
      changes.push(...(res?.changes || []));
      issues.push(...(res?.known_issues || []));
    }
    const byId = new Map(msgs.map((m: any) => [m.id, m]));
    changes = changes.map((c) => ({ ...c, link: byId.has(c.mc_id) ? mcLink(c.mc_id) : undefined }));
    const shown = changes.filter((c) => c.for_clients !== false).length;
    const brief = msgs.length ? {
      ...(first || {}), changes, known_issues: issues,
      headline: first?.headline || `Microsoft 365 changes, ${u.title}`,
      sources: [{ title: 'Microsoft 365 Message Center', url: 'https://admin.microsoft.com/Adminportal/Home#/MessageCenter' }],
    } : {
      headline: `No Microsoft 365 changes announced ${u.title}`, importance: 'low', summary_client: 'Microsoft announced no changes to its online services this week.',
      summary_tech: 'Message Center had no new or updated posts.', install_advice: 'Nothing to do.', changes: [], known_issues: [], sources: [],
    };
    const upd: any = { status: 'ready', brief, headline: brief.headline, undo: undoWhole(u), briefed_at: now(), error: '', messages: msgs.map(messageRow) };
    await db.MsUpdate.update(u.id, upd);
    await noteM365Result(sr, '');
    const done = { ...u, ...upd };
    if (opts.autoPost) await maybePost(done, shown);
    return done;
  };

  // Service digests post once their week is over (and only if there's something clients will notice).
  const maybePost = async (u: any, shown?: number) => {
    const s = await loadMsSettings(sr);
    if (u.post_id || u.post_tried || !u.complete || u.status !== 'ready' || !s.auto_post || !s.post_types.includes('service')) return;
    const n = shown ?? (u.brief?.changes || []).filter((c: any) => c.for_clients !== false).length;
    await db.MsUpdate.update(u.id, { post_tried: true });
    if (!n) return;
    await notify('Microsoft 365 weekly brief', `${u.headline}: ${n} change${n === 1 ? '' : 's'} clients will notice.`, u.id);
    await makePost({ ...u, post_tried: true }).catch((e) => db.MsUpdate.update(u.id, { error: `Brief written, but the post wasn't: ${(e as Error).message}` }));
  };

  const writeBrief = async (u: any, opts: { autoPost: boolean }) => {
    await db.MsUpdate.update(u.id, { status: 'writing', error: '' });
    try {
      const co: any = await companyFor(base44);
      if (u.kind === 'm365svc') return await writeServiceBrief(u, opts);
      const before = { update_type: u.update_type, previous_build: u.previous_build };
      const text = await sourceText(u as Release);   // may settle the Office build's type and previous build
      if (u.update_type !== before.update_type || u.previous_build !== before.previous_build) {
        await db.MsUpdate.update(u.id, { update_type: u.update_type, previous_build: u.previous_build || null });
        if (u.update_type === 'feature') u.title = u.title.replace(/( — new version)?$/, ' — new version');
      }
      let brief: any;
      if (u.kind === 'm365' && u.update_type === 'fixes' && text.length < 600 && !/security/i.test(text)) {
        // "Various fixes to functionality and performance": nothing to explain.
        brief = {
          headline: `${u.versions?.[0] || 'Microsoft 365 Apps'}: fixes only`, importance: 'low',
          summary_client: 'A small Office update with fixes. Nothing will look different.', summary_tech: `Microsoft's notes: ${text.slice(0, 400)}`,
          install_advice: 'Let it install as normal.', known_issues: [], sources: [{ title: 'Release notes', url: u.url }],
          changes: [{ area: 'Office', title: 'Fixes', kind: 'fix', what_changed: 'Fixes to how Office works and performs.', who_notices: 'hardly_anyone', undo: { possible: 'not_needed', client_steps: '', tech_steps: '' } }],
        };
      } else {
        const sec = u.kind === 'windows' && ['B', 'OOB'].includes(u.update_type) && u.month ? await msrcSummary(u.month) : null;
        if (sec) await db.MsUpdate.update(u.id, { security: sec });
        brief = await sr.integrations.Core.InvokeLLM({ prompt: briefPrompt(u, text, sec, co.company_trading_name || 'us'), response_json_schema: BRIEF_SCHEMA, add_context_from_internet: true });
        if (!brief?.changes?.length) throw new Error('The brief came back without any changes listed');
      }
      const upd: any = { status: 'ready', brief, headline: brief.headline || u.title, undo: undoWhole(u), briefed_at: now(), error: '' };
      const devices = await findDevices(u).catch(() => null);
      if (devices) upd.devices = devices;
      await db.MsUpdate.update(u.id, upd);
      const done = { ...u, ...upd };
      if (brief.importance !== 'low' || u.update_type !== 'fixes') {
        const n = devices ? ` Installed on ${devices.installed.length} of our devices${devices.waiting.length ? `, waiting on ${devices.waiting.length}` : ''}.` : '';
        await notify('Microsoft update brief', `${upd.headline}.${n}`, u.id);
      }
      const s = await loadMsSettings(sr);
      const fresh = Date.now() - Date.parse(u.release_date) < 14 * 86_400_000;   // no posts about last month's news
      if (opts.autoPost && fresh && s.auto_post && s.post_types.includes(u.update_type) && (u.kind === 'm365' || !devices || devices.installed.length + devices.waiting.length > 0)) {
        await makePost(done).catch((e) => db.MsUpdate.update(u.id, { error: `Brief written, but the post wasn't: ${(e as Error).message}` }));
      }
      return done;
    } catch (e) {
      await db.MsUpdate.update(u.id, { status: 'error', error: (e as Error).message.slice(0, 500) });
      throw e;
    }
  };

  try {
    if (body.action === 'check') {
      need(RUNNERS);
      const s = await loadMsSettings(sr);
      if (!s.enabled && !body.force) return Response.json({ success: true, disabled: true });
      const days = Math.min(Math.max(Number(body.days) || 35, 1), 120);
      const errors: string[] = [];
      const [win, off] = await Promise.all([
        windowsReleases(days).catch((e) => { errors.push(`Windows: ${e.message}`); return [] as Release[]; }),
        officeReleases(s.office_channels, days).catch((e) => { errors.push(`Microsoft 365: ${e.message}`); return [] as Release[]; }),
      ]);
      const all = [...win, ...off];
      const have = new Set<string>();
      for (let i = 0; i < all.length; i += 200) {
        for (const x of await db.MsUpdate.filter({ key: { $in: all.slice(i, i + 200).map((r) => r.key) } }, '-created_date', 1000)) have.add(x.key);
      }
      const f = await fleet();
      let added = 0;
      for (const r of all) {
        if (have.has(r.key)) continue;
        const ours = r.kind === 'm365' || !s.only_our_versions || !f.versions.size || r.versions.some((v) => f.versions.has(v));
        const relevant = ours && r.update_type !== 'hotpatch';
        await db.MsUpdate.create({ ...r, relevant, status: relevant ? 'new' : 'skipped', seen_by: [] });
        added++;
      }
      // Microsoft 365 services: one digest per week (last week, and this week so far).
      let service: any = null;
      const conn = await m365Conn(sr);
      if (conn) {
        try {
          const thisWeek = weekOf(new Date());
          const lastWeek = weekOf(new Date(thisWeek.start.getTime() - 86_400_000));
          service = { weeks: [] as string[] };
          for (const w of [lastWeek, thisWeek]) {
            const msgs = await messageCenter(conn, w.start, w.end);
            const ids = msgs.map((m: any) => m.id + m.lastModifiedDateTime).sort().join(',');
            const complete = w.end.getTime() <= Date.now();
            const title = `week of ${w.start.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`;
            const key = `m365svc:${w.key}`;
            const [have] = await db.MsUpdate.filter({ key });
            const sig = String(ids.length) + ':' + (await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ids)).then((h) => [...new Uint8Array(h)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')));
            const base = {
              key, kind: 'm365svc', title, product: 'Microsoft 365 services (Teams, Outlook, Exchange, SharePoint, OneDrive)', versions: [`Message Center ${w.key}`],
              builds: [], update_type: 'service', release_date: new Date(Math.min(Date.now(), w.end.getTime() - 1)).toISOString().slice(0, 10),
              week_start: w.start.toISOString(), week_end: w.end.toISOString(), url: 'https://admin.microsoft.com/Adminportal/Home#/MessageCenter', relevant: true, complete,
            };
            if (!have) { await db.MsUpdate.create({ ...base, status: 'new', kb: sig, messages: msgs.map(messageRow), seen_by: [] }); added++; }
            else if (have.kb !== sig) await db.MsUpdate.update(have.id, { ...base, status: 'new', kb: sig, messages: msgs.map(messageRow) });   // more posts since: write it again
            else if (complete && !have.complete) { await db.MsUpdate.update(have.id, { complete: true }); if (body.brief) await maybePost({ ...have, complete: true }); }
            service.weeks.push(`${w.key}: ${msgs.length} posts`);
          }
          await noteM365Result(sr, '');
        } catch (e) {
          errors.push(`Microsoft 365 services: ${(e as Error).message}`);
          await noteM365Result(sr, (e as Error).message);
        }
      }
      let briefed = 0;
      if (body.brief) {
        const todo = (await db.MsUpdate.filter({ status: 'new' }, 'release_date', 50)).slice(0, MAX_BRIEFS_PER_RUN);
        for (const u of todo) {
          try { await writeBrief(u, { autoPost: true }); briefed++; } catch (e) { errors.push(`${u.title}: ${(e as Error).message}`); }
        }
      }
      return Response.json({ success: true, found: all.length, added, briefed, errors, our_versions: [...f.versions].sort(), service });
    }

    if (body.action === 'brief') {
      need(RUNNERS);
      const u = await one(body.id);
      const done = await writeBrief(u, { autoPost: body.auto_post !== false && !u.briefed_at });
      return Response.json({ success: true, update: (await db.MsUpdate.filter({ id: done.id }))[0] });
    }

    if (body.action === 'devices') {
      need(RUNNERS);
      const u = await one(body.id);
      const devices = await findDevices(u);
      if (devices) await db.MsUpdate.update(u.id, { devices });
      return Response.json({ success: true, devices });
    }

    if (body.action === 'post') {
      need(POSTERS);
      const u = await one(body.id);
      if (u.status !== 'ready') return Response.json({ error: 'Write the brief first' }, { status: 400 });
      return Response.json({ success: true, post_id: await makePost(u) });
    }

    if (body.action === 'settings') {
      if (body.save) { need(['admin', 'manager']); return Response.json({ success: true, settings: await saveMsSettings(sr, body.save) }); }
      return Response.json({ success: true, settings: await loadMsSettings(sr), can_edit: ['admin', 'manager'].includes(user.role), m365: await m365Status(sr), is_admin: user.role === 'admin' });
    }

    if (body.action === 'm365_connect') {
      need(['admin']);
      const c = { tenant_id: String(body.tenant_id || '').trim(), client_id: String(body.client_id || '').trim(), secret: String(body.client_secret || '').trim() };
      if (!c.tenant_id || !/^[0-9a-f-]{36}$/i.test(c.client_id) || c.secret.length < 10) return Response.json({ error: 'Enter the Directory (tenant) ID, the Application (client) ID and the client secret value' }, { status: 400 });
      const t = await testM365(c);   // only saved if Microsoft accepts it
      await saveM365Conn(sr, c.tenant_id, c.client_id, c.secret);
      return Response.json({ success: true, ...t, m365: await m365Status(sr) });
    }
    if (body.action === 'm365_test') {
      need(RUNNERS);
      const c = await m365Conn(sr);
      if (!c) return Response.json({ error: 'Not connected' }, { status: 400 });
      try { const t = await testM365(c); await noteM365Result(sr, ''); return Response.json({ success: true, ...t, m365: await m365Status(sr) }); }
      catch (e) { await noteM365Result(sr, (e as Error).message); throw e; }
    }
    if (body.action === 'm365_disconnect') {
      need(['admin']);
      await clearM365Conn(sr);
      return Response.json({ success: true, m365: await m365Status(sr) });
    }

    if (body.action === 'seen') {
      const u = await one(body.id);
      if (!(u.seen_by || []).includes(user.email)) await db.MsUpdate.update(u.id, { seen_by: [...(u.seen_by || []), user.email] });
      return Response.json({ success: true });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: (e as any).status || 500 });
  }
});
