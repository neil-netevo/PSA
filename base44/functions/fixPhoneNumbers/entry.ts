import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const needsFix = (num) => {
  if (!num || typeof num !== 'string') return false;
  const t = num.trim();
  return t.length > 0 && !t.startsWith('0') && !t.startsWith('+') && /^\d+$/.test(t);
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const pageSize = 200;
    const page = body.page || 0;

    const all = await base44.asServiceRole.entities.Client.list('-created_date', pageSize, page * pageSize);

    let updated = 0;
    for (const client of all) {
      const changes = {};
      if (needsFix(client.mobile)) changes.mobile = '0' + client.mobile.trim();
      if (needsFix(client.phone)) changes.phone = '0' + client.phone.trim();
      if (needsFix(client.home_phone)) changes.home_phone = '0' + client.home_phone.trim();

      if (Object.keys(changes).length > 0) {
        await base44.asServiceRole.entities.Client.update(client.id, changes);
        await sleep(80);
        updated++;
      }
    }

    return Response.json({
      success: true,
      page,
      fetched: all.length,
      updated,
      has_more: all.length === pageSize,
      next_page: page + 1,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});