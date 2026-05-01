import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const body = await req.json().catch(() => ({}));
    const skip = body.skip || 0;
    const limit = 50;

    const needsFix = (num) => {
      if (!num || typeof num !== 'string') return false;
      const t = num.trim();
      if (!t || t.startsWith('0') || t.startsWith('+')) return false;
      return /^\d[\d\s\-(). ]+$/.test(t);
    };

    const fix = (num) => '0' + num.trim();

    const clients = await base44.asServiceRole.entities.Client.list('-created_date', limit, skip);

    let updated = 0;
    const results = [];

    for (const client of clients) {
      const changes = {};
      if (needsFix(client.phone)) changes.phone = fix(client.phone);
      if (needsFix(client.mobile)) changes.mobile = fix(client.mobile);
      if (needsFix(client.home_phone)) changes.home_phone = fix(client.home_phone);

      if (Object.keys(changes).length > 0) {
        await base44.asServiceRole.entities.Client.update(client.id, changes);
        await sleep(100);
        updated++;
        results.push({ name: client.company_name, ...changes });
      }
    }

    return Response.json({
      success: true,
      fetched: clients.length,
      updated,
      results,
      has_more: clients.length === limit,
      next_skip: skip + limit,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});