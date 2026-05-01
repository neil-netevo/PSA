import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

async function getSyncroClients(apiKey, subdomain) {
  const results = [];
  let pageNum = 1;
  const base = SYNCRO_BASE(subdomain);
  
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
    
    // Fetch all existing clients from DB
    const existingClients = await base44.asServiceRole.entities.Client.list('-created_date', 5000);
    console.log(`[syncroImportPhoneNumbers] Found ${existingClients.length} existing clients in DB`);
    
    let updated = 0;
    let created = 0;
    const batchSize = 10;
    
    // Process in batches to avoid resource exhaustion
    for (let i = 0; i < syncroClients.length; i += batchSize) {
      const batch = syncroClients.slice(i, i + batchSize);
      
      await Promise.all(batch.map(async (syncClient) => {
        const companyName = syncClient.business_and_first_name || syncClient.name || '';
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
        // Syncro uses business_phone and mobile_phone field names
        if (syncClient.business_phone) updateData.phone = syncClient.business_phone;
        if (syncClient.mobile_phone) updateData.mobile = syncClient.mobile_phone;
        
        if (existingClient) {
          if (Object.keys(updateData).length > 0) {
            await base44.asServiceRole.entities.Client.update(existingClient.id, updateData);
            updated++;
            console.log(`[syncroImportPhoneNumbers] Updated: ${companyName}`);
          }
        } else {
          const newClientData = {
            company_name: companyName,
            email: email || '',
            phone: syncClient.business_phone || '',
            mobile: syncClient.mobile_phone || '',
            address_line1: syncClient.address_line_1 || '',
            address_line2: syncClient.address_line_2 || '',
            city: syncClient.city || '',
            county: syncClient.state || '',
            postcode: syncClient.postal_code || '',
            country: syncClient.country || 'UK',
            status: 'Active',
            client_type: 'Prospect',
          };
          
          if (syncClient.first_name) newClientData.first_name = syncClient.first_name;
          if (syncClient.last_name) newClientData.last_name = syncClient.last_name;
          
          await base44.asServiceRole.entities.Client.create(newClientData);
          created++;
          console.log(`[syncroImportPhoneNumbers] Created: ${companyName}`);
        }
      }));
      
      // Delay between batches to avoid resource spikes
      if (i + batchSize < syncroClients.length) {
        await sleep(200);
      }
    }
    
    return Response.json({
      success: true,
      synced_from_syncro: syncroClients.length,
      updated,
      created,
      message: `Synced ${syncroClients.length} Syncro clients: updated ${updated} existing, created ${created} new`
    });
    
  } catch (error) {
    console.error('[syncroImportPhoneNumbers] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});