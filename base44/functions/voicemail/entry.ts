import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Voicemails added by hand: staff upload the audio on a client or ticket, it is stored privately,
// logged to the client's comms log (channel Voicemail) and, if a ticket is given, as a private
// ticket note. The audio is transcribed with Whisper when OPENAI_API_KEY is set.
//   add         { client_id?, ticket_id?, file_uri, file_name, caller?, received_at?, note? }
//   play        { log_id } | { note_id }   → short-lived signed URL for the audio
//   transcribe  { log_id }                 → retry the transcript
//   clear       { log_id } | { note_id }, undo?  → mark a network voicemail as listened to/cleared
//               (the comms entry and its ticket note together), which hides the Listen button

const STAFF = ['admin', 'manager', 'technician', 'billing', 'sales'];
const AUDIO = /\.(mp3|wav|m4a|mp4|ogg|oga|opus|flac|aac|amr|webm|mpga)$/i;
const WHISPER = /\.(mp3|wav|m4a|mp4|ogg|oga|flac|webm|mpga)$/i;

const clientName = (c: any) => c ? (c.company_name || `${c.first_name || ''} ${c.last_name || ''}`.trim()) : '';
const ukWhen = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function noteText(log: any) {
  const head = `Voicemail from ${log.contact_name || 'unknown caller'} (received ${ukWhen(log.sent_at)})`;
  const extra = log.subject_note ? `\n${log.subject_note}` : '';
  const t = log.transcript_status === 'done' ? `\n\n"${log.transcript || '(no speech)'}"`
    : log.transcript_status === 'failed' ? '\n\n(Transcript not available. Use Play to listen.)'
    : log.transcript_status === 'skipped' ? '\n\n(This audio format can\'t be transcribed. Use Play to listen.)'
    : '\n\n(Transcribing…)';
  return head + extra + t;
}

async function transcribe(b: any, log: any) {
  if (!WHISPER.test(log.voicemail_file_name || log.voicemail_file_uri || '')) {
    return { transcript_status: 'skipped', transcript_error: 'Format not supported for transcription (use mp3, m4a, wav, ogg or webm).' };
  }
  try {
    const { signed_url } = await b.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: log.voicemail_file_uri, expires_in: 600 });
    const r = await b.asServiceRole.integrations.Core.TranscribeAudio({ audio_url: signed_url });
    const text = String(typeof r === 'string' ? r : r?.text || '').trim();
    return { transcript: text, transcript_status: 'done', transcript_error: null };
  } catch (e) {
    const msg = (e as any)?.response?.data?.error || (e as Error).message || 'Transcription failed';
    return { transcript_status: 'failed', transcript_error: String(msg).slice(0, 300) };
  }
}

// Keep the log body and any ticket note in step with the transcript.
async function applyTranscript(b: any, log: any, t: any) {
  const updated = { ...log, ...t };
  const body = updated.transcript_status === 'done' ? (updated.transcript || '(no speech)') + (log.subject_note ? `\n\nNote: ${log.subject_note}` : '')
    : (log.subject_note || '');
  await b.asServiceRole.entities.ClientCommsLog.update(log.id, { ...t, body });
  const notes = await b.asServiceRole.entities.TicketNote.filter({ comms_log_id: log.id }).catch(() => []);
  for (const n of notes) await b.asServiceRole.entities.TicketNote.update(n.id, { content: noteText(updated) }).catch(() => {});
  return { ...updated, body };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user || !STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const action = body.action;

  if (action === 'add') {
    const file_uri = String(body.file_uri || '');
    const file_name = String(body.file_name || file_uri.split('/').pop() || '');
    if (!file_uri.startsWith('private/') || file_uri.includes('..') || !AUDIO.test(file_uri)) {
      return Response.json({ success: false, error: 'Upload an audio file (mp3, m4a, wav, ogg, amr…).' });
    }
    let ticket: any = null, client: any = null;
    if (body.ticket_id) {
      ticket = await b.asServiceRole.entities.Ticket.get(body.ticket_id).catch(() => null);
      if (!ticket) return Response.json({ success: false, error: 'Ticket not found.' });
    }
    const clientId = body.client_id || ticket?.client_id;
    if (clientId) client = await b.asServiceRole.entities.Client.get(clientId).catch(() => null);
    if (!client && !ticket) return Response.json({ success: false, error: 'Choose a client or ticket.' });

    const caller = String(body.caller || '').trim();
    const received = body.received_at && !isNaN(Date.parse(body.received_at)) ? new Date(body.received_at).toISOString() : new Date().toISOString();
    const subject_note = String(body.note || '').trim();
    const contact = [clientName(client), caller].filter(Boolean).join(' · ') || 'Unknown caller';

    let log = await b.asServiceRole.entities.ClientCommsLog.create({
      ...(client ? { client_id: client.id } : {}),
      channel: 'Voicemail', direction: 'Inbound',
      subject: `Voicemail from ${caller || clientName(client) || 'unknown caller'}${ticket ? ` (ticket #${ticket.ticket_number})` : ''}`,
      body: subject_note, sent_at: received, sent_by: user.email, contact_name: contact, source: 'Manual',
      ...(ticket ? { related_entity_type: 'Ticket', related_entity_id: ticket.id } : {}),
      voicemail_file_uri: file_uri, voicemail_file_name: file_name, transcript_status: 'pending',
    });
    log = { ...log, subject_note };
    if (ticket) {
      await b.asServiceRole.entities.TicketNote.create({
        ticket_id: ticket.id, note_type: 'voicemail', is_public: false, send_notification: 'none',
        author_name: user.full_name || user.email, recipient_name: '', comms_log_id: log.id,
        content: noteText({ ...log, contact_name: caller || clientName(client) }),
      });
    }
    const t = await transcribe(b, log);
    const done = await applyTranscript(b, { ...log, contact_name: caller || clientName(client) }, t);
    return Response.json({ success: true, log_id: log.id, transcript_status: done.transcript_status, transcript_error: done.transcript_error || null });
  }

  if (action === 'clear') {
    let log: any = null, note: any = null;
    if (body.note_id) {
      note = await b.asServiceRole.entities.TicketNote.get(body.note_id).catch(() => null);
      if (!note || note.note_type !== 'voicemail') return Response.json({ success: false, error: 'Voicemail note not found.' });
      if (note.alert_log_id) log = await b.asServiceRole.entities.ClientCommsLog.get(note.alert_log_id).catch(() => null);
    } else if (body.log_id) {
      log = await b.asServiceRole.entities.ClientCommsLog.get(body.log_id).catch(() => null);
      if (!log || log.channel !== 'Voicemail') return Response.json({ success: false, error: 'Voicemail not found.' });
    }
    if (!log && !note) return Response.json({ success: false, error: 'Voicemail not found.' });
    const patch = body.undo
      ? { voicemail_cleared_at: null, voicemail_cleared_by: null }
      : { voicemail_cleared_at: new Date().toISOString(), voicemail_cleared_by: user.full_name || user.email };
    const notes = log ? await b.asServiceRole.entities.TicketNote.filter({ alert_log_id: log.id }).catch(() => []) : [];
    if (note && !notes.some((n: any) => n.id === note.id)) notes.push(note);
    if (log) await b.asServiceRole.entities.ClientCommsLog.update(log.id, patch);
    for (const n of notes) await b.asServiceRole.entities.TicketNote.update(n.id, patch).catch(() => {});
    return Response.json({ success: true, ...patch });
  }

  if (action === 'play' || action === 'transcribe') {
    let log: any = null;
    if (body.log_id) log = await b.asServiceRole.entities.ClientCommsLog.get(body.log_id).catch(() => null);
    else if (body.note_id) {
      const note = await b.asServiceRole.entities.TicketNote.get(body.note_id).catch(() => null);
      if (note?.comms_log_id) log = await b.asServiceRole.entities.ClientCommsLog.get(note.comms_log_id).catch(() => null);
    }
    if (!log?.voicemail_file_uri) return Response.json({ success: false, error: 'Voicemail not found.' });

    if (action === 'play') {
      const { signed_url } = await b.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: log.voicemail_file_uri, expires_in: 900 });
      return Response.json({ success: true, url: signed_url, file_name: log.voicemail_file_name });
    }
    const caller = String(log.subject || '').replace(/^Voicemail from /, '').replace(/ \(ticket #.*\)$/, '');
    // Recover any staff note that was kept after the transcript.
    const subject_note = log.transcript_status === 'done' ? (String(log.body || '').split('\n\nNote: ')[1] || '') : String(log.body || '');
    const t = await transcribe(b, log);
    const done = await applyTranscript(b, { ...log, contact_name: caller, subject_note }, t);
    return Response.json({ success: done.transcript_status === 'done', transcript: done.transcript || '', transcript_status: done.transcript_status, error: done.transcript_error || null });
  }

  return Response.json({ error: 'Unknown action' }, { status: 400 });
});
