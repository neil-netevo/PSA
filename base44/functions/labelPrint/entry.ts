/**
 * labelPrint — print a ticket label straight to a shared label printer (IPP/CUPS),
 * without the browser print window.
 *
 * POST { action: 'ticket', ticket_id, copies? }  → { success, job_id }
 * POST { action: 'test' }                         → prints a sample label
 * POST { action: 'preview', ticket_id }           → { pdf_base64 } (no printing)
 *
 * The printer address comes from Settings → Printing → Labels ("Print directly to"),
 * stored as direct_printer_uri on the print_defaults/labels AppSetting.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { encodeBase64 } from 'https://deno.land/std@0.208.0/encoding/base64.ts';
import { buildTicketLabelPdf, type TicketLabel } from '../../shared/labelPdf.ts';
import { ippPrintPdf } from '../../shared/ipp.ts';

// PWG name for the 30334 size; CUPS maps it to the DYMO's own page size
const DEFAULT_MEDIA = 'custom_2.25x1.25in_2.25x1.25in';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  let body: any = {};
  try { body = await req.json(); } catch (_) {}
  const action = body.action || 'ticket';

  const rows = await base44.asServiceRole.entities.AppSetting.filter({ category: 'print_defaults', key: 'labels' }).catch(() => []);
  let cfg: any = {};
  try { cfg = JSON.parse(rows[0]?.value || '{}'); } catch (_) {}
  const printerUri = String(body.printer_uri || cfg.direct_printer_uri || '').trim();

  let label: TicketLabel;
  if (action === 'test') {
    label = { ticketNumber: 'TEST123', clientName: 'Test Label – Netevo PSA', phone: '07700 900123', title: 'Direct label printing test. If you can read this, it works.', priority: 'Normal' };
  } else {
    if (!body.ticket_id) return Response.json({ error: 'ticket_id is required' }, { status: 400 });
    const ticket: any = await base44.entities.Ticket.get(body.ticket_id).catch(() => null);
    if (!ticket) return Response.json({ error: 'Ticket not found' }, { status: 404 });
    let client: any = null;
    if (ticket.client_id) client = await base44.entities.Client.get(ticket.client_id).catch(() => null);
    label = {
      ticketNumber: String(ticket.ticket_number || ticket.id?.slice(0, 6) || ''),
      clientName: client?.company_name || [client?.first_name, client?.last_name].filter(Boolean).join(' ') || 'Walk-in',
      phone: client?.mobile || client?.phone || '',
      title: ticket.title || '',
      priority: ticket.priority || '',
    };
  }

  const copies = Math.max(1, Math.min(20, Number(body.copies) || 1));
  const pdf = buildTicketLabelPdf(label, copies);
  if (action === 'preview') return Response.json({ pdf_base64: encodeBase64(pdf) });

  if (!printerUri) {
    return Response.json({ error: 'No direct label printer set. Add it under Settings → Printing → Labels.' }, { status: 400 });
  }
  try {
    const r = await ippPrintPdf(printerUri, pdf, {
      jobName: `Label ${label.ticketNumber}`,
      user: (user.email || 'psa').split('@')[0],
      media: cfg.direct_media || DEFAULT_MEDIA,
    });
    return Response.json({ success: true, job_id: r.jobId });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
});
