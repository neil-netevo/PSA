import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

async function getSyncroClients(apiKey, subdomain, sinceDate) {
  const results = [];
  let pageNum = 1;
  const base = SYNCRO_BASE(subdomain);
  let sampleLogged = false;
  
  while (true) {
    let url = `${base}/customers?api_key=${apiKey}&page=${pageNum}&per_page=100`;
    if (sinceDate) {
      url += `&updated_since=${sinceDate}`;
    }
    const res = await fetch(url);
    
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Syncro API error: ${res.status} - ${err}`);
    }
    
    const data = await res.json();
    const customers = data.customers || [];
    
    if (customers.length === 0) break;
    
    // Log first customer with any contact info to see field structure
    if (!sampleLogged && customers.length > 0) {
      const sample = customers.find(c => c.business_phone || c.mobile_phone || c.phone || c.mobile);
      if (sample) {
        console.log('[syncroImportPhoneNumbers] Sample customer:', JSON.stringify(sample, null, 2));
        sampleLogged = true;
      }
    }
    
    results.push(...customers);
    const totalPages = data.meta?.total_pages || 1;
    if (pageNum >= totalPages) break;
    pageNum++;
  }
  
  return results;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const BATCH_SIZE = 50;      // bulk-create batch size
const PAGE_SIZE = 500;      // clients to process per single HTTP call — fast now we do in-memory matching
const CHECKPOINT_INTERVAL = 100;

async function safeApiCall(fn, retries = 5) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (e.status === 429 && attempt < retries) {
        const delay = 2000 * Math.pow(2, attempt); // 2s, 4s, 8s, 16s, 32s
        console.log(`[syncroImportPhoneNumbers] Rate limited, waiting ${delay}ms before retry ${attempt + 1}/${retries}`);
        await sleep(delay);
      } else {
        throw e;
      }
    }
  }
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  
  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  
  const apiKey = Deno.env.get('SYNCRO_API_KEY');
  const subdomain = Deno.env.get('SYNCRO_SUBDOMAIN');
  
  if (!apiKey || !subdomain) {
    return Response.json({ error: 'Syncro credentials not configured' }, { status: 400 });
  }
  
  try {
    const body = await req.json().catch(() => ({}));
    const forceFullSync = body.force_full_sync === true;
    
    // Get last sync time from app settings
    let lastSyncSetting = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_lastSync' });
    let sinceDate = null;
    
    if (!forceFullSync && lastSyncSetting.length > 0) {
      sinceDate = lastSyncSetting[0].value;
      console.log(`[syncroImportPhoneNumbers] Fetching clients updated since ${sinceDate}...`);
    } else {
      if (forceFullSync) {
        console.log('[syncroImportPhoneNumbers] Force full sync - fetching all clients...');
      } else {
        console.log('[syncroImportPhoneNumbers] First sync - fetching all clients...');
      }
    }
    
    const syncroClients = await getSyncroClients(apiKey, subdomain, sinceDate);
    console.log(`[syncroImportPhoneNumbers] Got ${syncroClients.length} clients from Syncro`);
    
    if (syncroClients.length === 0) {
      return Response.json({
        success: true,
        synced_from_syncro: 0,
        with_phone_data: 0,
        updated: 0,
        created: 0,
        processed: 0,
        total: 0,
        message: 'No new clients to sync'
      });
    }
    
    // Count upfront how many have phone data
    const withPhoneData = syncroClients.filter(c => c.phone || c.mobile).length;
    console.log(`[syncroImportPhoneNumbers] ${withPhoneData} Syncro clients have phone/mobile data`);
    
    // Get resume checkpoint
    const checkpointSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_checkpoint' });
    let lastProcessedIndex = 0;
    if (checkpointSettings.length > 0 && !forceFullSync) {
      lastProcessedIndex = parseInt(checkpointSettings[0].value, 10) || 0;
      console.log(`[syncroImportPhoneNumbers] Resuming from index ${lastProcessedIndex}...`);
    } else if (forceFullSync) {
      // Clear checkpoint on force full sync
      if (checkpointSettings.length > 0) {
        await base44.asServiceRole.entities.AppSetting.update(checkpointSettings[0].id, { value: '0' });
      }
    }
    
    // Bulk-fetch ALL existing clients once — avoids per-client DB lookups
    console.log('[syncroImportPhoneNumbers] Loading existing clients into memory...');
    const allExisting = await safeApiCall(() => base44.asServiceRole.entities.Client.list('company_name', 5000));
    const byName = new Map(allExisting.map(c => [c.company_name?.toLowerCase().trim(), c]));
    const byEmail = new Map(allExisting.filter(c => c.email).map(c => [c.email.toLowerCase().trim(), c]));
    console.log(`[syncroImportPhoneNumbers] Loaded ${allExisting.length} existing clients`);

    let updated = 0;
    let created = 0;
    let skipped = 0;
    const total = syncroClients.length;
    const toCreate = [];
    const toUpdate = []; // collect updates, apply in bulk

    // Only process PAGE_SIZE clients per call
    const endIndex = Math.min(lastProcessedIndex + PAGE_SIZE, syncroClients.length);
    
    for (let idx = lastProcessedIndex; idx < endIndex; idx++) {
      const syncClient = syncroClients[idx];
      const companyName = syncClient.business_and_full_name || syncClient.business_name || syncClient.fullname || syncClient.name || '';
      const email = syncClient.email || '';
      
      if (!companyName) continue;
      
      // In-memory lookup — no DB calls per client
      const existingClient =
        byName.get(companyName.toLowerCase().trim()) ||
        (email ? byEmail.get(email.toLowerCase().trim()) : null) ||
        null;
      
      const updateData = {};
      if (syncClient.phone) updateData.phone = syncClient.phone;
      if (syncClient.mobile) updateData.mobile = syncClient.mobile;
      if (syncClient.email) updateData.email = syncClient.email;
      if (syncClient.firstname) updateData.first_name = syncClient.firstname;
      if (syncClient.lastname) updateData.last_name = syncClient.lastname;
      if (syncClient.address) updateData.address_line1 = syncClient.address;
      if (syncClient.address_2) updateData.address_line2 = syncClient.address_2;
      if (syncClient.city) updateData.city = syncClient.city;
      if (syncClient.state) updateData.county = syncClient.state;
      if (syncClient.zip) updateData.postcode = syncClient.zip;
      if (syncClient.notes) updateData.notes = syncClient.notes;
      
      if (existingClient) {
        if (Object.keys(updateData).length > 0) {
          toUpdate.push({ id: existingClient.id, data: updateData });
        } else {
          skipped++;
        }
      } else {
        toCreate.push({
          company_name: companyName,
          email: email || '',
          phone: syncClient.phone || '',
          mobile: syncClient.mobile || '',
          address_line1: syncClient.address || '',
          city: syncClient.city || '',
          county: syncClient.state || '',
          postcode: syncClient.zip || '',
          country: 'UK',
          status: 'Active',
          client_type: 'Prospect',
          first_name: syncClient.firstname || '',
          last_name: syncClient.lastname || '',
        });
      }
    }

    // Apply all creates in batches
    for (let i = 0; i < toCreate.length; i += BATCH_SIZE) {
      const batch = toCreate.slice(i, i + BATCH_SIZE);
      await safeApiCall(() => base44.asServiceRole.entities.Client.bulkCreate(batch));
      created += batch.length;
      await sleep(300);
    }

    // Apply all updates sequentially with throttle to avoid rate limiting
    for (let i = 0; i < toUpdate.length; i++) {
      const { id, data } = toUpdate[i];
      await safeApiCall(() => base44.asServiceRole.entities.Client.update(id, data));
      updated++;
      // Throttle: small delay every update, bigger pause every 50
      if ((i + 1) % 50 === 0) {
        console.log(`[syncroImportPhoneNumbers] Updates: ${updated}/${toUpdate.length}`);
        await sleep(1000);
      } else {
        await sleep(80);
      }
    }
    
    const processed = updated + created + skipped;
    const hasMore = endIndex < total;
    const nextIndex = endIndex;

    // Save checkpoint
    try {
      const cpSettings = await safeApiCall(() =>
        base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_checkpoint' })
      );
      const cpValue = hasMore ? String(nextIndex) : '0';
      if (cpSettings.length > 0) {
        await safeApiCall(() => base44.asServiceRole.entities.AppSetting.update(cpSettings[0].id, { value: cpValue }));
      } else {
        await safeApiCall(() => base44.asServiceRole.entities.AppSetting.create({ key: 'syncroImportPhoneNumbers_checkpoint', value: cpValue, category: 'Syncro' }));
      }
    } catch (_) {}

    // If fully done, update last sync time
    if (!hasMore) {
      const now = new Date().toISOString();
      try {
        const existingSetting = await safeApiCall(() =>
          base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_lastSync' })
        );
        if (existingSetting.length > 0) {
          await safeApiCall(() => base44.asServiceRole.entities.AppSetting.update(existingSetting[0].id, { value: now }));
        } else {
          await safeApiCall(() => base44.asServiceRole.entities.AppSetting.create({ key: 'syncroImportPhoneNumbers_lastSync', value: now, category: 'Syncro' }));
        }
      } catch (_) {}
      console.log(`[syncroImportPhoneNumbers] Fully complete: ${total} total`);
    } else {
      console.log(`[syncroImportPhoneNumbers] Batch done: ${nextIndex}/${total} - continuing...`);
    }

    return Response.json({
      success: true,
      hasMore,
      nextIndex,
      synced_from_syncro: syncroClients.length,
      with_phone_data: withPhoneData,
      updated,
      created,
      skipped,
      processed,
      total,
      message: hasMore
        ? `Processing: ${nextIndex}/${total} done (${updated} updated, ${created} created)`
        : `Completed: ${total} processed, ${updated} updated, ${created} created`
    });
    
  } catch (error) {
    console.error('[syncroImportPhoneNumbers] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});