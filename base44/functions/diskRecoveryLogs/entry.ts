// Disk Recovery USB logs → ticket notes.
//
// The Send-DiskRecoveryLogs.ps1 script (run on the office PC when the recovery stick is plugged in)
// posts each finished session here: <base>.json (summary) and <base>.md (full log), where
// base = <TicketRef>_<yyyy-MM-dd>_<HHmm>_<Serial>. The Ticket Ref is everything before the first '_'.
//   - Ref in the name matches "ticket_ref" in the summary and a ticket has that number
//       → private note on the ticket (workflow status "DiskRecovery") with the full log attached.
//   - NOTICKET, a name/summary mismatch, no summary, or no such ticket
//       → kept as DiskRecoveryLog state "needs_matching" for staff to match by hand on /disk-recovery.
//
// Public (portal host) for the script, authorised by the x-diskrecovery-token header
// (DISKRECOVERY_INGEST_TOKEN). Staff actions need a signed-in user:
//   list, match { id, ticket_number }, dismiss { id }, restore { id }, file { id, which }, script (admin),
//   check { base_names }, register { ticket_id, note_id, sessions } (the ticket composer's Upload logfile button)
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const STATUS_NAME = 'DiskRecovery';
const MAX_BYTES = 20 * 1024 * 1024;
const NOTICKET = 'NOTICKET';
const SESSION_STATUS: Record<string, string> = {
  fixed: 'Fixed', 'partly-fixed': 'Partly fixed', escalated: 'Escalated to a technician', aborted: 'Aborted', 'in-progress': 'Did not finish',
};

const str = (v: unknown, max = 500) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);
const normRef = (v: unknown) => str(v, 60).replace(/^#/, '').trim().toUpperCase();
const list = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => str(x, 1000)).filter(Boolean).slice(0, 40);

function sameToken(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const when = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Plain-text note for the ticket's Communications & Notes, built from the .json summary. */
function noteText(rec: any, extra = '') {
  const s = rec.summary || {};
  const status = SESSION_STATUS[String(s.status || '').toLowerCase()] || str(s.status, 40) || 'Unknown';
  const lines: string[] = [`Disk Recovery session: ${status}`];
  const pc = [rec.pc_name || 'PC name not recorded', rec.serial ? `serial ${rec.serial}` : '', rec.windows].filter(Boolean).join(' · ');
  lines.push(pc);
  const time = [when(rec.started), rec.finished ? when(rec.finished).replace(/^.* /, '') : ''].filter(Boolean).join(' to ');
  lines.push([rec.technician ? `Technician: ${rec.technician}` : '', time].filter(Boolean).join(' · '));
  if (s.summary) lines.push('', str(s.summary, 2000));
  const section = (title: string, items: string[]) => { if (items.length) lines.push('', `${title}:`, ...items.map((i) => `• ${i}`)); };
  section('Findings', list(s.findings));
  section('What was done', list(s.actions));
  section('Still outstanding', list(s.outstanding));
  if (!rec.summary) lines.push('', 'No summary file came with this log; see the attached full log.');
  if (extra) lines.push('', extra);
  lines.push('', `Full log attached: ${rec.log_file_name}`);
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

async function findTicket(db: any, ref: string) {
  if (!ref) return null;
  const hits = await db.Ticket.filter({ ticket_number: ref }).catch(() => []);
  if (hits[0]) return hits[0];
  if (/^\d+$/.test(ref)) return (await db.Ticket.filter({ ticket_number: Number(ref) }).catch(() => []))[0] || null;
  return null;
}

async function postNote(db: any, rec: any, ticket: any, extra = '') {
  const note = await db.TicketNote.create({
    ticket_id: ticket.id,
    content: noteText(rec, extra),
    note_type: 'private',
    is_public: false,
    is_rich_text: false,
    workflow_status: STATUS_NAME,
    send_notification: 'none',
    author_name: rec.technician ? `Disk Recovery (${rec.technician})` : 'Disk Recovery',
    attachments: [{ name: rec.log_file_name, file_uri: rec.log_file_uri, size: rec.log_size || 0, kind: 'disk_recovery_log' }],
    disk_recovery_log_id: rec.id,
  });
  return note;
}

async function notifyAdmins(db: any, rec: any) {
  const users = await db.User.list().catch(() => []);
  await Promise.all(users.filter((u: any) => u.role === 'admin' && !u.disabled && u.email).map((u: any) =>
    db.Notification.create({
      user_email: u.email, type: 'general',
      title: 'Disk Recovery log needs matching to a ticket',
      message: `${rec.base_name}: ${rec.reason}`,
      link: `/disk-recovery?log=${rec.id}`, entity_type: 'DiskRecoveryLog', entity_id: rec.id, is_read: false,
    }).catch(() => {})));
}

async function upload(req: Request, db: any, integrations: any) {
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: 'Expected multipart form data' }, { status: 400 });
  const log = form.get('log');
  const summaryFile = form.get('summary');
  const base = str(form.get('base_name'), 200);
  if (!(log instanceof File)) return Response.json({ error: "No full log (field 'log')" }, { status: 400 });
  if (!base || /[\\/]/.test(base)) return Response.json({ error: 'Missing or bad base_name' }, { status: 400 });
  if (log.size > MAX_BYTES || (summaryFile instanceof File && summaryFile.size > MAX_BYTES)) return Response.json({ error: 'File too large' }, { status: 413 });

  // Already received (an earlier run posted it but couldn't move the files): nothing more to do.
  const existing = (await db.DiskRecoveryLog.filter({ base_name: base }).catch(() => []))[0];
  if (existing) return Response.json({ ok: true, duplicate: true, state: existing.state, ticket_number: existing.ticket_number || null, id: existing.id });

  let summary: any = null;
  let summaryError = '';
  if (summaryFile instanceof File) {
    try { summary = JSON.parse((await summaryFile.text()).replace(/^﻿/, '')); }
    catch { summaryError = 'the summary file is not valid JSON'; }
    if (summary && (typeof summary !== 'object' || Array.isArray(summary))) { summary = null; summaryError = 'the summary file is not a JSON object'; }
  }
  const sessionStatus = str(summary?.status, 40).toLowerCase();
  if (sessionStatus === 'in-progress' && form.get('stale') !== '1') {
    return Response.json({ error: 'Session still in progress', retry: true }, { status: 409 });
  }

  const refFromName = base.includes('_') ? normRef(base.slice(0, base.indexOf('_'))) : '';
  const refInSummary = summary ? normRef(summary.ticket_ref) : '';

  const logName = log.name || `${base}.md`;
  const logUp = await integrations.Core.UploadPrivateFile({ file: new File([await log.arrayBuffer()], logName, { type: 'text/markdown' }) });
  let summaryUri = '';
  if (summaryFile instanceof File) {
    const up = await integrations.Core.UploadPrivateFile({ file: new File([await summaryFile.arrayBuffer()], summaryFile.name || `${base}.json`, { type: 'application/json' }) });
    summaryUri = up.file_uri;
  }

  let reason = '';
  let ticket: any = null;
  if (!refFromName) reason = "the file name has no Ticket Ref (nothing before the first '_')";
  else if (refFromName === NOTICKET || refInSummary === NOTICKET) reason = 'the session was run with NOTICKET';
  else if (!summary) reason = summaryError ? `${summaryError}, so the Ticket Ref can't be checked` : "there is no summary (.json) file, so the Ticket Ref can't be checked";
  else if (!refInSummary) reason = `the summary has no ticket_ref (file name says ${refFromName})`;
  else if (refInSummary !== refFromName) reason = `the file name says ${refFromName} but the summary says ${refInSummary}`;
  else {
    ticket = await findTicket(db, refFromName);
    if (!ticket) reason = `no ticket numbered ${refFromName} was found`;
  }

  const rec = await db.DiskRecoveryLog.create({
    base_name: base,
    ref_from_name: refFromName,
    ref_in_summary: refInSummary,
    state: ticket ? 'posted' : 'needs_matching',
    reason: reason || null,
    session_status: sessionStatus || null,
    technician: str(summary?.technician, 120) || null,
    pc_name: str(summary?.pc_name, 120) || null,
    serial: str(summary?.serial, 120) || null,
    windows: str(summary?.windows, 200) || null,
    started: str(summary?.started, 40) || null,
    finished: str(summary?.finished, 40) || null,
    summary,
    log_file_uri: logUp.file_uri,
    log_file_name: logName,
    log_size: log.size,
    summary_file_uri: summaryUri || null,
    source_computer: str(form.get('computer'), 120) || null,
  });

  if (!ticket) {
    await notifyAdmins(db, rec);
    return Response.json({ ok: true, state: 'needs_matching', reason, id: rec.id });
  }
  const note = await postNote(db, rec, ticket, sessionStatus === 'in-progress' ? 'The session did not finish: the summary still says "in-progress".' : '');
  await db.DiskRecoveryLog.update(rec.id, { ticket_id: ticket.id, ticket_number: String(ticket.ticket_number), note_id: note.id, posted_at: new Date().toISOString() });
  return Response.json({ ok: true, state: 'posted', ticket_number: String(ticket.ticket_number), id: rec.id });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return Response.json({ error: 'POST only' }, { status: 405 });
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const db = sr.entities;

  // The USB script: token header, multipart upload.
  const token = req.headers.get('x-diskrecovery-token');
  if (token !== null) {
    if (!sameToken(token, Deno.env.get('DISKRECOVERY_INGEST_TOKEN') || '')) return Response.json({ error: 'Not authorised' }, { status: 401 });
    try { return await upload(req, db, sr.integrations); }
    catch (e) { console.error('diskRecoveryLogs upload failed:', e); return Response.json({ error: String((e as Error)?.message || e) }, { status: 500 }); }
  }

  // Staff in the PSA.
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Sign in first' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    switch (body.action) {
      case 'list': {
        const rows = await db.DiskRecoveryLog.list('-created_date', Math.min(Number(body.limit) || 200, 500));
        return Response.json({ logs: rows, token_configured: !!Deno.env.get('DISKRECOVERY_INGEST_TOKEN') });
      }
      case 'match': {
        const rec = await db.DiskRecoveryLog.get(String(body.id || ''));
        if (!rec) throw new Error('Log not found');
        if (rec.state === 'posted') throw new Error(`Already posted to ticket ${rec.ticket_number}`);
        const ticket = await findTicket(db, normRef(body.ticket_number));
        if (!ticket) throw new Error(`No ticket numbered ${normRef(body.ticket_number)}`);
        const who = user.full_name || user.email;
        const why = rec.reason ? ` (sent in unmatched because ${rec.reason})` : '';
        const note = await postNote(db, rec, ticket, `Matched to this ticket by hand by ${who}${why}.`);
        const patch = { state: 'posted', ticket_id: ticket.id, ticket_number: String(ticket.ticket_number), note_id: note.id, matched_by: who, posted_at: new Date().toISOString() };
        await db.DiskRecoveryLog.update(rec.id, patch);
        return Response.json({ ok: true, ...patch });
      }
      // The ticket composer's "Upload logfile" button: which of these sessions has the PSA already got?
      case 'check': {
        const names = (Array.isArray(body.base_names) ? body.base_names : []).map((n: unknown) => str(n, 200)).filter(Boolean).slice(0, 100);
        const known: Record<string, any> = {};
        for (const n of names) {
          const r = (await db.DiskRecoveryLog.filter({ base_name: n }).catch(() => []))[0];
          if (r) known[n] = { state: r.state, ticket_number: r.ticket_number || null };
        }
        return Response.json({ known });
      }
      // ...and after it has saved the note (with the logs attached), record each session as posted.
      case 'register': {
        const ticket = await db.Ticket.get(String(body.ticket_id || '')).catch(() => null);
        if (!ticket) throw new Error('Ticket not found');
        const note = await db.TicketNote.get(String(body.note_id || '')).catch(() => null);
        if (!note || note.ticket_id !== ticket.id) throw new Error('Note not found on this ticket');
        const who = user.full_name || user.email;
        const out: any[] = [];
        for (const ses of (Array.isArray(body.sessions) ? body.sessions : []).slice(0, 20)) {
          const base = str(ses?.base_name, 200);
          const logUri = str(ses?.log_file_uri, 300);
          if (!base || !logUri.startsWith('private/')) continue;
          const summary = ses?.summary && typeof ses.summary === 'object' && !Array.isArray(ses.summary) ? ses.summary : null;
          const refFromName = base.includes('_') ? normRef(base.slice(0, base.indexOf('_'))) : '';
          const fields = {
            state: 'posted', reason: null,
            ref_from_name: refFromName, ref_in_summary: summary ? normRef(summary.ticket_ref) : '',
            session_status: str(summary?.status, 40).toLowerCase() || null,
            technician: str(summary?.technician, 120) || null, pc_name: str(summary?.pc_name, 120) || null,
            serial: str(summary?.serial, 120) || null, windows: str(summary?.windows, 200) || null,
            started: str(summary?.started, 40) || null, finished: str(summary?.finished, 40) || null,
            summary, log_file_uri: logUri, log_file_name: str(ses?.log_file_name, 200) || `${base}.md`, log_size: Number(ses?.log_size) || 0,
            summary_file_uri: str(ses?.summary_file_uri, 300).startsWith('private/') ? str(ses.summary_file_uri, 300) : null,
            source_computer: 'Ticket page (Upload logfile)',
            ticket_id: ticket.id, ticket_number: String(ticket.ticket_number), note_id: note.id,
            matched_by: who, posted_at: new Date().toISOString(),
          };
          const existing = (await db.DiskRecoveryLog.filter({ base_name: base }).catch(() => []))[0];
          // A session waiting to be matched by hand is now matched; one already on a ticket is left alone.
          if (existing && existing.state === 'posted') { out.push({ base_name: base, duplicate: true, ticket_number: existing.ticket_number }); continue; }
          const rec = existing ? await db.DiskRecoveryLog.update(existing.id, fields) : await db.DiskRecoveryLog.create({ base_name: base, ...fields });
          out.push({ base_name: base, id: rec?.id || existing?.id });
        }
        if (out.length === 1 && out[0].id) await db.TicketNote.update(note.id, { disk_recovery_log_id: out[0].id }).catch(() => {});
        return Response.json({ ok: true, sessions: out });
      }
      case 'dismiss':
      case 'restore': {
        const rec = await db.DiskRecoveryLog.get(String(body.id || ''));
        if (!rec) throw new Error('Log not found');
        if (rec.state === 'posted') throw new Error('This log is already on a ticket');
        await db.DiskRecoveryLog.update(rec.id, { state: body.action === 'dismiss' ? 'dismissed' : 'needs_matching' });
        return Response.json({ ok: true });
      }
      case 'file': {
        const rec = await db.DiskRecoveryLog.get(String(body.id || ''));
        const uri = body.which === 'summary' ? rec?.summary_file_uri : rec?.log_file_uri;
        if (!uri) throw new Error('File not found');
        const { signed_url } = await sr.integrations.Core.CreateFileSignedUrl({ file_uri: uri, expires_in: 300 });
        return Response.json({ url: signed_url });
      }
      case 'script': {
        if (user.role !== 'admin') throw new Error('Only an admin can download the script (it contains the upload token)');
        const tok = Deno.env.get('DISKRECOVERY_INGEST_TOKEN') || '';
        if (!tok) throw new Error('DISKRECOVERY_INGEST_TOKEN is not set on the server');
        const host = (Deno.env.get('PUBLIC_HOSTS') || '').split(',').map((s) => s.trim()).filter(Boolean)[0];
        const appUrl = (Deno.env.get('PUBLIC_APP_URL') || (host ? `https://${host}` : '')).replace(/\/+$/, '');
        const template = await Deno.readTextFile(new URL('./Send-DiskRecoveryLogs.ps1', import.meta.url));
        const psq = (v: string) => v.replace(/'/g, "''");
        const content = template
          .replace("'__PSA_UPLOAD_URL__'", `'${psq(`${appUrl}/functions/diskRecoveryLogs`)}'`)
          .replace("'__PSA_UPLOAD_TOKEN__'", `'${psq(tok)}'`);
        return Response.json({ filename: 'Send-DiskRecoveryLogs.ps1', content });
      }
      default:
        return Response.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (e) {
    return Response.json({ error: String((e as Error)?.message || e) }, { status: 400 });
  }
});
