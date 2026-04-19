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

/**
 * Strip HTML tags from a string.
 */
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

/**
 * Determine note type from Syncro comment.
 * - hidden=true → private
 * - sms_body or tech=sms → sms
 * - destination_emails set → email
 * - else → public
 */
function getNoteType(comment) {
  if (comment.hidden) return 'private';
  if (comment.sms_body || comment.tech === 'sms') return 'sms';
  if (comment.destination_emails && comment.destination_emails.length > 0) return 'email';
  return 'public';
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
    const { mode = 'tickets', page = 1 } = body;

    if (mode === 'tickets') {
      return await syncTicketsPage(base44, base, apiKey, page);
    }

    if (mode === 'notes') {
      // Import notes for a specific page of tickets already in the DB
      const { offset = 0 } = body;
      return await syncNotesPage(base44, base, apiKey, offset);
    }

    return Response.json({ error: `Unknown mode: ${mode}` }, { status: 400 });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});

/**
 * Sync one page of tickets from Syncro.
 * Each ticket is fetched individually (with comments) using the detail endpoint.
 */
async function syncTicketsPage(base44, base, apiKey, page) {
  const perPage = 25;

  // Load existing tickets and clients for matching
  const [allClients, existingTickets] = await Promise.all([
    base44.asServiceRole.entities.Client.list(),
    base44.asServiceRole.entities.Ticket.list(),
  ]);

  const clientRefMap = {}; // syncro_customer_id -> base44 client id
  for (const c of allClients) {
    if (c.client_ref) clientRefMap[String(c.client_ref)] = c.id;
  }

  const syncroIdMap = {}; // syncro_id -> existing base44 ticket
  for (const t of existingTickets) {
    const sid = t.custom_fields?.syncro_id;
    if (sid) syncroIdMap[String(sid)] = t;
  }

  // Fetch page of ticket summaries
  const listUrl = `${base}/tickets?api_key=${apiKey}&page=${page}&per_page=${perPage}`;
  const listResp = await fetch(listUrl);
  const listData = await listResp.json();

  const ticketSummaries = listData.tickets || [];
  const totalPages = listData.meta?.total_pages || 1;
  const hasMore = page < totalPages;

  let ticketsCreated = 0;
  let ticketsUpdated = 0;
  let notesCreated = 0;
  const errors = [];

  for (const summary of ticketSummaries) {
    try {
      // Fetch full ticket detail (includes comments)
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

      // Sync comments → TicketNotes
      if (t.comments && t.comments.length > 0) {
        // Load existing notes for this ticket (by syncro comment id stored in custom field)
        const existingNotes = await base44.asServiceRole.entities.TicketNote.filter({ ticket_id: base44TicketId });
        const existingCommentIds = new Set(existingNotes.map(n => n.syncro_comment_id).filter(Boolean));

        // Sort oldest first so first note = initial description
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
            created_date_override: comment.created_at,
            recipient_address: Array.isArray(comment.destination_emails) 
              ? comment.destination_emails.join(', ') 
              : (comment.destination_emails || ''),
          });
          notesCreated++;
          await sleep(80);
        }
      }

      await sleep(100);
    } catch (e) {
      errors.push(`Ticket ${summary.id}: ${e.message}`);
    }
  }

  return Response.json({ ticketsCreated, ticketsUpdated, notesCreated, totalPages, hasMore, errors });
}

function mapTicketType(syncroType) {
  if (!syncroType) return 'Break/Fix Onsite';
  // ticket_type may be an object like {id, name} or a string
  const typeStr = typeof syncroType === 'object' ? (syncroType?.name || '') : String(syncroType);
  const lower = typeStr.toLowerCase();
  if (lower.includes('managed') || lower.includes('rmm')) return 'Managed Services';
  if (lower.includes('workshop') || lower.includes('repair') || lower.includes('bench')) return 'Workshop Repair';
  if (lower.includes('project')) return 'Projects';
  if (lower.includes('onboard')) return 'Onboarding';
  if (lower.includes('internal')) return 'Internal IT';
  return 'Break/Fix Onsite';
}