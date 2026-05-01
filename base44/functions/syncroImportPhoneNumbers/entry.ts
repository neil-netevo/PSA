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
const BATCH_SIZE = 50;
const CHECKPOINT_INTERVAL = 50; // Save checkpoint every N records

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
    
    // Fetch all existing clients from DB (paginated to avoid memory issues)
    const existingClients = await base44.asServiceRole.entities.Client.list('-created_date', 5000);
    console.log(`[syncroImportPhoneNumbers] Found ${existingClients.length} existing clients in DB`);
    
    let updated = 0;
    let created = 0;
    let skipped = 0;
    const total = syncroClients.length;
    
    // Process with checkpointing to resume on failure
    for (let idx = lastProcessedIndex; idx < syncroClients.length; idx++) {
      const syncClient = syncroClients[idx];
      // Syncro sends business_and_full_name, fullname, business_name, or individual names
      const companyName = syncClient.business_and_full_name || syncClient.business_name || syncClient.fullname || syncClient.name || '';
      const email = syncClient.email || '';
      
      if (!companyName) continue;
      
      // Multi-strategy duplicate detection
      let existingClient = null;
      
      // Strategy 1: Exact company name match
      existingClient = existingClients.find(c => 
        c.company_name?.toLowerCase() === companyName.toLowerCase()
      );
      
      // Strategy 2: Email match
      if (!existingClient && email) {
        existingClient = existingClients.find(c => 
          c.email?.toLowerCase() === email.toLowerCase()
        );
      }
      
      // Strategy 3: Partial match
      if (!existingClient) {
        const nameLower = companyName.toLowerCase();
        existingClient = existingClients.find(c => {
          const cNameLower = c.company_name?.toLowerCase() || '';
          return cNameLower === nameLower || 
                 cNameLower.includes(nameLower) || 
                 nameLower.includes(cNameLower);
        });
      }
      
      const updateData = {};
      // Update all available fields from Syncro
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
        // Update with available data
        if (Object.keys(updateData).length > 0) {
          await base44.asServiceRole.entities.Client.update(existingClient.id, updateData);
          updated++;
        } else {
          skipped++;
        }
      } else {
        const newClientData = {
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
        };
        
        if (syncClient.firstname) newClientData.first_name = syncClient.firstname;
        if (syncClient.lastname) newClientData.last_name = syncClient.lastname;
        
        await base44.asServiceRole.entities.Client.create(newClientData);
        created++;
      }
      
      // Save checkpoint only every CHECKPOINT_INTERVAL records to avoid rate limiting
      if ((idx + 1) % CHECKPOINT_INTERVAL === 0) {
        const cpSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_checkpoint' });
        if (cpSettings.length > 0) {
          await base44.asServiceRole.entities.AppSetting.update(cpSettings[0].id, { value: String(idx + 1) });
        } else {
          await base44.asServiceRole.entities.AppSetting.create({ key: 'syncroImportPhoneNumbers_checkpoint', value: String(idx + 1), category: 'Syncro' });
        }
        console.log(`[syncroImportPhoneNumbers] Checkpoint: ${idx + 1}/${total}`);
      }
      
      // Delay between records to prevent rate limiting
      await sleep(100);
    }
    
    const processed = updated + created;
    console.log(`[syncroImportPhoneNumbers] Summary: Processed ${processed}/${total}, ${updated} updated, ${created} created, ${skipped} skipped`);
    
    // Clear checkpoint and update last sync time on successful completion
    const now = new Date().toISOString();
    const cpSettings = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_checkpoint' });
    if (cpSettings.length > 0) {
      await base44.asServiceRole.entities.AppSetting.update(cpSettings[0].id, { value: '0' });
    }
    
    const existingSetting = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_lastSync' });
    if (existingSetting.length > 0) {
      await base44.asServiceRole.entities.AppSetting.update(existingSetting[0].id, { value: now });
    } else {
      await base44.asServiceRole.entities.AppSetting.create({ key: 'syncroImportPhoneNumbers_lastSync', value: now, category: 'Syncro' });
    }
    
    return Response.json({
      success: true,
      synced_from_syncro: syncroClients.length,
      with_phone_data: withPhoneData,
      updated,
      created,
      skipped,
      processed,
      total,
      message: `Completed: ${processed}/${total} processed, ${updated} updated, ${created} created`
    });
    
  } catch (error) {
    console.error('[syncroImportPhoneNumbers] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});