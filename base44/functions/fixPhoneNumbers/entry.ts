import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Fix a phone number: strip spaces, fix missing leading 0
const fixPhone = (num) => {
  if (!num || typeof num !== 'string') return null;
  let t = num.replace(/\s/g, ''); // strip all spaces
  // If it was purely digits without leading 0 or +, add 0
  if (t.length > 0 && !t.startsWith('0') && !t.startsWith('+') && /^\d+$/.test(t)) {
    t = '0' + t;
  }
  return t !== num ? t : null; // return fixed value only if changed
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const pageSize = 200;
    const page = body.page || 0;

    const all = await base44.asServiceRole.entities.Client.list('-created_date', pageSize, page * pageSize);

    let updated = 0;
    for (const client of all) {
      const changes = {};
      const fixedPhone = fixPhone(client.phone);
      const fixedMobile = fixPhone(client.mobile);
      const fixedHome = fixPhone(client.home_phone);
      const fixedCaller = fixPhone(client.caller_id);
      if (fixedPhone !== null) changes.phone = fixedPhone;
      if (fixedMobile !== null) changes.mobile = fixedMobile;
      if (fixedHome !== null) changes.home_phone = fixedHome;
      if (fixedCaller !== null) changes.caller_id = fixedCaller;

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