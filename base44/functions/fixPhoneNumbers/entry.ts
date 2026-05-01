import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Check if a value is a corrupted $concat object
const isCorrupted = (val) => val && typeof val === 'object' && '$concat' in val;

// Extract the original number from the $concat array (second element, strip leading $)
const extractOriginal = (val) => {
  if (!isCorrupted(val)) return null;
  const parts = val['$concat'];
  // parts is ['0', '$fieldname'] - the original number was the field reference value
  // We can't recover the original, but we know it was missing a leading 0
  // The $concat was ['0', '$mobile'] meaning original was e.g. '7581416984'
  // Unfortunately we lost the original value - we need to clear these to empty string
  return null;
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Fix corrupted mobile fields (set to empty string since original is lost)
    const mobileBatch = await base44.asServiceRole.entities.Client.list('-created_date', 500);
    
    let fixedMobile = 0, fixedPhone = 0, fixedHomePhone = 0;

    for (const client of mobileBatch) {
      const changes = {};
      if (isCorrupted(client.mobile)) { changes.mobile = ''; fixedMobile++; }
      if (isCorrupted(client.phone)) { changes.phone = ''; fixedPhone++; }
      if (isCorrupted(client.home_phone)) { changes.home_phone = ''; fixedHomePhone++; }

      if (Object.keys(changes).length > 0) {
        await base44.asServiceRole.entities.Client.update(client.id, changes);
        await sleep(50);
      }
    }

    return Response.json({
      success: true,
      fixed_mobile: fixedMobile,
      fixed_phone: fixedPhone,
      fixed_home_phone: fixedHomePhone,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});