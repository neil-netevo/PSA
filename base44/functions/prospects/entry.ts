// Sales prospects (Client status "Prospect"): stage changes, Mark as won / Lost, CSV import,
// distance from base and the CRM summary. Also the Client trigger that keeps stage history
// (workflow "Prospects - Stage History").
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import {
  isProspect, onClientChange, wonPatch, lostPatch, importProspects, distanceFromBase, normCompanyNumber, chLegalForm,
  SALES_STAGES, LOST_REASONS,
} from '../../shared/prospects.ts';
import { draftOpeningLines, loadAssistant } from '../../shared/salesAssistant.ts';
import { aiConfigured } from '../../shared/aiClient.ts';
import { contactAdded } from '../../shared/leadFinder.ts';
import { stageTasks, moveMeetingPrep, board, loadTargets, saveTargets, dailyChecks } from '../../shared/pipeline.ts';

const APP_URL = () => (Deno.env.get('APP_URL') || Deno.env.get('PUBLIC_APP_URL') || '').replace(/\/$/, '');

const STAFF = ['admin', 'manager', 'technician', 'sales'];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const body = await req.json().catch(() => ({}));
  const user = await base44.auth.me().catch(() => null);

  // Client entity trigger (create/update).
  if (body?.event?.entity_name === 'Client') {
    try {
      const r: any = await onClientChange(sr.entities, body, user?.email || 'system');
      // Automatic pipeline tasks for the new stage, and keep the meeting-prep task on the meeting date.
      const id = body?.event?.entity_id || body?.data?.id;
      const cur = id ? (await sr.entities.Client.filter({ id: String(id) }))[0] : null;
      if (cur && r.history) r.tasks = (await stageTasks(sr.entities, cur, r.history, { appUrl: APP_URL() })).map((t: any) => t.id);
      else if (cur && (body?.changed_fields || []).includes('meeting_at')) r.moved_prep = !!(await moveMeetingPrep(sr.entities, cur));
      // A Lead Finder prospect got an email: start its segment's sequence.
      if (cur && (body?.changed_fields || []).includes('email')) r.contact = await contactAdded(sr.entities, cur).catch(() => null);
      return Response.json({ success: true, ...r });
    } catch (e) {
      console.error('prospects trigger:', (e as Error).message);
      return Response.json({ error: (e as Error).message }, { status: 500 });
    }
  }

  // Scheduled (workflow "Pipeline - Daily Checks"): stale Engaged / Proposal sent, renewal windows, Lost on timing.
  if (body?.action === 'daily_checks') {
    if (user && user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    return Response.json({ success: true, ...(await dailyChecks(sr.entities)) });
  }

  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!STAFF.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const { action } = body;
  // Writes go through the person's own access, so the stage history records who did it.
  const db = base44.entities;
  const getClient = async (id: string) => (id ? (await sr.entities.Client.filter({ id: String(id) }))[0] || null : null); // no id → nothing, not the first client

  try {
    if (action === 'mark_won') {
      const c = await getClient(body.client_id);
      if (!c) return Response.json({ error: 'Client not found' }, { status: 404 });
      if (!isProspect(c) && c.sales_stage !== 'Lost') return Response.json({ error: 'Only a prospect can be marked as won' }, { status: 400 });
      const patch = wonPatch(c);
      await db.Client.update(c.id, patch);
      return Response.json({ success: true, client: { ...c, ...patch } });
    }

    if (action === 'set_stage') {
      const c = await getClient(body.client_id);
      if (!c) return Response.json({ error: 'Client not found' }, { status: 404 });
      const stage = body.stage;
      if (!SALES_STAGES.includes(stage)) return Response.json({ error: 'Unknown stage' }, { status: 400 });
      if (stage === 'Won') {
        const patch = wonPatch(c);
        await db.Client.update(c.id, patch);
        return Response.json({ success: true, client: { ...c, ...patch } });
      }
      let patch: any;
      if (stage === 'Lost') {
        if (!LOST_REASONS.includes(body.lost_reason)) return Response.json({ error: 'Choose why it was lost' }, { status: 400 });
        patch = lostPatch(body.lost_reason);
      } else {
        patch = { sales_stage: stage, stage_changed_at: new Date().toISOString(), lost_reason: null };
        if (stage === 'Meeting booked' && body.meeting_at) {
          const t = Date.parse(body.meeting_at);
          if (!Number.isFinite(t)) return Response.json({ error: 'The meeting date isn\'t valid' }, { status: 400 });
          patch.meeting_at = new Date(t).toISOString();
        }
        // Re-opening a lost or won record puts it back in the pipeline as a prospect.
        if (!isProspect(c) && c.sales_stage === 'Lost') patch.status = 'Prospect';
      }
      if (c.sales_stage === stage && stage !== 'Lost') return Response.json({ success: true, client: c, unchanged: true });
      await db.Client.update(c.id, patch);
      return Response.json({ success: true, client: { ...c, ...patch } });
    }

    // Save the sales fields from the client record (checks company number is unique).
    if (action === 'update_sales') {
      const c = await getClient(body.client_id);
      if (!c) return Response.json({ error: 'Client not found' }, { status: 404 });
      const allowed = ['legal_form', 'company_number', 'sic_codes', 'segment', 'staff_count', 'distance_miles', 'lead_score', 'lead_source',
        'last_trigger', 'last_trigger_at', 'current_it_provider', 'provider_renewal_month', 'sales_owner', 'meeting_at'];
      const patch: any = {};
      for (const k of allowed) if (k in (body.fields || {})) patch[k] = body.fields[k] === '' ? null : body.fields[k];
      if (patch.company_number) {
        patch.company_number = normCompanyNumber(patch.company_number);
        const same = await sr.entities.Client.filter({ company_number: patch.company_number });
        const other = same.find((x: any) => x.id !== c.id);
        if (other) return Response.json({ error: `Company number ${patch.company_number} is already on ${other.company_name}` }, { status: 409 });
      }
      if (patch.lead_score != null) {
        const n = Number(patch.lead_score);
        if (!Number.isFinite(n) || n < 0 || n > 100) return Response.json({ error: 'Lead score is 0 to 100' }, { status: 400 });
        patch.lead_score = Math.round(n);
      }
      if (patch.provider_renewal_month != null) {
        const m = Number(patch.provider_renewal_month);
        if (!Number.isInteger(m) || m < 1 || m > 12) return Response.json({ error: 'Renewal month is 1 to 12' }, { status: 400 });
        patch.provider_renewal_month = m;
      }
      if (patch.meeting_at != null) {
        const t = Date.parse(patch.meeting_at);
        if (!Number.isFinite(t)) return Response.json({ error: 'The meeting date isn\'t valid' }, { status: 400 });
        patch.meeting_at = new Date(t).toISOString();
      }
      if (patch.staff_count != null) patch.staff_count = Math.max(0, Math.round(Number(patch.staff_count) || 0));
      if (patch.distance_miles != null) patch.distance_miles = Math.round(Number(patch.distance_miles) * 10) / 10;
      if (Array.isArray(patch.sic_codes)) patch.sic_codes = patch.sic_codes.map((s: any) => String(s).trim()).filter(Boolean);
      await db.Client.update(c.id, patch);
      return Response.json({ success: true, client: { ...c, ...patch } });
    }

    // Legal form from Companies House (company profile type), for the consent rules. Saves it unless dry_run.
    if (action === 'legal_form_lookup') {
      const c = await getClient(body.client_id);
      if (!c) return Response.json({ error: 'Client not found' }, { status: 404 });
      const num = normCompanyNumber(body.company_number || c.company_number || '');
      if (!num) return Response.json({ error: 'Add the company number first' }, { status: 400 });
      const key = (Deno.env.get('COMPANIES_HOUSE_API_KEY') || '').trim();
      if (!key) return Response.json({ error: 'Companies House lookup isn\'t set up (COMPANIES_HOUSE_API_KEY). Set the legal form by hand.' }, { status: 400 });
      const r = await fetch(`https://api.company-information.service.gov.uk/company/${encodeURIComponent(num)}`, { headers: { Authorization: 'Basic ' + btoa(key + ':') } });
      if (r.status === 404) return Response.json({ error: `Companies House has no company ${num}` }, { status: 404 });
      if (!r.ok) return Response.json({ error: `Companies House lookup failed (${r.status})` }, { status: 502 });
      const p = await r.json();
      const legal_form = chLegalForm(p.type);
      const patch: any = { legal_form };
      if (!c.company_number) patch.company_number = num;
      if (!(c.sic_codes || []).length && p.sic_codes?.length) patch.sic_codes = p.sic_codes;
      if (!body.dry_run) await db.Client.update(c.id, patch);
      return Response.json({ success: true, legal_form, company_type: p.type, company_name: p.company_name, company_status: p.company_status, client: { ...c, ...(body.dry_run ? {} : patch) } });
    }

    if (action === 'distance') {
      const c = await getClient(body.client_id);
      if (!c?.postcode) return Response.json({ error: 'The client has no postcode' }, { status: 400 });
      const miles = await distanceFromBase(c.postcode);
      if (miles == null) return Response.json({ error: `Couldn't find postcode ${c.postcode}` }, { status: 400 });
      await db.Client.update(c.id, { distance_miles: miles, distance_for_postcode: c.postcode });
      return Response.json({ success: true, distance_miles: miles });
    }

    if (action === 'import') {
      if (!['admin', 'manager'].includes(user.role)) return Response.json({ error: 'Only admins and managers can import' }, { status: 403 });
      if (!body.csv || String(body.csv).length > 5_000_000) return Response.json({ error: 'No CSV, or the file is too big' }, { status: 400 });
      const r = await importProspects(db, String(body.csv), { dryRun: !!body.dry_run });
      // Spec 7: opening lines for the new prospects with a trigger, as drafts in CRM → Replies to approve (in the background).
      if (!body.dry_run && r.created_list?.length && aiConfigured()) {
        loadAssistant(sr.entities).then((settings) => draftOpeningLines(sr.entities, r.created_list.map((c: any) => c.id), { settings }))
          .catch((e) => console.error('opening lines:', (e as Error).message));
      }
      return Response.json({ success: true, ...r });
    }

    // CRM summary cards.
    if (action === 'summary') {
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
      const [meetings, proposals] = await Promise.all([
        sr.entities.SalesStageChange.filter({ to_stage: 'Meeting booked', changed_at: { $gte: monthStart } }, '-changed_at', 1000),
        sr.entities.Client.filter({ status: 'Prospect', sales_stage: 'Proposal sent', archived: { $ne: true } }, '-stage_changed_at', 1000),
      ]);
      return Response.json({
        success: true,
        meetings_this_month: new Set(meetings.map((m: any) => m.client_id)).size,
        meeting_client_ids: [...new Set(meetings.map((m: any) => m.client_id))],
        proposals_out: proposals.length,
        proposal_client_ids: proposals.map((c: any) => c.id),
      });
    }

    // Pipeline page (sales, manager, admin).
    if (['pipeline', 'targets', 'save_targets'].includes(action) && !['admin', 'manager', 'sales'].includes(user.role))
      return Response.json({ error: 'The pipeline is for sales, managers and admins' }, { status: 403 });
    if (action === 'pipeline') {
      const f = body.filters || {};
      return Response.json({ success: true, ...(await board(sr.entities, { segment: f.segment, band: f.band, lead_source: f.lead_source, owner: f.owner, stage: f.stage })) });
    }
    if (action === 'targets') return Response.json({ success: true, targets: await loadTargets(sr.entities) });
    if (action === 'save_targets') {
      if (!['admin', 'manager'].includes(user.role)) return Response.json({ error: 'Only admins and managers can change targets' }, { status: 403 });
      return Response.json({ success: true, targets: await saveTargets(sr.entities, body.targets || {}) });
    }

    if (action === 'history') {
      const rows = await sr.entities.SalesStageChange.filter({ client_id: body.client_id }, '-changed_at', 200);
      return Response.json({ success: true, history: rows });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});
