/**
 * autoPrint backend function
 *
 * Resolves print settings for a given jobKey from the database and returns
 * the config (printer_name, paper_size, orientation, copies, auto_print).
 *
 * The frontend uses these settings to drive silent iframe printing —
 * actual printing must happen in the browser since only browsers have access
 * to local printers. This function is the authoritative config source.
 *
 * POST body: { jobKey: string }
 * Returns:   { printer_name, paper_size, orientation, copies, auto_print }
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { jobKey } = await req.json();
  if (!jobKey) return Response.json({ error: 'jobKey is required' }, { status: 400 });

  // Fetch all print_defaults settings
  const rows = await base44.asServiceRole.entities.AppSetting.filter({ category: 'print_defaults' });

  const map = {};
  rows.forEach(r => {
    if (r.key === '__printer_list') return;
    try { map[r.key] = JSON.parse(r.value); } catch (_) { map[r.key] = {}; }
  });

  const cfg = map[jobKey] || {};

  return Response.json({
    printer_name: cfg.printer_name || '',
    paper_size: cfg.paper_size || 'A4',
    orientation: cfg.orientation || 'Portrait',
    copies: cfg.copies || 1,
    auto_print: cfg.auto_print || false,
    direct_printer_uri: cfg.direct_printer_uri || '',
  });
});