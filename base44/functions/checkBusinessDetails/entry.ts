import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { secrets } from 'base44:runtime';

const CH_BASE = 'https://api.company-information.service.gov.uk';

function chAuthHeader() {
  const key = (secrets.get('COMPANIES_HOUSE_API_KEY') || '').trim();
  if (!key) return null;
  return 'Basic ' + btoa(key + ':');
}

function formatAddress(addr) {
  if (!addr) return '';
  return [
    addr.address_line_1,
    addr.address_line_2,
    addr.locality,
    addr.region,
    addr.postal_code,
    addr.country,
  ].filter(Boolean).join(', ');
}

async function searchCompanyByName(name, authHeader) {
  const url = `${CH_BASE}/search/companies?q=${encodeURIComponent(name)}&items_per_page=1`;
  const res = await fetch(url, { headers: { Authorization: authHeader } });
  if (!res.ok) return null;
  const data = await res.json();
  const match = data.items?.[0];
  if (!match) return null;
  // Basic similarity check — only use if the name is a close match
  const normalize = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const matchName = match.title || match.company_name || '';
  if (normalize(matchName).includes(normalize(name).substring(0, 10))) {
    return match.company_number;
  }
  return null;
}

async function fetchCompanyProfile(companyNumber, authHeader) {
  const res = await fetch(`${CH_BASE}/company/${companyNumber}`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) return null;
  return res.json();
}

async function fetchOfficers(companyNumber, authHeader) {
  const res = await fetch(`${CH_BASE}/company/${companyNumber}/officers`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) return { items: [] };
  return res.json();
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'manager') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { client_id } = body;
    if (!client_id) return Response.json({ error: 'client_id required' }, { status: 400 });

    const client = await base44.entities.Client.get(client_id);
    if (!client) return Response.json({ error: 'Client not found' }, { status: 404 });

    const companyName = client.company_name;
    if (!companyName) return Response.json({ error: 'Client has no company name' }, { status: 400 });

    let companyNumber = client.company_number || '';
    let chData = {};
    let dataSource = 'Web Search Only';
    const authHeader = chAuthHeader();

    // ─── Companies House lookup ────────────────────────────────────────────
    if (authHeader) {
      try {
        // If no company number, try to find it by name
        if (!companyNumber) {
          const found = await searchCompanyByName(companyName, authHeader);
          if (found) companyNumber = found;
        }

        if (companyNumber) {
          const profile = await fetchCompanyProfile(companyNumber, authHeader);
          if (profile) {
            chData = {
              company_status: profile.company_status,
              company_type: profile.type,
              incorporation_date: profile.date_of_creation,
              sic_codes: profile.sic_codes || [],
              registered_address: formatAddress(profile.registered_office_address),
              accounts_last_made_up_to: profile.accounts?.last_accounts?.made_up_to || '',
              accounts_next_due: profile.accounts?.next_due || '',
            };
            dataSource = 'Companies House + Web';
          }

          const officersData = await fetchOfficers(companyNumber, authHeader);
          chData.directors = (officersData.items || [])
            .filter(o => !o.resigned_on)
            .map(o => ({
              name: o.name,
              role: o.officer_role,
              appointed_on: o.appointed_on || '',
              nationality: o.nationality || '',
              resigned_on: o.resigned_on || '',
            }));
        }
      } catch (err) {
        console.error('Companies House lookup failed:', err.message);
        // Continue with web search only
      }
    }

    // ─── AI web search for employees, turnover, business description ───────
    let webData = {};
    try {
      const llmResult = await base44.integrations.Core.InvokeLLM({
        prompt: `Search the internet for publicly available information about the UK company "${companyName}"${companyNumber ? ` (Companies House number ${companyNumber})` : ''}.

Find the following information from public sources such as LinkedIn, the company's own website, business directories (e.g. endole.co.uk, bizdb.co.uk), and Companies House filings:

1. Approximate number of employees (a single number if available)
2. Employee count range (e.g. "1-10", "11-50", "51-200", "201-500")
3. Approximate annual turnover in GBP (a single number if available)
4. The year or financial period the turnover figure relates to
5. A brief one-sentence description of what the business does

If you cannot find a specific number for employees or turnover, return 0 and provide the range if available. Return only the JSON data.`,
        add_context_from_internet: true,
        model: 'gemini_3_flash',
        response_json_schema: {
          type: 'object',
          properties: {
            employee_count: { type: 'number' },
            employee_count_range: { type: 'string' },
            turnover: { type: 'number' },
            turnover_year: { type: 'string' },
            business_description: { type: 'string' },
          },
        },
      });
      webData = llmResult || {};
    } catch (err) {
      console.error('Web search failed:', err.message);
    }

    // ─── Determine operating status ───────────────────────────────────────
    let isOperating;
    if (chData.company_status) {
      isOperating = chData.company_status === 'active';
    } else if (webData.business_description) {
      // No CH data but web found info — assume operating
      isOperating = true;
    } else {
      isOperating = null;
    }

    const checkData = {
      client_id,
      company_name: companyName,
      company_number: companyNumber,
      is_operating: isOperating,
      company_status: chData.company_status || (isOperating === true ? 'active' : 'unknown'),
      company_type: chData.company_type || '',
      incorporation_date: chData.incorporation_date || '',
      registered_address: chData.registered_address || '',
      sic_codes: chData.sic_codes || [],
      sic_description: webData.business_description || '',
      employee_count: webData.employee_count || 0,
      employee_count_range: webData.employee_count_range || '',
      turnover: webData.turnover || 0,
      turnover_year: webData.turnover_year || '',
      directors: chData.directors || [],
      accounts_last_made_up_to: chData.accounts_last_made_up_to || '',
      accounts_next_due: chData.accounts_next_due || '',
      data_source: dataSource,
      check_status: 'completed',
      error: '',
      last_checked: new Date().toISOString(),
    };

    // Upsert: update existing record or create new
    const existing = await base44.entities.BusinessCheck.filter({ client_id });
    let record;
    if (existing.length > 0) {
      record = await base44.entities.BusinessCheck.update(existing[0].id, checkData);
    } else {
      record = await base44.entities.BusinessCheck.create(checkData);
    }

    return Response.json(record);
  } catch (error) {
    console.error('checkBusinessDetails error:', error);
    return Response.json({ error: error.message, check_status: 'failed' }, { status: 500 });
  }
}