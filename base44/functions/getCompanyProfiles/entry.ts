import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { loadCompanyProfiles } from '../../shared/company.ts';

// Company details for the app's screens and printed documents (see src/lib/company.js).
// Public pages (portal, quote view, health check) call this without signing in, so they
// get contact details only; signed-in staff also get bank details for invoices.
const PUBLIC_KEYS = /^(company_|address_|website_url$)/;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    const p = await loadCompanyProfiles(base44);
    const strip = (co: Record<string, unknown>) =>
      user ? co : Object.fromEntries(Object.entries(co).filter(([k]) => PUBLIC_KEYS.test(k)));
    return Response.json({ current: strip(p.current), legacy: strip(p.legacy), cutover: p.cutover });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});
