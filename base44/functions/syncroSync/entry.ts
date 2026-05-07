import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

// --- Field Mappings ---

const STATUS_MAP = {
  'New': 'New',
  'In Progress': 'Assigned',
  'Waiting on Customer': 'Waiting on Client',
  'Resolved': 'Resolved',
  'Finished': 'Resolved',
  'Customer Reply': 'Assigned',
  'Scheduled': 'Assigned',
  'Waiting for Parts': 'Awaiting Parts',
  'Repair in Progress': 'Repair in Progress',
  'Ready for Pickup': 'Ready for Collection',
  'Picked Up': 'Resolved',
  'Invoiced': 'Resolved',
};

const PRIORITY_MAP = {
  'Critical': 'Critical',
  'High': 'High',
  'Medium': 'Medium',
  'Low': 'Low',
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

// Fetch with exponential backoff on 429
async function fetchWithRetry(url, retries = 5) {
  for (let i = 0; i < retries; i++) {
    const resp = await fetch(url);
    if (resp.status === 429) {
      const wait = Math.pow(2, i) * 3000;
      console.log(`[syncroSync] Rate limited, waiting ${wait}ms (attempt ${i + 1})`);
      await sleep(wait);
      continue;
    }
    return resp;
  }
  throw new Error('Rate limit exceeded after retries');
}

// --- Progress persistence ---

async function getSyncProgress(base44) {
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncro_ticket_sync_progress' });
    if (settings[0]?.value) return JSON.parse(settings[0].value);
  } catch (_) {}
  return { lastCompletedPage: 0, totalPages: null };
}

async function saveSyncProgress(base44, data) {
  try {
    const settings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncro_ticket_sync_progress' });
    const payload = { key: 'syncro_ticket_sync_progress', value: JSON.stringify(data) };
    if (settings[0]) {
      await base44.asServiceRole.entities.AppSetting.update(settings[0].id, payload);
    } else {
      await base44.asServiceRole.entities.AppSetting.create(payload);
    }
  } catch (_) {}
}

// --- Main handler ---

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

// --- Ticket page sync ---

async function syncTicketsPage(base44, base, apiKey, page) {
  const perPage = 20; // smaller batch = safer on both Syncro and our DB

  const listResp = await fetchWithRetry(`${base}/tickets?api_key=${apiKey}&page=${page}&per_page=${perPage}`);
  if (!listResp.ok) {
    return Response.json({ error: `Syncro list failed: ${listResp.status}` }, { status: 500 });
  }
  const listData = await listResp.json();

  const ticketSummaries = listData.tickets || [];
  const totalPages = listData.meta?.total_pages || 1;
  const hasMore = page < totalPages;

  if (ticketSummaries.length === 0) {
    await saveSyncProgress(base44, { lastCompletedPage: page, totalPages });
    return Response.json({ ticketsCreated: 0, ticketsUpdated: 0, notesCreated: 0, totalPages, hasMore, page, errors: [] });
  }

  // Load clients needed for this page only
  const customerIds = [...new Set(ticketSummaries.map(s => String(s.customer_id)).filter(Boolean))];
  const clientRefMap = {};
  for (const custId of customerIds) {
    try {
      const matches = await base44.asServiceRole.entities.Client.filter({ client_ref: custId });
      if (matches[0]) clientRefMap[custId] = matches[0].id;
      await sleep(60);
    } catch (_) {}
  }

  // Pre-build ticket number → existing record map for dedup
  const summaryNumberMap = {};
  for (const s of ticketSummaries) summaryNumberMap[String(s.number)] = String(s.id);

  const syncroIdMap = {}; // syncro_id → existing base44 Ticket
  for (const ticketNumber of Object.keys(summaryNumberMap)) {
    try {
      const matches = await base44.asServiceRole.entities.Ticket.filter({ ticket_number: ticketNumber });
      if (matches[0]) syncroIdMap[summaryNumberMap[ticketNumber]] = matches[0];
      await sleep(60);
    } catch (_) {}
  }

  // Pre-build invoice map: syncro_ticket_id → local Invoice ids (for linking back to ticket)
  // We'll use the ticket's own invoice_ids field from the Syncro detail response
  // No pre-fetch needed — we read from detail

  let ticketsCreated = 0;
  let ticketsUpdated = 0;
  let notesCreated = 0;
  const errors = [];

  for (const summary of ticketSummaries) {
    try {
      await sleep(200); // breathing room between Syncro API calls

      const detailResp = await fetchWithRetry(`${base}/tickets/${summary.id}?api_key=${apiKey}`);
      if (!detailResp.ok) {
        errors.push(`Ticket ${summary.id}: HTTP ${detailResp.status}`);
        continue;
      }
      const detailData = await detailResp.json();
      const t = detailData.ticket;
      if (!t) continue;

      const syncroId = String(t.id);
      const clientId = clientRefMap[String(t.customer_id)] || null;

      // --- Map all available fields ---

      // Parts / line items on the ticket
      const parts = (t.line_items || []).map(li => ({
        name: li.item || li.name || '',
        description: li.name || '',
        qty: parseFloat(li.quantity) || 1,
        unit_price: parseFloat(li.price) || 0,
        vat_rate: li.taxable ? 20 : 0,
        product_id: '',
      }));

      // Tags
      const tags = Array.isArray(t.tags) ? t.tags : (t.tags ? [t.tags] : []);

      // Asset: Syncro sends asset_id or asset.id
      const syncroAssetId = t.asset?.id || t.asset_id || null;

      // Contact info from nested customer object
      const contactEmail = t.customer?.email || t.contact?.email || '';
      const contactPhone = t.customer?.phone || t.customer?.mobile || t.contact?.phone || '';

      // Build description from problem_type + problem_type_description
      let description = '';
      if (t.problem_type) description += t.problem_type;
      if (t.problem_type_description) {
        const extra = stripHtml(t.problem_type_description);
        if (extra) description += (description ? '\n\n' : '') + extra;
      }
      if (!description && t.body) description = stripHtml(t.body);

      // SLA info from Syncro
      const slaData = {
        syncro_sla_id: t.sla_id || null,
        syncro_response_due: t.sla_response_at || null,
        syncro_resolution_due: t.sla_resolve_at || null,
      };

      // Invoice and estimate IDs from Syncro (array of linked IDs)
      const linkedInvoiceIds = Array.isArray(t.invoice_ids)
        ? t.invoice_ids.map(id => String(id))
        : (t.invoice_id ? [String(t.invoice_id)] : []);

      const linkedEstimateIds = Array.isArray(t.estimate_ids)
        ? t.estimate_ids.map(id => String(id))
        : (t.estimate_id ? [String(t.estimate_id)] : []);

      const ticketData = {
        ticket_number: String(t.number),
        title: t.subject || 'Untitled',
        description: description || '',
        ticket_type: mapTicketType(t.ticket_type),
        status: STATUS_MAP[t.status] || t.status || 'New',
        priority: PRIORITY_MAP[t.priority] || 'Normal',
        client_id: clientId,
        due_date: t.due_date || null,
        resolved_date: t.resolved_at || null,
        assigned_to: t.user?.name || (t.user_id ? String(t.user_id) : ''),
        tags: tags,
        ...(parts.length > 0 ? { parts } : {}),
        custom_fields: {
          syncro_id: t.id,
          syncro_customer_id: t.customer_id,
          syncro_user_id: t.user_id,
          syncro_asset_id: syncroAssetId,
          syncro_created_at: t.created_at || null,
          syncro_updated_at: t.updated_at || null,
          syncro_contact_email: contactEmail,
          syncro_contact_phone: contactPhone,
          syncro_invoice_ids: linkedInvoiceIds,
          syncro_estimate_ids: linkedEstimateIds,
          ...slaData,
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

      await sleep(80);

      // --- Link invoices already in our DB ---
      if (linkedInvoiceIds.length > 0) {
        for (const syncroInvId of linkedInvoiceIds) {
          try {
            const invMatches = await base44.asServiceRole.entities.Invoice.filter({
              // filter by custom field value — use list + JS filter as fallback
            });
            // Use JS filter since entity filter on nested custom_fields isn't guaranteed
            const allInvCheck = invMatches.length === 0
              ? await base44.asServiceRole.entities.Invoice.list()
              : invMatches;
            const matchedInv = allInvCheck.find(inv =>
              String(inv.custom_fields?.syncro_invoice_id) === syncroInvId
            );
            if (matchedInv && !matchedInv.ticket_id) {
              await base44.asServiceRole.entities.Invoice.update(matchedInv.id, {
                ticket_id: base44TicketId,
                source_type: 'Ticket',
                source_id: base44TicketId,
              });
            }
            await sleep(60);
          } catch (_) {}
        }
      }

      // --- Link quotes/estimates already in our DB ---
      if (linkedEstimateIds.length > 0) {
        for (const syncroEstId of linkedEstimateIds) {
          try {
            const allQuotes = await base44.asServiceRole.entities.Quote.list();
            const matchedQuote = allQuotes.find(q =>
              String(q.custom_fields?.syncro_estimate_id) === syncroEstId
            );
            if (matchedQuote && !matchedQuote.ticket_id) {
              await base44.asServiceRole.entities.Quote.update(matchedQuote.id, {
                custom_fields: {
                  ...(matchedQuote.custom_fields || {}),
                  linked_ticket_id: base44TicketId,
                },
              });
            }
            await sleep(60);
          } catch (_) {}
        }
      }

      // --- Sync comments → TicketNotes (dedup by syncro_comment_id) ---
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
            author_name: comment.tech || comment.created_by || 'Syncro',
            syncro_comment_id: String(comment.id),
            recipient_address: Array.isArray(comment.destination_emails)
              ? comment.destination_emails.join(', ')
              : (comment.destination_emails || ''),
            send_status: 'sent', // historical notes already sent
          });
          notesCreated++;
          await sleep(100);
        }
      }

    } catch (e) {
      errors.push(`Ticket ${summary.id}: ${e.message}`);
    }
  }

  await saveSyncProgress(base44, { lastCompletedPage: page, totalPages });

  return Response.json({ ticketsCreated, ticketsUpdated, notesCreated, totalPages, hasMore, page, errors });
}

// --- Fix dates on already-imported tickets ---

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
      const detailResp = await fetchWithRetry(`${base}/tickets/${syncroId}?api_key=${apiKey}`);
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
      await sleep(150);
    } catch (e) {
      errors.push(`Ticket ${ticket.id}: ${e.message}`);
    }
  }

  const remaining = Math.max(0, toFix.length - batchSize);
  return Response.json({ fixed, skipped, remaining, errors });
}