// AI Recommendations on a ticket: a resolution plan built from everything on the ticket, not just
// its title and description. It reads the ticket, client and device, every note in Communications &
// Notes (oldest first), text attachments on notes (e.g. Disk Recovery session logs, with their
// summaries), photos in notes, and the ticket's attached photos/PDFs/text files.
//   { action: "get", ticket_id }     → the latest saved plan (or null)
//   { action: "analyse", ticket_id } → builds a new plan, saves it as TicketAIPlan, returns it
// Signed-in staff only.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const MAX_NOTES = 80;
const MAX_NOTE_CHARS = 4000;
const LIMITS = { text: 8, image: 8, pdf: 3 };
const TEXT_EXT = /\.(md|markdown|txt|log|json|csv)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
const PDF_EXT = /\.pdf$/i;

// Files are read straight from the PSA's own store (server/lib/files.ts fetchFileBytes reads URLs
// under the app URL from disk), so point any PSA file link at the app URL, and skip missing files.
const APP_URL = (Deno.env.get('APP_URL') || '').replace(/\/+$/, '');
const DATA_DIR = Deno.env.get('DATA_DIR') || '/data';
async function localFileUrl(url: string): Promise<string | null> {
  const m = String(url || '').match(/\/files\/((?:public|private)\/[A-Za-z0-9]+\/[^/?#]+)/);
  if (!m || !APP_URL) return null;
  const rel = decodeURIComponent(m[1]);
  if (rel.includes('..')) return null;
  try { const st = await Deno.stat(`${DATA_DIR}/uploads/${rel}`); if (!st.isFile || st.size > 20 * 1024 * 1024) return null; } catch { return null; }
  return `${APP_URL}/files/${m[1]}${url.includes('?') ? url.slice(url.indexOf('?')) : ''}`;
}

// Plans saved to the notes with "Add plan to notes" (AIPlanSection planText) aren't evidence: skip them.
const isSavedPlan = (n: any) => String(n?.content || '').startsWith('AI resolution plan');

const kindOf = (name: string) => TEXT_EXT.test(name) ? 'text' : IMAGE_EXT.test(name) ? 'image' : PDF_EXT.test(name) ? 'pdf' : null;
const fileName = (s: string) => decodeURIComponent(String(s || '').split('?')[0].split('/').pop() || 'file');

/** Plain text from a note (rich-text notes are HTML). Images become [photo N] markers. */
function noteText(n: any, photoMarker: (url: string) => string) {
  let t = String(n.content || '');
  t = t.replace(/<img[^>]*src=["']([^"']+)["'][^>]*>/gi, (_m, u) => photoMarker(u));
  t = t.replace(/!\[\]\(([^)]+)\)/g, (_m, u) => photoMarker(u));
  if (n.is_rich_text || /<\/?(p|div|br|span|table)\b/i.test(t)) {
    t = t.replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  }
  t = t.replace(/\n{3,}/g, '\n\n').trim();
  return t.length > MAX_NOTE_CHARS ? `${t.slice(0, MAX_NOTE_CHARS)} …[cut]` : t;
}

const NOTE_LABEL: Record<string, string> = {
  private: 'Private note', public: 'Public note (customer can see)', sms: 'SMS to customer', email: 'Email to customer',
  call: 'Phone call', voicemail: 'Voicemail', parts_approval: 'Parts approval request',
};

const SCHEMA = {
  type: 'object',
  properties: {
    situation: { type: 'string', description: "2-4 sentences: where the job stands now, from everything on the ticket." },
    diagnosis: { type: 'string', description: 'The most likely root cause and why, citing the evidence (notes, log lines).' },
    likely_causes: {
      type: 'array', description: 'Candidate causes, most likely first.',
      items: { type: 'object', properties: {
        cause: { type: 'string' }, likelihood: { type: 'string', enum: ['high', 'medium', 'low'] }, evidence: { type: 'string' },
      }, required: ['cause', 'likelihood'] },
    },
    already_done: { type: 'array', items: { type: 'string' }, description: 'Checks and fixes already done according to the notes/logs (so they are not repeated).' },
    plan: {
      type: 'array', description: 'Ordered steps to resolve the issue, starting from where the job is now.',
      items: { type: 'object', properties: {
        step: { type: 'string', description: 'Short imperative title.' },
        details: { type: 'string', description: 'How to do it: exact commands, settings or menu paths where useful.' },
        verify: { type: 'string', description: 'How to tell it worked, or what to do if it did not.' },
        risk: { type: 'string', enum: ['none', 'low', 'high'], description: 'high = could lose data or stop the PC booting.' },
        needs_customer_ok: { type: 'boolean', description: 'True if the customer must agree first (cost, data risk, reinstall, parts).' },
        who: { type: 'string', enum: ['technician', 'customer', 'third_party'] },
        est_minutes: { type: 'number' },
      }, required: ['step', 'details'] },
    },
    backup_first: { type: 'boolean', description: 'True if the customer data should be backed up or the drive cloned before the plan starts.' },
    questions_for_customer: { type: 'array', items: { type: 'string' } },
    parts_needed: { type: 'array', items: { type: 'string' } },
    estimated_time: { type: 'string', description: 'Total hands-on time for the remaining plan, e.g. "1-2 hours".' },
    escalate: { type: 'boolean' },
    escalation_reason: { type: 'string' },
    customer_update: { type: 'string', description: 'A short, friendly plain-English update that could be sent to the customer (no jargon, no internal detail).' },
  },
  required: ['situation', 'diagnosis', 'plan'],
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return Response.json({ error: 'POST only' }, { status: 405 });
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Sign in first' }, { status: 401 });
  const sr = base44.asServiceRole;
  const db = sr.entities;
  const body = await req.json().catch(() => ({}));
  const ticketId = String(body.ticket_id || '');

  try {
    const ticket = await db.Ticket.get(ticketId).catch(() => null);
    if (!ticket) throw new Error('Ticket not found');

    if (body.action === 'get') {
      const [latest, newestNote] = await Promise.all([
        db.TicketAIPlan.filter({ ticket_id: ticket.id }, '-created_date', 1).then((r: any[]) => r[0] || null).catch(() => null),
        db.TicketNote.filter({ ticket_id: ticket.id }, '-created_date', 10).then((r: any[]) => r.find((n) => !isSavedPlan(n)) || null).catch(() => null),
      ]);
      // Notes added (or the ticket changed) since the plan was made → the UI suggests re-analysing.
      const stale = !!latest && ((newestNote && newestNote.created_date > latest.created_date) || (ticket.updated_date && ticket.updated_date > latest.created_date && ticket.status !== latest.plan?._status));
      return Response.json({ plan: latest, stale: !!stale });
    }
    if (body.action !== 'analyse') return Response.json({ error: 'Unknown action' }, { status: 400 });

    const [client, asset, notesDesc, repairs, drLogs] = await Promise.all([
      ticket.client_id ? db.Client.get(ticket.client_id).catch(() => null) : null,
      ticket.asset_id ? db.Asset.get(ticket.asset_id).catch(() => null) : null,
      db.TicketNote.filter({ ticket_id: ticket.id }, '-created_date', MAX_NOTES).catch(() => []),
      db.ThirdPartyRepair.filter({ ticket_id: ticket.id }).catch(() => []),
      db.DiskRecoveryLog.filter({ ticket_id: ticket.id }).catch(() => []),
    ]);
    const notes = [...notesDesc].filter((n: any) => !isSavedPlan(n)).reverse();

    // ---- files to read: note attachments, photos in notes, ticket attachments
    const files: { url: string; name: string; kind: string; where: string }[] = [];
    const skipped: string[] = [];
    const counts: Record<string, number> = { text: 0, image: 0, pdf: 0 };
    const seen = new Set<string>();
    const ownFiles = (u: string) => /\/files\/(public|private)\//.test(u);
    const addFile = async (f: { url?: string; file_uri?: string; name: string; where: string }) => {
      const key = f.file_uri || f.url || '';
      if (!key || seen.has(key)) return null;
      seen.add(key);
      const kind = kindOf(f.name);
      if (!kind) { skipped.push(`${f.name} (${f.where}): file type not read`); return null; }
      if (counts[kind] >= (LIMITS as any)[kind]) { skipped.push(`${f.name} (${f.where}): too many ${kind} files`); return null; }
      let url = f.url || '';
      if (f.file_uri) url = (await sr.integrations.Core.CreateFileSignedUrl({ file_uri: f.file_uri, expires_in: 600 })).signed_url;
      const local = ownFiles(url) ? await localFileUrl(url) : null;
      if (!local) { skipped.push(`${f.name} (${f.where}): ${ownFiles(url) ? 'file missing' : 'not stored in the PSA'}`); return null; }
      url = local;
      counts[kind]++;
      files.push({ url, name: f.name, kind, where: f.where });
      return files.length;
    };

    const photoRefs = new Map<string, string>();
    const pendingPhotos: { url: string; where: string }[] = [];
    const noteLines: string[] = [];
    for (const [i, n] of notes.entries()) {
      const where = `note ${i + 1}`;
      const marker = (u: string) => {
        if (!photoRefs.has(u)) { photoRefs.set(u, `[photo: ${fileName(u)}]`); pendingPhotos.push({ url: u, where }); }
        return photoRefs.get(u)!;
      };
      const type = n.send_status === 'received' && n.note_type === 'sms' ? 'SMS reply from customer' : (NOTE_LABEL[n.note_type] || n.note_type || 'Note');
      const when = new Date(n.created_date).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      const head = [`Note ${i + 1}`, when, type, n.author_name ? `by ${n.author_name}` : '', n.recipient_name ? `to ${n.recipient_name}` : '', n.workflow_status ? `status → ${n.workflow_status}` : '']
        .filter(Boolean).join(' · ');
      let text = noteText(n, marker);
      const atts = Array.isArray(n.attachments) ? n.attachments : [];
      for (const a of atts) {
        const name = a.name || fileName(a.file_uri || a.url);
        await addFile({ url: a.url, file_uri: a.file_uri, name, where });
        text += `\n[attached: ${name}]`;
      }
      noteLines.push(`--- ${head}\n${text || '(no text)'}`);
    }
    // Disk Recovery summaries for logs on this ticket (structured findings/actions/outstanding).
    for (const l of drLogs) {
      if (l.summary_file_uri) await addFile({ file_uri: l.summary_file_uri, name: `${l.base_name}.json`, where: 'Disk Recovery summary' });
      if (l.log_file_uri) await addFile({ file_uri: l.log_file_uri, name: l.log_file_name || `${l.base_name}.md`, where: 'Disk Recovery log' });
    }
    for (const p of pendingPhotos) await addFile({ url: p.url, name: fileName(p.url), where: p.where });
    for (const a of (Array.isArray(ticket.file_attachments) ? ticket.file_attachments : [])) {
      await addFile({ url: a.url, file_uri: a.file_uri, name: a.name || fileName(a.url), where: 'ticket attachments' });
    }

    // ---- prompt
    const clientName = client ? (client.company_name || [client.first_name, client.last_name].filter(Boolean).join(' ') || client.name) : '';
    const device = asset ? [asset.name, asset.manufacturer, asset.model, asset.os, asset.os_version, asset.serial_number ? `serial ${asset.serial_number}` : '', asset.asset_type].filter(Boolean).join(' · ') : '';
    const parts = (Array.isArray(ticket.parts) ? ticket.parts : []).map((p: any) => `${p.name || p.description || p.product_name || 'item'}${p.quantity ? ` ×${p.quantity}` : ''}`);
    const fileList = files.map((f, i) => `${i + 1}. ${f.name} (${f.kind}, from ${f.where})`).join('\n');

    const prompt = `You are a senior IT support technician at a small UK IT support company. Work out how to resolve this ticket and write a practical plan for the technician.

Use EVERYTHING below: the ticket, every note in Communications & Notes (oldest first; later notes may supersede earlier ones), and the attached files (logs, summaries, photos, PDFs), which are included above this message. Base the diagnosis on evidence and say what the evidence is. Do not repeat checks or fixes the notes/logs show were already done; start the plan from where the job is now. If the notes show the issue is already fixed, say so and make the plan the remaining wrap-up steps (testing, customer sign-off). Prefer non-destructive steps first; flag anything that risks data, needs a reinstall, costs money or needs parts as needing the customer's OK. If key information is missing, put the questions to ask in questions_for_customer rather than guessing.

TICKET #${ticket.ticket_number}
Title: ${ticket.title || ''}
Type: ${ticket.ticket_type || ''} · Priority: ${ticket.priority || ''} · Status: ${ticket.status || ''}
Client: ${clientName || 'unknown'}
Device: ${device || 'not recorded'}
Description:
${String(ticket.description || 'No description provided').slice(0, 6000)}
${parts.length ? `\nParts/services on the ticket: ${parts.join(', ')}` : ''}${repairs.length ? `\nSent to third party: ${repairs.map((r: any) => `${r.vendor_name} (${r.status})`).join(', ')}` : ''}

COMMUNICATIONS & NOTES (${notes.length}${notesDesc.length >= MAX_NOTES ? `, latest ${MAX_NOTES} only` : ''}):
${noteLines.join('\n\n') || '(none)'}

ATTACHED FILES INCLUDED ABOVE:
${fileList || '(none)'}${skipped.length ? `\nNot included: ${skipped.join('; ')}` : ''}`;

    const plan = await sr.integrations.Core.InvokeLLM({ prompt, response_json_schema: SCHEMA, file_urls: files.map((f) => f.url) });
    if (!plan || !plan.diagnosis) throw new Error('The AI did not return a plan. Try again.');

    const latestNoteAt = notes[notes.length - 1]?.created_date || null;
    const rec = await db.TicketAIPlan.create({
      ticket_id: ticket.id, plan: { ...plan, _status: ticket.status },
      sources: { notes: notes.length, files: files.map((f) => ({ name: f.name, kind: f.kind, where: f.where })), skipped, latest_note_at: latestNoteAt },
      model: Deno.env.get('LLM_MODEL') || 'claude-sonnet-5-5',
      requested_by: user.full_name || user.email,
    });
    return Response.json({ plan: rec });
  } catch (e) {
    console.error('ticketAIPlan failed:', e);
    return Response.json({ error: String((e as Error)?.message || e) }, { status: 400 });
  }
});
