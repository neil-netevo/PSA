import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { apiGet, apiGetAll, NetLockApiError } from '../../shared/netlockApi.ts';
import { planOf } from '../../shared/servicePlans.ts';
import { deviceIdOf, deviceRule, MODE_LABEL, modeOf, POLICY_FOR, setDeviceRemoteMode } from '../../shared/remoteAccess.ts';
import { advancePower, POWER_SCRIPT_VERSION, powerNeeded, queuedPower, removePower, type PowerState } from '../../shared/remotePower.ts';

// Asset → Remote access. Records the customer's authorisation for remote access to one device
// (with permission each time / without asking / not authorised), puts the device on pay-as-you-go
// remote support, installs the NetLock agent if it hasn't got one, and sets the device's remote
// control in NetLock to match. See shared/remoteAccess.ts.
//
// Once access is authorised it also turns off sleep / hibernate / hard-disk turn-off on the PC
// (shared/remotePower.ts), now if it's online, else from the power_sweep workflow.
//
// actions: get | save | install_link | power_run | power_sweep (workflow)

const WRITERS = ['admin', 'manager', 'technician'];
const METHODS = ['Verbal', 'Email', 'Signed form', 'Booking-in form', 'Customer portal', 'Other'];
const short = (h: any) => String(h || '').trim().toLowerCase().split('.')[0];

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!WRITERS.includes(user.role)) return Response.json({ success: false, error: 'Only technicians, managers and admins can change remote access.' }, { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const db = b.asServiceRole.entities;
  const one = async (e: string, id: string) => (id ? (await db[e].filter({ id }))[0] : null) || null;

  /** Everything the tab shows, and the device auto-linked from a finished install. */
  async function state(asset: any) {
    const client = await one('Client', asset.client_id);
    const live = client ? (await db.ClientService.filter({ client_id: client.id })).filter((s: any) => s.status !== 'ended') : [];
    const withPlans = await Promise.all(live.map(async (s: any) => ({ s, plan: planOf(await one('Product', s.product_id)) })));
    const managed = withPlans.find((x) => x.plan.kind === 'managed' && x.plan.netlock);
    const payg = withPlans.find((x) => x.plan.kind === 'payg');
    const products = await db.Product.list('name', 5000);
    const paygProduct = products.find((p: any) => p.service_plan?.enabled && p.service_plan?.kind === 'payg' && p.is_active !== false && !p.disabled);

    // Links made for this asset; once one has installed, link the NetLock device by name.
    const deps = (await db.AgentDeployment.filter({ client_id: asset.client_id }, '-created_date', 50)).filter((d: any) => d.asset_id === asset.id);
    let device: any = null, netlockError = '';
    const tenantId = Number(client?.netlock_tenant_id) || 0;
    try {
      if (!deviceIdOf(asset) && tenantId) {
        const installed = deps.flatMap((d: any) => (d.devices || []).filter((x: any) => ['installed', 'already_installed'].includes(x.netlock)).map((x: any) => short(x.hostname)));
        const names = new Set([...installed, short(asset.name)].filter(Boolean));
        const found = (await apiGetAll(`/v1/devices?tenantId=${tenantId}`)).find((d: any) => d.tenantId === tenantId && names.has(short(d.deviceName)));
        if (found) {
          asset.rmm_node_id = `nl_${found.id}`;
          await db.Asset.update(asset.id, { rmm_node_id: asset.rmm_node_id });
        }
      }
      const id = deviceIdOf(asset);
      if (id) {
        const d = await apiGet(`/v1/devices/${id}`).catch(() => null);
        const rule = d ? await deviceRule(id) : null;
        device = d ? { id, name: d.deviceName, online: !!d.online, last_seen: d.lastAccess, platform: d.platform, tenant: d.tenantName,
          rule_policy: rule?.policyName || null } : { id, missing: true };
      }
    } catch (e) { netlockError = (e as Error).message; }

    return {
      asset: {
        id: asset.id, name: asset.name, client_id: asset.client_id, mode: modeOf(asset),
        remote_attended: !!asset.remote_attended, remote_unattended: !!asset.remote_unattended,
        remote_authorised_by: asset.remote_authorised_by || '', remote_authorised_method: asset.remote_authorised_method || '',
        remote_authorised_at: asset.remote_authorised_at || null, remote_recorded_by: asset.remote_recorded_by || '',
        remote_notes: asset.remote_notes || '', remote_billing: asset.remote_billing || '', remote_policy: asset.remote_policy || '',
        remote_access_log: (asset.remote_access_log || []).slice(-20).reverse(),
        remote_power: asset.remote_power || null,
      },
      client: client ? { id: client.id, name: client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim(), email: client.email || '', netlock: !!tenantId } : null,
      managed: managed ? { id: managed.s.id, name: managed.s.plan_name, policy: managed.plan.netlock_policy || '' } : null,
      payg: payg ? { id: payg.s.id, name: payg.s.plan_name, status: payg.s.status, mode: payg.s.payg_mode, rate: payg.plan.payg_rate, block: payg.plan.payg_block_minutes } : null,
      payg_product: paygProduct ? { id: paygProduct.id, name: paygProduct.name, rate: planOf(paygProduct).payg_rate } : null,
      device, netlock_error: netlockError,
      links: deps.map((d: any) => ({ id: d.id, created_date: d.created_date, revoked: !!d.revoked, expires_at: d.expires_at, use_count: d.use_count || 0,
        sent_to: d.sent_to || '', devices: (d.devices || []).map((x: any) => ({ hostname: x.hostname, netlock: x.netlock, stage: x.stage, at: x.at })) })),
      policies: POLICY_FOR,
    };
  }

  /** Collect / send the power script for one asset, save and return the new state (null = nothing to do). */
  async function stepPower(asset: any, device: any): Promise<PowerState | null> {
    const id = deviceIdOf(asset);
    if (!id || !device || device.missing) return null;
    const p = asset.remote_power;
    const cur: PowerState = p?.version === POWER_SCRIPT_VERSION && ['pending', 'sent'].includes(p.status) ? p : queuedPower(user.email);
    const next = await advancePower(id, cur, device);
    await db.Asset.update(asset.id, { remote_power: next });
    asset.remote_power = next;
    return next;
  }

  try {
    // Workflow: every authorised asset whose PC hasn't had the power settings yet.
    if (body.action === 'power_sweep') {
      const list = (await db.Asset.list('-updated_date', 5000)).filter((a: any) => a.client_id && powerNeeded(a)).slice(0, 40);
      const out: any[] = [];
      for (const a of list) {
        try {
          const st = await state(a); // also links a NetLock device that has installed since
          const p = await stepPower(a, st.device);
          out.push({ asset: a.name, status: p?.status || 'no device' });
        } catch (e) { out.push({ asset: a.name, error: (e as Error).message }); }
      }
      return Response.json({ success: true, checked: out.length, results: out });
    }

    const asset = await one('Asset', body.asset_id);
    if (!asset) throw new Error('Asset not found');
    if (!asset.client_id) throw new Error('Give this asset a client first.');

    if (body.action === 'get') return Response.json({ success: true, ...(await state(asset)) });

    if (body.action === 'save') {
      const attended = !!body.remote_attended || !!body.remote_unattended; // without-asking includes with-permission
      const unattended = !!body.remote_unattended;
      const by = String(body.remote_authorised_by || '').trim().slice(0, 120);
      const method = METHODS.includes(body.remote_authorised_method) ? body.remote_authorised_method : '';
      if ((attended || unattended) && (!by || !method)) throw new Error('Say who authorised remote access and how.');
      const st = await state(asset);
      const billing = ['payg', 'plan', 'none'].includes(body.remote_billing) ? body.remote_billing : (st.managed ? 'plan' : 'payg');
      const mode = unattended ? 'unattended' : attended ? 'attended' : 'off';
      const changedAuth = attended !== !!asset.remote_attended || unattended !== !!asset.remote_unattended || by !== (asset.remote_authorised_by || '');
      const notes: string[] = [];

      // Pay-as-you-go: the client needs a PAYG plan; add one if they haven't got it.
      let serviceId = billing === 'plan' ? st.managed?.id || '' : billing === 'payg' ? st.payg?.id || '' : '';
      if (billing === 'payg' && !st.payg) {
        if (!st.payg_product) throw new Error('No pay-as-you-go plan is set up. Tick "This is a service plan" (pay-as-you-go) on the remote support product first.');
        const r = await b.functions.invoke('managedServices', {
          action: 'add', client_id: asset.client_id, product_id: st.payg_product.id, source_type: 'asset', source_id: asset.id,
          notes: `Added for remote access to ${asset.name}`,
        });
        const svc = r?.data?.service;
        if (!svc?.id) throw new Error(r?.data?.error || 'Could not add the pay-as-you-go plan.');
        serviceId = svc.id;
        notes.push(`${st.payg_product.name} added to the client`);
      }

      // NetLock: only devices not covered by a managed plan's policy get their own rule.
      let policy = asset.remote_policy || '', ruleId = asset.remote_policy_rule_id || '';
      const devId = deviceIdOf(asset);
      if (devId && st.device && !st.device.missing) {
        if (st.managed && billing === 'plan') {
          notes.push(`NetLock not changed: remote control comes from the ${st.managed.name} policy (${st.managed.policy || 'tenant policy'})`);
        } else {
          const r = await setDeviceRemoteMode(devId, st.device.name, mode);
          policy = r.policy; ruleId = r.rule_id;
          notes.push(r.changed ? `NetLock: ${st.device.name} moved to ${r.policy}` : `NetLock: ${st.device.name} already on ${r.policy}`);
        }
      } else if (mode !== 'off') {
        notes.push('No NetLock agent on this device yet: send an install link.');
      }

      // Power settings: queue a fresh run when access is newly authorised, then send it if the PC is online.
      let power: PowerState | null = asset.remote_power || null;
      if (mode !== 'off') {
        const fresh = modeOf(asset) === 'off' || !power || power.version !== POWER_SCRIPT_VERSION || ['failed', 'unsupported'].includes(power.status);
        if (fresh) power = queuedPower(user.email);
        if (power!.status !== 'done' && devId && st.device && !st.device.missing) {
          try {
            power = await advancePower(devId, power!, st.device);
          } catch (e) { power = { ...power!, detail: `Could not send yet: ${(e as Error).message}` }; }
        }
        notes.push(power!.status === 'done' ? 'Power saving already off'
          : power!.status === 'sent' ? 'Power-settings job added: sleep and hard-disk turn-off will be switched off on the PC'
          : power!.status === 'unsupported' ? String(power!.detail)
          : 'Sleep and hard-disk power saving will be turned off once the NetLock agent is linked');
      } else if (devId && asset.remote_power) {
        // Access withdrawn: stop the job (what it already set stays on the PC).
        try { await removePower(devId); power = null; notes.push('Power-settings job removed'); }
        catch (e) { notes.push(`Could not remove the power-settings job: ${(e as Error).message}`); }
      }

      const now = new Date().toISOString();
      const entry = { at: now, by: user.email, mode, authorised_by: by, method, billing, note: String(body.remote_notes || '').slice(0, 300), result: notes.join(' · ') };
      await db.Asset.update(asset.id, {
        remote_attended: attended, remote_unattended: unattended, remote_authorised_by: by, remote_authorised_method: method,
        remote_authorised_at: changedAuth || !asset.remote_authorised_at ? now : asset.remote_authorised_at,
        remote_recorded_by: user.email, remote_notes: String(body.remote_notes || '').slice(0, 1000),
        remote_billing: billing, remote_service_id: serviceId, remote_policy: policy, remote_policy_rule_id: ruleId,
        remote_access_log: [...(asset.remote_access_log || []), entry].slice(-100),
        remote_power: power,
      });
      return Response.json({ success: true, message: `${MODE_LABEL[mode]}. ${notes.join('. ')}`.trim(), ...(await state(await one('Asset', asset.id))) });
    }

    // Run the power settings again now (or as soon as the PC is online).
    if (body.action === 'power_run' || body.action === 'power_check') {
      if (modeOf(asset) === 'off') throw new Error('Remote access is not authorised on this device.');
      const st = await state(asset);
      if (!st.device || st.device.missing) throw new Error('No NetLock agent is linked to this asset yet.');
      if (body.action === 'power_run') asset.remote_power = queuedPower(user.email);
      else if (!asset.remote_power || asset.remote_power.status !== 'sent') return Response.json({ success: true, ...st });
      const p = await stepPower(asset, st.device);
      return Response.json({ success: true, power: p, ...(await state(asset)) });
    }

    if (body.action === 'install_link') {
      // NetLock only, one PC, tied to this asset so the device links itself once installed.
      const st = await state(asset);
      const serviceId = asset.remote_service_id || st.payg?.id || st.managed?.id || '';
      const r = await b.functions.invoke('agentDeploy', {
        action: 'create', client_id: asset.client_id, netlock: true, threatdown: false, max_uses: 1, expires_days: 14,
        label: `Remote access – ${asset.name}`.slice(0, 80), service_id: serviceId, asset_id: asset.id,
      });
      const d = r?.data || {};
      if (!d.success) throw new Error(d.error || 'Could not make the install link.');
      // The plan's "Install" step then follows this link.
      if (serviceId) await b.functions.invoke('managedServices', { action: 'attach_deployment', service_id: serviceId, deployment_id: d.link.id }).catch(() => {});
      return Response.json({ success: true, link: d.link, warning: d.warning || '' });
    }

    return Response.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    const err = e as Error;
    console.error('[assetRemoteAccess]', body.action, err.message);
    const msg = e instanceof NetLockApiError && e.code === 'insufficient_scope'
      ? `The PSA's NetLock API token is missing a permission: ${e.detail}.` : err.message;
    return Response.json({ success: false, error: msg });
  }
});
