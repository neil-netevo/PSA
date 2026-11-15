import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  isConfigured, threatdownConfig, getToken, listSites, listSiteEndpoints, getSite,
  nameScore, normHost, normSerial, ThreatDownError,
} from '../../shared/threatdownApi.ts';

// Settings → Integrations → ThreatDown. Admin only. Reads from ThreatDown OneView; the only
// writes are to the PSA's own Client.threatdown_site_* and Asset.threatdown_endpoint_id fields.
//
// actions: status | test | sites | saveMapping | matchDevices | linkDevices

const MAPPABLE_TYPES = ['Managed Services', 'Internal'];

async function mappableClients(b: any) {
  const all = await b.asServiceRole.entities.Client.list('company_name', 5000);
  return all.filter((c: any) => MAPPABLE_TYPES.includes(c.client_type) || c.threatdown_site_id);
}

function suggest(client: any, sites: any[]) {
  let best: any = null;
  for (const s of sites) {
    const score = nameScore(client.company_name || '', s.name);
    if (!best || score > best.score) best = { site_id: s.id, site_name: s.name, score };
  }
  if (!best || best.score < 0.5) return null;
  return { ...best, confidence: best.score >= 0.8 ? 'high' : 'low' };
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }

  try {
    if (body.action === 'status') {
      const c = threatdownConfig();
      return Response.json({ success: true, configured: isConfigured(), mode: c.mode });
    }
    if (!isConfigured()) {
      return Response.json({ success: false, configured: false,
        error: 'ThreatDown is not configured: add THREATDOWN_CLIENT_ID and THREATDOWN_CLIENT_SECRET to .env' });
    }

    if (body.action === 'test') {
      const { base } = await getToken();
      const sites = await listSites();
      const clients = await mappableClients(b);
      return Response.json({
        success: true, connected: true, api: base, site_count: sites.length,
        mapped_count: clients.filter((c: any) => c.threatdown_site_id).length,
      });
    }

    if (body.action === 'sites') {
      const sites = await listSites();
      const clients = await mappableClients(b);
      const siteIds = new Set(sites.map((s) => s.id));
      const usedBy: Record<string, string> = {};
      for (const c of clients) if (c.threatdown_site_id) usedBy[c.threatdown_site_id] = c.id;
      return Response.json({
        success: true,
        sites: sites.map(({ raw: _r, ...s }) => ({ ...s, mapped_client_id: usedBy[s.id] || null })),
        clients: clients.map((c: any) => ({
          id: c.id, company_name: c.company_name, client_type: c.client_type,
          threatdown_site_id: c.threatdown_site_id || '', threatdown_site_name: c.threatdown_site_name || '',
          site_missing: !!c.threatdown_site_id && !siteIds.has(c.threatdown_site_id),
          suggestion: c.threatdown_site_id ? null : suggest(c, sites.filter((s) => !usedBy[s.id])),
        })),
      });
    }

    if (body.action === 'saveMapping') {
      const items = Array.isArray(body.mappings) ? body.mappings : [body];
      const saved = [];
      for (const m of items) {
        if (!m.client_id) continue;
        await b.asServiceRole.entities.Client.update(m.client_id, {
          threatdown_site_id: m.site_id ? String(m.site_id) : '',
          threatdown_site_name: m.site_id ? String(m.site_name || '') : '',
        });
        saved.push(m.client_id);
      }
      return Response.json({ success: true, saved: saved.length });
    }

    if (body.action === 'matchDevices') {
      const [client] = await b.asServiceRole.entities.Client.filter({ id: body.client_id });
      if (!client) return Response.json({ success: false, error: 'Client not found' }, { status: 404 });
      if (!client.threatdown_site_id) return Response.json({ success: false, error: 'Map this client to a ThreatDown site first' });

      const site = await getSite(client.threatdown_site_id);
      if (!site) return Response.json({ success: false, error: 'The mapped ThreatDown site is no longer in OneView. Map this client again.' });
      const [endpoints, assets] = await Promise.all([
        listSiteEndpoints(site.nebula_account_id),
        b.asServiceRole.entities.Asset.filter({ client_id: client.id }, 'name', 5000),
      ]);
      // Only computers can run the ThreatDown agent; ignore printers, phones, switches etc.
      const COMPUTER = /^(Desktop|Laptop|Server)$/;
      const candidates = assets.filter((a: any) =>
        !['Retired', 'Lost/Stolen', 'Donor'].includes(a.status) &&
        (a.rmm_node_id || a.threatdown_endpoint_id || COMPUTER.test(a.asset_type || '')));

      const byHost = new Map<string, any>(), bySerial = new Map<string, any>(), byLinked = new Map<string, any>();
      for (const a of candidates) {
        const h = normHost(a.name); if (h && !byHost.has(h)) byHost.set(h, a);
        const s = normSerial(a.serial_number); if (s && !bySerial.has(s)) bySerial.set(s, a);
        if (a.threatdown_endpoint_id) byLinked.set(a.threatdown_endpoint_id, a);
      }

      const used = new Set<string>();
      const matched: any[] = [], tdOnly: any[] = [];
      for (const e of endpoints) {
        let a = byLinked.get(e.id), how = 'linked';
        if (!a || used.has(a.id)) { a = byHost.get(normHost(e.hostname)); how = 'hostname'; }
        if (!a || used.has(a.id)) { a = bySerial.get(normSerial(e.serial)); how = 'serial'; }
        const ep = { id: e.id, hostname: e.hostname, serial: e.serial, os: e.os, last_seen: e.last_seen, agent_version: e.agent_version, protected: e.protected };
        if (a && !used.has(a.id)) {
          used.add(a.id);
          matched.push({ endpoint: ep, asset: { id: a.id, name: a.name, serial_number: a.serial_number || '', netlock: !!a.rmm_node_id },
            matched_by: how, linked: a.threatdown_endpoint_id === e.id });
        } else {
          tdOnly.push(ep);
        }
      }
      const psaOnly = candidates.filter((a: any) => !used.has(a.id)).map((a: any) => ({
        id: a.id, name: a.name, asset_type: a.asset_type || '', serial_number: a.serial_number || '',
        netlock: !!a.rmm_node_id, stale_link: !!a.threatdown_endpoint_id,
      }));
      return Response.json({
        success: true,
        client: { id: client.id, company_name: client.company_name, site_name: client.threatdown_site_name },
        counts: { endpoints: endpoints.length, assets: candidates.length, matched: matched.length,
          unprotected: psaOnly.length, threatdown_only: tdOnly.length },
        matched, unprotected: psaOnly, threatdown_only: tdOnly,
      });
    }

    if (body.action === 'linkDevices') {
      const assets = await b.asServiceRole.entities.Asset.filter({ client_id: body.client_id }, 'name', 5000);
      const own = new Set(assets.map((a: any) => a.id));
      let n = 0;
      for (const l of body.links || []) {
        if (!own.has(l.asset_id)) continue; // never touch another client's assets
        await b.asServiceRole.entities.Asset.update(l.asset_id, { threatdown_endpoint_id: l.endpoint_id ? String(l.endpoint_id) : '' });
        n++;
      }
      return Response.json({ success: true, linked: n });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    const err = e as ThreatDownError;
    console.error('[threatdownConnect]', err.message, err.detail || '');
    return Response.json({ success: false, error: err.message, detail: err.detail || undefined, status: err.status || undefined });
  }
});
