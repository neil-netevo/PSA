import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

async function getSyncroClients(apiKey, subdomain) {
  const results = [];
  let pageNum = 1;
  const base = SYNCRO_BASE(subdomain);
  let sampleLogged = false;
  
  while (true) {
    const url = `${base}/customers?api_key=${apiKey}&page=${pageNum}&per_page=100`;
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
    console.log('[syncroImportPhoneNumbers] Fetching clients from Syncro...');
    const syncroClients = await getSyncroClients(apiKey, subdomain);
    console.log(`[syncroImportPhoneNumbers] Got ${syncroClients.length} clients from Syncro`);
    
    // Count upfront how many have phone data
    const withPhoneData = syncroClients.filter(c => c.phone || c.mobile).length;
    console.log(`[syncroImportPhoneNumbers] ${withPhoneData} Syncro clients have phone/mobile data`);
    
    // Fetch all existing clients from DB
    const existingClients = await base44.asServiceRole.entities.Client.list('-created_date', 5000);
    console.log(`[syncroImportPhoneNumbers] Found ${existingClients.length} existing clients in DB`);
    
    let updated = 0;
    let created = 0;
    let skipped = 0;
    const batchSize = 5; // Smaller batches to avoid rate limits
    
    // Process in batches to avoid resource exhaustion
    for (let i = 0; i < syncroClients.length; i += batchSize) {
      const batch = syncroClients.slice(i, i + batchSize);
      
      await Promise.all(batch.map(async (syncClient) => {
        // Syncro sends business_and_full_name, fullname, business_name, or individual names
        const companyName = syncClient.business_and_full_name || syncClient.business_name || syncClient.fullname || syncClient.name || '';
        const email = syncClient.email || '';
        
        if (!companyName) return;
        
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
        
        // Add per-record delay to avoid rate limits
        await sleep(150);
      }));
      
      // Delay between batches to avoid rate limits and resource spikes
      if (i + batchSize < syncroClients.length) {
        await sleep(500);
      }
    }
    
    console.log(`[syncroImportPhoneNumbers] Summary: ${withPhoneData} Syncro records have phone data, ${updated} updated, ${created} created, ${skipped} skipped (matched but no phones)`);
    
    return Response.json({
      success: true,
      synced_from_syncro: syncroClients.length,
      with_phone_data: withPhoneData,
      updated,
      created,
      skipped,
      message: `Synced ${syncroClients.length} Syncro clients: ${withPhoneData} have phone numbers, updated ${updated}, created ${created}`
    });
    
  } catch (error) {
    console.error('[syncroImportPhoneNumbers] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});