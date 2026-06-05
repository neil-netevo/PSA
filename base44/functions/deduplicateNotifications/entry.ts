import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

/**
 * Admin-only: removes duplicate notifications, keeping only the most recent
 * per (user_email, type, entity_id) group.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const all = await base44.asServiceRole.entities.Notification.list('-created_date', 2000);

    // Group by title + created_date (truncated to the minute) — catches near-simultaneous exact duplicates
    const groups = {};
    for (const n of all) {
      const minute = n.created_date ? new Date(n.created_date).toISOString().slice(0, 16) : '';
      const key = `${n.title}||${minute}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(n);
    }

    let deleted = 0;
    for (const [, items] of Object.entries(groups)) {
      if (items.length <= 1) continue;
      // Sort newest first (already sorted from list), keep first, delete rest
      const toDelete = items.slice(1);
      for (const n of toDelete) {
        await base44.asServiceRole.entities.Notification.delete(n.id);
        deleted++;
      }
    }

    return Response.json({ deleted, total: all.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});