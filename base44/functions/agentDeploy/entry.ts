import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { deviceUsage } from '../../shared/serviceDevices.ts';
import { apiGetAll, apiPost, NetLockApiError } from '../../shared/netlockApi.ts';
import { getSite, isConfigured as tdConfigured } from '../../shared/threatdownApi.ts';
import { companyFor, companyLine } from '../../shared/company.ts';
import { LEGACY_TOOLS } from '../../shared/legacyTools.ts';
import { quietStatus } from '../../shared/quietHours.ts';
import {
  approvePending, ensureClientTenant, findNetlockPackage, installerBase, linkProblem, linkUrls, newToken, THREATDOWN_DETECT, threatdownPushScript,
} from '../../shared/agentDeploy.ts';
import { linkDevices } from '../../shared/deviceInstall.ts';

// Client page → "Deploy agents". Makes, sends and tracks one-click installer links for NetLock
// RMM + ThreatDown, and pushes ThreatDown to machines that already have NetLock, so neither
// console needs opening. The customer-facing side is getAgentInstaller.
//
// actions: status | create | email | revoke | approve | pushThreatdown
//
// Emails observe quiet hours (Settings → Quiet Hours): one sent then is held in ScheduledMessage and
// sent when they end, unless the sender ticks "Send now" (_skip_quiet_hours). The held email comes
// back from processQuietHoursQueue without a user, so it carries a one-off send_key that must match
// the one saved on the link.

const WRITERS = ['admin', 'manager', 'technician'];
const HAS_TD = /malwarebytes|threatdown/i;

const publicLink = (d: any, base: string) => ({
  id: d.id, label: d.label || '', created_date: d.created_date, created_by_email: d.created_by_email || '',
  include_netlock: !!d.include_netlock, include_threatdown: !!d.include_threatdown, transfer: !!d.netlock_transfer,
  netlock_location_name: d.netlock_location_name || '', kind: d.kind || 'link', legacy_mode: d.legacy_mode || 'off', legacy_tools: d.legacy_tools || [], expires_at: d.expires_at, max_uses: d.max_uses || 0,
  use_count: d.use_count || 0, download_count: d.download_count || 0, mac_downloads: d.mac_downloads || 0, mobile_codes: (d.mobile_codes || []).length, revoked: !!d.revoked, sent_to: d.sent_to || '',
  last_used_at: d.last_used_at || null, devices: d.devices || [], problem: linkProblem(d), ...linkUrls(base, d.token),
});

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const db = b.asServiceRole.entities;
  // A held install email being sent after quiet hours (no user): only with the key saved on its link.
  let queuedSend = false;
  if (body.action === 'email' && body.send_key) {
    const [d] = body.deployment_id ? await db.AgentDeployment.filter({ id: body.deployment_id }).catch(() => []) : [];
    queuedSend = !!d?.queued_send_key && d.queued_send_key === body.send_key;
  }
  if (!user && !queuedSend) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!queuedSend && !WRITERS.includes(user.role)) return Response.json({ success: false, error: 'Only technicians, managers and admins can deploy agents.' }, { status: 403 });
  const base = installerBase(req);

  const loadClient = async (id: string) => {
    const [c] = id ? await db.Client.filter({ id }) : [];
    if (!c) throw new Error('Client not found');
    return c;
  };
  const loadDep = async (id: string) => {
    const [d] = id ? await db.AgentDeployment.filter({ id }) : [];
    if (!d) throw new Error('Link not found');
    return d;
  };

  try {
    if (body.action === 'status') {
      const client = await loadClient(body.client_id);
      const tenantId = Number(client.netlock_tenant_id) || 0;
      const [locations, devices, links, site] = await Promise.all([
        tenantId ? apiGetAll(`/v1/locations?tenantId=${tenantId}`).catch(() => []) : [],
        tenantId ? apiGetAll(`/v1/devices?tenantId=${tenantId}`).catch(() => []) : [],
        db.AgentDeployment.filter({ client_id: client.id }, '-created_date', 50),
        client.threatdown_site_id && tdConfigured() ? getSite(client.threatdown_site_id).catch(() => null) : null,
      ]);
      const windows = devices.filter((d: any) => d.tenantId === tenantId && String(d.platform).toLowerCase() === 'windows');
      return Response.json({
        success: true,
        netlock: {
          tenant_id: tenantId || null, location_name: client.netlock_location || '',
          locations: locations.map((l: any) => ({ id: l.id, name: l.name })),
          windows_devices: windows.length,
          missing_threatdown: windows.filter((d: any) => !HAS_TD.test(String(d.antivirusSolution || '')))
            .map((d: any) => ({ id: d.id, name: d.deviceName, online: !!d.online, antivirus: d.antivirusSolution || '' })),
        },
        threatdown: {
          configured: tdConfigured(), site_id: client.threatdown_site_id || '', site_name: client.threatdown_site_name || '',
          ready: !!site?.raw?.nebula_account_token,
          problem: !tdConfigured() ? 'ThreatDown API is not configured on the server.'
            : !client.threatdown_site_id ? 'Map this client to a ThreatDown site first (Settings → Integrations → ThreatDown).'
            : !site ? 'The mapped ThreatDown site was not found in OneView.'
            : !site.raw?.nebula_account_token ? 'ThreatDown did not return an install token for the site.' : '',
        },
        contacts: [client.email, ...((await db.ClientContact.filter({ client_id: client.id }).catch(() => [])).map((c: any) => c.email))]
          .filter(Boolean).filter((e: string, i: number, a: string[]) => a.indexOf(e) === i),
        links: links.map((d: any) => publicLink(d, base)),
      });
    }

    if (body.action === 'create') {
      const client = await loadClient(body.client_id);
      // A transfer link moves PCs from another NetLock server (ClickIT's) to ours, so it always includes NetLock.
      const transfer = body.transfer === true;
      const wantNl = transfer || body.netlock !== false, wantTd = body.threatdown !== false;
      if (!wantNl && !wantTd) throw new Error('Choose at least one agent to install.');

      let tenantId = Number(client.netlock_tenant_id) || 0, location: any = null;
      if (wantNl) {
        // The client's tenant, made now (with its first location) if it has none yet or the one it
        // was linked to has since been deleted in NetLock.
        const r = await ensureClientTenant(b, client, body.service_id || undefined);
        tenantId = r.tenant.id; location = r.location;
        const locs = await apiGetAll(`/v1/locations?tenantId=${tenantId}`);
        location = locs.find((l: any) => String(l.id) === String(body.location_id || ''))
          || locs.find((l: any) => l.name === client.netlock_location) || location || locs[0];
      }
      if (wantTd) {
        if (!tdConfigured() || !client.threatdown_site_id) throw new Error('This client is not mapped to a ThreatDown site yet (Settings → Integrations → ThreatDown).');
      }
      // A USB package works offline, so it can't be switched off later: new devices from it are only
      // approved automatically for 7 days, after which they wait for approval in NetLock.
      const usb = body.kind === 'usb';
      // Old tools from a previous provider: removing them needs the client's authorisation, recorded here.
      const legacyTools = (Array.isArray(body.legacy_tools) ? body.legacy_tools : []).filter((id: string) => LEGACY_TOOLS.some((t) => t.id === id));
      const legacyMode = legacyTools.length && ['check', 'remove'].includes(body.legacy_mode) ? body.legacy_mode : 'off';
      if (legacyMode === 'remove' && body.legacy_authorised !== true) throw new Error('Confirm the client has authorised removing their previous provider\'s tools.');
      const days = usb ? 7 : Math.min(Math.max(Number(body.expires_days) || 14, 1), 365);
      // For a service plan with a device limit, the link only covers the devices it has left.
      let maxUses = Math.max(Number(body.max_uses) || 0, 0);
      const svc = body.service_id ? (await db.ClientService.filter({ id: body.service_id }))[0] : null;
      if (svc && svc.client_id === client.id) {
        const u = await deviceUsage(db, svc, undefined, client);
        if (u.allowed != null && transfer) {
          // Moving PCs from ClickIT's NetLock doesn't add devices: the ones being moved are usually
          // already counted (ThreatDown, or an earlier attempt). So a transfer link may cover the
          // plan's whole allowance, not just the free places.
          maxUses = maxUses ? Math.min(maxUses, u.allowed) : u.allowed;
        } else if (u.allowed != null && u.left === 0 && body.reinstall === true && u.used > 0) {
          // Plan full, but this is a reinstall on devices it already counts (a failed or broken
          // install): the link covers at most that many PCs. A different PC would show as over the limit.
          maxUses = maxUses ? Math.min(maxUses, u.used) : u.used;
        } else if (u.allowed != null) {
          if (u.left === 0) throw new Error(`${svc.plan_name} covers ${u.allowed} device${u.allowed === 1 ? '' : 's'} and all ${u.allowed} are in use (${u.devices.join(', ')}). Remove a device or move them to a bigger plan first.`);
          maxUses = maxUses ? Math.min(maxUses, u.left!) : u.left!;
        }
      }
      const dep = await db.AgentDeployment.create({
        client_id: client.id, client_name: client.company_name || '',
        label: String(body.label || (transfer ? 'Move from ClickIT NetLock' : usb ? 'USB package' : '')).slice(0, 80), kind: usb ? 'usb' : 'link',
        token: newToken(), include_netlock: wantNl, include_threatdown: wantTd, netlock_transfer: transfer,
        netlock_tenant_id: wantNl ? String(tenantId) : '', netlock_location_id: location ? String(location.id) : '',
        netlock_location_name: location?.name || '', threatdown_site_id: wantTd ? client.threatdown_site_id : '',
        auto_approve: body.auto_approve !== false, expires_at: new Date(Date.now() + days * 86400_000).toISOString(),
        max_uses: maxUses, use_count: 0, download_count: 0, revoked: false, service_id: svc?.id || '', asset_id: String(body.asset_id || ''),
        created_by_email: user.email, devices: [],
        legacy_tools: legacyTools, legacy_mode: legacyMode,
        ...(legacyMode === 'remove' ? { legacy_authorised_by: user.email, legacy_authorised_at: new Date().toISOString() } : {}),
      });
      let warning = '';
      if (wantNl && !(await findNetlockPackage(tenantId, location ? Number(location.id) : undefined).catch(() => null))) {
        warning = 'NetLock is still building the installer for this location. The link will work once it has (usually a minute or two).';
      }
      return Response.json({ success: true, link: publicLink(dep, base), warning });
    }

    if (body.action === 'email') {
      const dep = await loadDep(body.deployment_id);
      const p = linkProblem(dep);
      if (p) throw new Error(p);
      const to = String(body.to || '').split(/[,;\s]+/).map((s) => s.trim()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
      if (!to.length) throw new Error('Enter an email address.');
      // Quiet hours: hold it until they end, unless the sender chose to send now.
      if (!queuedSend && !body._skip_quiet_hours) {
        const qh = await quietStatus(b.asServiceRole);
        if (qh.quiet) {
          // Several held emails for one link share its key.
          const send_key = dep.queued_send_key || crypto.randomUUID();
          if (!dep.queued_send_key) await db.AgentDeployment.update(dep.id, { queued_send_key: send_key });
          await db.ScheduledMessage.create({
            channel: 'email', send_after: qh.send_after, status: 'pending', queued_by: user?.email || 'system',
            payload: { _target_function: 'agentDeploy', action: 'email', deployment_id: dep.id, to: to.join(', '), message: body.message || '', send_key, queued_by_name: user?.full_name || user?.email || '', client_id: dep.client_id, subject: 'Install link' },
          });
          return Response.json({ success: true, queued: true, send_after: qh.send_after, sent: [], to });
        }
      }
      const co = await companyFor(b);
      const name = co.company_trading_name || co.company_name;
      const urls = linkUrls(base, dep.token);
      // Macs and phones only when the link covers them (ThreatDown site; Mobile Security seats for phones).
      const devs = await linkDevices(dep).catch(() => ({ windows: true, mac: false, mobile: false }));
      const where = ['Windows PC', devs.mac && 'Mac', devs.mobile && 'phone or tablet'].filter(Boolean) as string[];
      const onEach = where.length > 1 ? `on each ${where.slice(0, -1).join(', ')} or ${where[where.length - 1]} you want protected` : 'on each Windows PC';
      const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
      const note = body.message ? `<p>${esc(String(body.message)).replace(/\n/g, '<br>')}</p>` : '';
      const logo = co.company_logo_url ? `<p style="margin:0 0 18px"><img src="${esc(co.company_logo_url)}" alt="${esc(name)}" style="max-height:56px;max-width:220px"></p>` : '';
      const html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;color:#222;max-width:560px">
        ${logo}<p>Hello,</p>${note}
        <p>${dep.netlock_transfer
          ? `To move your computer's support over to ${esc(name)}, click the button below on each Windows PC and follow the three short steps on the page. It replaces the previous support agent; nothing else on the computer changes.`
          : `To set up ${esc(name)}'s protection${dep.include_netlock ? ' and support' : ''}, open the button below ${onEach} and follow the short steps on the page.`}</p>
        ${where.length > 1 ? `<p style="color:#444;font-size:14px">The page shows the right steps for the device you open it on. There's also a <a href="${urls.guide}">printable guide</a> covering every device.</p>` : ''}
        <p style="margin:24px 0"><a href="${urls.page}" style="background:#1d4ed8;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">${where.length > 1 && !dep.netlock_transfer ? 'Set up my device' : 'Set up my computer'}</a></p>
        <p style="color:#666;font-size:13px">The link works until ${new Date(dep.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. If you have any questions, just reply to this email.</p>
        <p>Thanks,<br>${esc(name)}</p><p style="color:#999;font-size:12px">${esc(companyLine(co))}</p></div>`;
      const subject = `Set up ${name} protection on your ${where.length > 1 && !dep.netlock_transfer ? 'devices' : 'computer'}`;
      for (const addr of to) await b.asServiceRole.integrations.Core.SendEmail({ to: addr, from_name: name, subject, body: html });
      await db.AgentDeployment.update(dep.id, { sent_to: [dep.sent_to, ...to].filter(Boolean).join(', ').slice(0, 500) });
      await db.ClientCommsLog.create({
        client_id: dep.client_id, channel: 'Email', direction: 'Outbound', subject, body: html, sent_at: new Date().toISOString(),
        recipient: to.join(', '), sent_by: user?.full_name || user?.email || String(body.queued_by_name || '') || 'system',
        delivery_status: 'sent', delivered_at: new Date().toISOString(),
        related_entity_type: 'AgentDeployment', related_entity_id: dep.id, source: 'Agent deployment link',
      }).catch(() => {});
      return Response.json({ success: true, sent: to });
    }

    if (body.action === 'revoke') {
      const dep = await loadDep(body.deployment_id);
      await db.AgentDeployment.update(dep.id, { revoked: true });
      return Response.json({ success: true });
    }

    if (body.action === 'approve') {
      const dep = await loadDep(body.deployment_id);
      if (!dep.netlock_tenant_id) throw new Error('This link does not install NetLock.');
      const names = (dep.devices || []).map((d: any) => d.hostname).filter(Boolean);
      const approved = await approvePending(Number(dep.netlock_tenant_id), names);
      return Response.json({ success: true, approved });
    }

    if (body.action === 'pushThreatdown') {
      // Install ThreatDown on this client's NetLock machines that don't have it, as SYSTEM,
      // through a NetLock software deployment. Machines that are offline get it when they're back.
      const client = await loadClient(body.client_id);
      const tenantId = Number(client.netlock_tenant_id) || 0;
      if (!tenantId) throw new Error('This client has no NetLock tenant yet.');
      if (!tdConfigured() || !client.threatdown_site_id) throw new Error('This client is not mapped to a ThreatDown site yet.');
      const site = await getSite(client.threatdown_site_id);
      const tok = site?.raw?.nebula_account_token;
      if (!tok) throw new Error('ThreatDown did not return an install token for this client\'s site.');
      const devices = (await apiGetAll(`/v1/devices?tenantId=${tenantId}`))
        .filter((d: any) => d.tenantId === tenantId && String(d.platform).toLowerCase() === 'windows');
      const want = Array.isArray(body.device_ids) && body.device_ids.length ? new Set(body.device_ids.map(Number)) : null;
      const targets = devices.filter((d: any) => want ? want.has(d.id) : !HAS_TD.test(String(d.antivirusSolution || '')));
      if (!targets.length) return Response.json({ success: true, queued: 0, message: 'Every Windows machine already has ThreatDown.' });
      const job = await apiPost('/v1/software-deployments', undefined, {
        name: `ThreatDown – ${client.company_name} – ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
        description: `Started from the PSA by ${user.email}`,
        expiresAt: new Date(Date.now() + 14 * 86400_000).toISOString(),
        retryMax: 3, retryBackoffMinutes: 30,
        items: [{
          action: 'install', sourceType: 'script', scriptShell: 'powershell', requiresElevation: true,
          scriptBody: threatdownPushScript(tok), detectionScript: THREATDOWN_DETECT, detectionWindowSeconds: 600,
        }],
        targets: { devices: targets.map((d: any) => d.id) },
      });
      return Response.json({ success: true, queued: targets.length, job_id: job?.id ?? null, devices: targets.map((d: any) => d.deviceName) });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    const err = e as Error;
    console.error('[agentDeploy]', body.action, err.message);
    const msg = e instanceof NetLockApiError && e.code === 'insufficient_scope'
      ? `The PSA's NetLock API token is missing a permission: ${e.detail}. Add it to the token in NetLock (Settings → API tokens).`
      : err.message;
    return Response.json({ success: false, error: msg });
  }
});
