import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const fetchWithRetry = async (url, retries = 3) => {
  for (let i = 0; i < retries; i++) {
    const resp = await fetch(url);
    if (resp.status === 429) {
      const wait = (i + 1) * 5000;
      console.log(`Rate limited, waiting ${wait}ms...`);
      await sleep(wait);
      continue;
    }
    return resp;
  }
  throw new Error('Rate limit exceeded after retries');
};

const SYNCRO_BASE = (subdomain) => `https://${subdomain}.syncromsp.com/api/v1`;

// Map Syncro asset_type strings to our Asset entity enum values
const ASSET_TYPE_MAP = {
  'Desktop': 'Desktop',
  'Laptop': 'Laptop',
  'Notebook': 'Laptop',
  'Server': 'Server',
  'Network Device': 'Network Device',
  'Switch': 'Network Device',
  'Router': 'Network Device',
  'Firewall': 'Network Device',
  'Access Point': 'Network Device',
  'Printer': 'Printer',
  'Mobile': 'Mobile',
  'Mobile Phone': 'Mobile',
  'Smartphone': 'Mobile',
  'Tablet': 'Tablet',
  'iPad': 'Tablet',
  'Monitor': 'Monitor',
  'Display': 'Monitor',
  'Phone System': 'Phone System',
  'VoIP': 'Phone System',
  'VOIP': 'Phone System',
  'NAS': 'Server',
  'Workstation': 'Desktop',
  'All-in-One': 'Desktop',
};

function mapAssetType(syncroType) {
  if (!syncroType) return 'Other';
  // Try exact match first
  if (ASSET_TYPE_MAP[syncroType]) return ASSET_TYPE_MAP[syncroType];
  // Try case-insensitive
  const lower = syncroType.toLowerCase();
  for (const [k, v] of Object.entries(ASSET_TYPE_MAP)) {
    if (lower.includes(k.toLowerCase())) return v;
  }
  // Keyword fallbacks
  if (lower.includes('laptop') || lower.includes('notebook')) return 'Laptop';
  if (lower.includes('desktop') || lower.includes('workstation') || lower.includes('pc')) return 'Desktop';
  if (lower.includes('server') || lower.includes('nas')) return 'Server';
  if (lower.includes('switch') || lower.includes('router') || lower.includes('firewall') || lower.includes('network')) return 'Network Device';
  if (lower.includes('print')) return 'Printer';
  if (lower.includes('phone') || lower.includes('mobile') || lower.includes('smartphone')) return 'Mobile';
  if (lower.includes('tablet') || lower.includes('ipad')) return 'Tablet';
  if (lower.includes('monitor') || lower.includes('display') || lower.includes('screen')) return 'Monitor';
  return 'Other';
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const apiKey = Deno.env.get('SYNCRO_API_KEY');
    const subdomain = Deno.env.get('SYNCRO_SUBDOMAIN');
    if (!apiKey || !subdomain) {
      return Response.json({ error: 'SYNCRO_API_KEY and SYNCRO_SUBDOMAIN must be set' }, { status: 400 });
    }

    const base = SYNCRO_BASE(subdomain);
    const body = await req.json().catch(() => ({}));
    const { page = 1 } = body;

    const perPage = 25;
    const listUrl = `${base}/customer_assets?api_key=${apiKey}&page=${page}&per_page=${perPage}`;
    const listResp = await fetchWithRetry(listUrl);
    if (!listResp.ok) {
      return Response.json({ error: `Syncro API error: ${listResp.status}` }, { status: 500 });
    }
    const listData = await listResp.json();

    const syncroAssets = listData.assets || listData.customer_assets || [];
    const totalPages = listData.meta?.total_pages || 1;
    const hasMore = page < totalPages;

    if (syncroAssets.length === 0) {
      return Response.json({ created: 0, updated: 0, totalPages, hasMore, page, errors: [] });
    }

    // Load all existing clients once and build a customer_id -> base44 client id map
    const allClients = await base44.asServiceRole.entities.Client.list();
    const clientRefMap = {};
    for (const c of allClients) {
      if (c.client_ref) clientRefMap[String(c.client_ref)] = c.id;
    }

    // Build a map of syncro_asset_id -> existing base44 asset id
    const allExistingAssets = await base44.asServiceRole.entities.Asset.list();
    const existingAssetMap = {};
    for (const a of allExistingAssets) {
      const sid = a.custom_data?.syncro_asset_id;
      if (sid) existingAssetMap[String(sid)] = a.id;
    }

    let created = 0;
    let updated = 0;
    const errors = [];

    for (const asset of syncroAssets) {
      try {
        await sleep(500);

        const clientId = asset.customer_id ? (clientRefMap[String(asset.customer_id)] || null) : null;
        const isArchived = asset.archived === true || asset.archived === 'true' || asset.status === 'archived';

        const props = asset.properties || {};
        const kabuto = props.kabuto_information || {};
        const general = kabuto.general || {};
        const osInfo = kabuto.os || {};
        const macList = Array.isArray(general.mac) ? general.mac : [];

        const assetData = {
          name: asset.name || general.name || `Asset ${asset.id}`,
          asset_type: mapAssetType(general.form_factor || general.chassis_type || asset.asset_type),
          serial_number: general.serial_number || asset.serial || asset.serial_number || '',
          barcode: asset.barcode || asset.asset_tag || props.barcode || '',
          manufacturer: general.manufacturer || asset.manufacturer || '',
          model: general.model || asset.model_number || asset.model || '',
          os: osInfo.name || asset.os_name || '',
          os_version: osInfo.build || asset.os_version || '',
          ip_address: general.ip || asset.ip_address || '',
          mac_address: macList[0] || asset.mac_address || '',
          notes: asset.notes || '',
          status: isArchived ? 'Retired' : 'Active',
          client_id: clientId,
          custom_data: {
            syncro_asset_id: String(asset.id),
            syncro_customer_id: String(asset.customer_id || ''),
          },
        };

        const existingId = existingAssetMap[String(asset.id)];
        if (existingId) {
          await base44.asServiceRole.entities.Asset.update(existingId, assetData);
          updated++;
        } else {
          const newAsset = await base44.asServiceRole.entities.Asset.create(assetData);
          existingAssetMap[String(asset.id)] = newAsset.id;
          created++;
        }
      } catch (e) {
        errors.push(`Asset ${asset.id}: ${e.message}`);
      }
    }

    return Response.json({ created, updated, totalPages, hasMore, page, errors });
  } catch (e) {
    console.error(e);
    return Response.json({ error: e.message }, { status: 500 });
  }
});