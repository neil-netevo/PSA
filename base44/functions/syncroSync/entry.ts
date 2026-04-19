import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

const STATUS_MAP = {
  'New': 'New', 'In Progress': 'Assigned', 'Waiting on Customer': 'Waiting on Client',
  'Resolved': 'Resolved', 'Finished': 'Resolved', 'Customer Reply': 'Assigned',
  'Scheduled': 'Assigned', 'Waiting for Parts': 'Waiting on Client',
};

const PRIORITY_MAP = {
  'Critical': 'Critical', 'High': 'High', 'Medium': 'Medium', 'Low': 'Low',
  'Normal': 'Normal',
};

function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getNoteType(comment) {
  if (comment.hidden) return 'private';
  if (comment.sms_body || comment.tech === 'sms') return 'sms';
  if (comment.destination_emails && comment.destination_emails.length > 0) return 'email';
  return 'public';
}

function mapTicketType(syncroType) {
  if (!syncroType) return 'Break/Fix Onsite';
  const typeStr = typeof syncroType === 'object' ? (syncroType?.name || '') : String(syncroType);
  const lower = typeStr.toLowerCase();
  if (lower.includes('managed') || lower.includes('rmm')) return 'Managed Services';
  if (lower.includes('workshop') || lower.includes('repair') || lower.includes('bench')) return 'Workshop Repair';
  if (lower.includes('project')) return 'Projects';
  if (lower.includes('onboard')) return 'Onboarding';
  if (lower.includes('internal')) return 'Internal IT';
  return 'Break/Fix Onsite';
}

// Save/load sync progress via AppSetting
async function getSyncProgress(base44) {
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ name: 'syncro_sync_progress' });
    if (settings[0]?.value) return JSON.parse(settings[0].value);
  } catch (_) {}
  return { lastCompletedPage: 0, totalPages: null };
}

async function saveSyncProgress(base44, data) {
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ name: 'syncro_sync_progress' });
    const payload = { name: 'syncro_sync_progress', value: JSON.stringify(data) };
    if (settings[0]) {
      await base44.asServiceRole.entities.AppSetting.update(settings[0].id, payload);
    } else {
      await base44.asServiceRole.entities.AppSetting.create(payload);
    }
  } catch (_) {}
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const apiKey = Deno.env.get('SYNCRO_API_KEY');
    const subdomain = Deno.env.get('SYNCRO_SUBDOMAIN');
    if (!apiKey || !subdomain) {
      return Response.json({ error: 'SYNCRO_API_KEY and SYNCRO_SUBDOMAIN must be set' }, { status: 400 });
    }

    const base = SYNCRO_BASE(subdomain);
    const body = await req.json().catch(() => ({}));
    const { mode = 'tickets' } = body;

    if (mode === 'tickets') {
      // Resume from last completed page
      let { page } = body;
      if (!page) {
        const progress = await getSyncProgress(base44);
        page = (progress.lastCompletedPage || 0) + 1;
      }
      return await syncTicketsPage(base44, base, apiKey, page);
    }

    if (mode === 'getProgress') {
      const progress = await getSyncProgress(base44);
      return Response.json(progress);
    }

    if (mode === 'resetProgress') {
      await saveSyncProgress(base44, { lastCompletedPage: 0, totalPages: null });
      return Response.json({ ok: true });
    }

    if (mode === 'fixDates') {
      return await fixTicketDates(base44, base, apiKey);
    }

    return Response.json({ error: `Unknown mode: ${mode}` }, { status: 400 });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});

async function syncTicketsPage(base44, base, apiKey, page) {
  const perPage = 25;

  // Fetch the page of ticket summaries from Syncro first
  const listUrl = `${base}/tickets?api_key=${apiKey}&page=${page}&per_page=${perPage}`;
  const listResp = await fetch(listUrl);
  const listData = await listResp.json();

  const ticketSummaries = listData.tickets || [];
  const totalPages = listData.meta?.total_pages || 1;
  const hasMore = page < totalPages;

  if (ticketSummaries.length === 0) {
    await saveSyncProgress(base44, { lastCompletedPage: page, totalPages });
    return Response.json({ ticketsCreated: 0, ticketsUpdated: 0, notesCreated: 0, totalPages, hasMore, page, errors: [] });
  }

  // Collect unique customer IDs from this page only
  const customerIds = [...new Set(ticketSummaries.map(s => String(s.customer_id)).filter(Boolean))];
  const syncroTicketIds = ticketSummaries.map(s => String(s.id));

  // Load only clients matching this page's customer IDs (small targeted queries)
  const clientRefMap = {};
  for (const custId of customerIds) {
    try {
      const matches = await base44.asServiceRole.entities.Client.filter({ client_ref: custId });
      if (matches[0]) clientRefMap[custId] = matches[0].id;
      await sleep(50);
    } catch (_) {}
  }

  // Check which of this page's syncro ticket IDs already exist — one query per ticket number
  // We store syncro_id inside custom_fields so we filter by ticket_number (which equals syncro number)
  // and also build a number->syncroId map for the detail fetch
  const summaryNumberMap = {};
  for (const s of ticketSummaries) summaryNumberMap[String(s.number)] = String(s.id);

  const syncroIdMap = {}; // syncro_id string -> existing base44 ticket
  for (const ticketNumber of Object.keys(summaryNumberMap)) {
    try {
      const matches = await base44.asServiceRole.entities.Ticket.filter({ ticket_number: ticketNumber });
      if (matches[0]) syncroIdMap[summaryNumberMap[ticketNumber]] = matches[0];
      await sleep(50);
    } catch (_) {}
  }

  let ticketsCreated = 0;
  let ticketsUpdated = 0;
  let notesCreated = 0;
  const errors = [];

  for (const summary of ticketSummaries) {
    try {
      await sleep(150); // breathing room between each ticket
      const detailResp = await fetch(`${base}/tickets/${summary.id}?api_key=${apiKey}`);
      const detailData = await detailResp.json();
      const t = detailData.ticket;
      if (!t) continue;

      const syncroId = String(t.id);
      const clientId = clientRefMap[String(t.customer_id)] || null;

      const ticketData = {
        ticket_number: String(t.number),
        title: t.subject || 'Untitled',
        description: t.problem_type || '',
        ticket_type: mapTicketType(t.ticket_type),
        status: STATUS_MAP[t.status] || t.status || 'New',
        priority: PRIORITY_MAP[t.priority] || 'Normal',
        client_id: clientId,
        due_date: t.due_date || null,
        resolved_date: t.resolved_at || null,
        assigned_to: t.user?.name || String(t.user_id || ''),
        custom_fields: {
          syncro_id: t.id,
          syncro_customer_id: t.customer_id,
          syncro_user_id: t.user_id,
          syncro_created_at: t.created_at || null,
          syncro_updated_at: t.updated_at || null,
        },
      };

      let base44TicketId;
      const existing = syncroIdMap[syncroId];

      if (existing) {
        await base44.asServiceRole.entities.Ticket.update(existing.id, ticketData);
        base44TicketId = existing.id;
        ticketsUpdated++;
      } else {
        const created = await base44.asServiceRole.entities.Ticket.create(ticketData);
        base44TicketId = created.id;
        syncroIdMap[syncroId] = created;
        ticketsCreated++;
      }

      // Sync comments → TicketNotes (dedup by syncro_comment_id)
      if (t.comments && t.comments.length > 0) {
        const existingNotes = await base44.asServiceRole.entities.TicketNote.filter({ ticket_id: base44TicketId });
        const existingCommentIds = new Set(existingNotes.map(n => n.syncro_comment_id).filter(Boolean));

        const sorted = [...t.comments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

        for (const comment of sorted) {
          if (existingCommentIds.has(String(comment.id))) continue;

          const bodyText = comment.is_rich_text ? stripHtml(comment.body) : (comment.body || '');
          if (!bodyText.trim()) continue;

          const noteType = getNoteType(comment);

          await base44.asServiceRole.entities.TicketNote.create({
            ticket_id: base44TicketId,
            content: bodyText,
            note_type: noteType,
            is_public: !comment.hidden,
            author_name: comment.tech || 'Syncro',
            syncro_comment_id: String(comment.id),
            syncro_created_at: comment.created_at || null,
            recipient_address: Array.isArray(comment.destination_emails)
              ? comment.destination_emails.join(', ')
              : (comment.destination_emails || ''),
          });
          notesCreated++;
          await sleep(120);
        }
      }

    } catch (e) {
      errors.push(`Ticket ${summary.id}: ${e.message}`);
    }
  }

  // Save progress
  await saveSyncProgress(base44, { lastCompletedPage: page, totalPages });

  return Response.json({ ticketsCreated, ticketsUpdated, notesCreated, totalPages, hasMore, page, errors });
}

/**
 * Fix dates on already-imported tickets by fetching their original created_at from Syncro.
 * Processes in batches to avoid timeouts.
 */
async function fixTicketDates(base44, base, apiKey) {
  const allTickets = await base44.asServiceRole.entities.Ticket.list();
  const toFix = allTickets.filter(t => t.custom_fields?.syncro_id && !t.custom_fields?.syncro_created_at);

  let fixed = 0;
  let skipped = 0;
  const errors = [];
  const batchSize = 10;

  for (let i = 0; i < Math.min(toFix.length, batchSize); i++) {
    const ticket = toFix[i];
    try {
      const syncroId = ticket.custom_fields.syncro_id;
      const detailResp = await fetch(`${base}/tickets/${syncroId}?api_key=${apiKey}`);
      const detailData = await detailResp.json();
      const t = detailData.ticket;
      if (!t) { skipped++; continue; }

      await base44.asServiceRole.entities.Ticket.update(ticket.id, {
        custom_fields: {
          ...ticket.custom_fields,
          syncro_created_at: t.created_at || null,
          syncro_updated_at: t.updated_at || null,
        },
      });
      fixed++;
      await sleep(120);
    } catch (e) {
      errors.push(`Ticket ${ticket.id}: ${e.message}`);
    }
  }

  const remaining = Math.max(0, toFix.length - batchSize);
  return Response.json({ fixed, skipped, remaining, errors });
}