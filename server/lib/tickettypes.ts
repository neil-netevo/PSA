// Settings → Ticket Types → rename.
//
// Ticket types are plain names: the list lives in AppSetting { key: "ticket_types" } and every
// ticket (and the templates, workflows, campaign triggers and saved views that refer to a type)
// stores the name itself. Renaming therefore rewrites those stored names in one SQL pass —
// quietly, so 8,000 tickets don't each fire the audit-log and campaign workflows — and records
// the old name in AppSetting { key: "ticket_type_aliases" } ({ old: new }).
//
// The alias keeps the old name working: anything that still writes it (booking-in creates
// "Workshop Repair", RMM alerts create "Managed Services", ...) is stored under the new name,
// and entity queries that filter on the old name are answered for the new one.

import { sql } from "./db.ts";
import { log } from "./config.ts";
import { HttpError, newId } from "./util.ts";
import type { Caller } from "./auth.ts";

const LIST_KEY = "ticket_types";
const ALIAS_KEY = "ticket_type_aliases";

// Same defaults the app shows before the list has ever been saved (src/hooks/useTicketTypes.js).
const DEFAULT_TYPES = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects", "Onboarding", "Incident", "Refurbish"];
// The app's NIS2 incident handling matches this name in code, so it can't be renamed.
export const LOCKED_TYPES = new Set(["Incident"]);

// Where a ticket type name is stored, per entity (dotted path for nested fields).
const TYPE_FIELDS: Record<string, string[]> = {
  Ticket: ["ticket_type"],
  TicketTemplate: ["ticket_type"],
  WorkflowTemplate: ["ticket_type"],
  CampaignTemplate: ["auto_trigger_ticket_type"],
  RecurringSchedule: ["ticket_template.ticket_type"],
};

let cache: { at: number; aliases: Record<string, string> } | null = null;
export function forgetTicketTypeAliases() { cache = null; }

export async function ticketTypeAliases(): Promise<Record<string, string>> {
  if (cache && Date.now() - cache.at < 30_000) return cache.aliases;
  let aliases: Record<string, string> = {};
  try {
    const [s] = await sql`select data->>'value' as v from records
      where entity = 'AppSetting' and data->>'key' = ${ALIAS_KEY} limit 1`;
    const parsed = s?.v ? JSON.parse(s.v) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) aliases = { ...parsed };
    // An old name that has since been added back as a type of its own is no longer an alias.
    if (Object.keys(aliases).length) {
      const [l] = await sql`select data->>'value' as v from records
        where entity = 'AppSetting' and data->>'key' = ${LIST_KEY} limit 1`;
      const list = l?.v ? JSON.parse(l.v) : [];
      if (Array.isArray(list)) for (const t of list) delete aliases[t];
    }
  } catch { /* no setting */ }
  cache = { at: Date.now(), aliases };
  return aliases;
}

/** Rewrites old ticket type names to their current name, in place, on a record about to be saved. */
export async function applyTicketTypeAliases(entity: string, data: Record<string, any>) {
  const fields = TYPE_FIELDS[entity];
  if (!fields) return;
  const aliases = await ticketTypeAliases();
  if (!Object.keys(aliases).length) return;
  for (const f of fields) {
    const [a, b] = f.split(".");
    if (b) {
      const obj = data[a];
      if (obj && typeof obj === "object" && typeof obj[b] === "string" && aliases[obj[b]]) data[a] = { ...obj, [b]: aliases[obj[b]] };
    } else if (typeof data[a] === "string" && aliases[data[a]]) data[a] = aliases[data[a]];
  }
}

/** Maps an old ticket type name in a filter ({ ticket_type: "Old" } or { ticket_type: { $in: [...] } }) to the current one. */
export async function aliasTicketTypeQuery(entity: string, q: any): Promise<any> {
  const fields = TYPE_FIELDS[entity];
  if (!fields || !q || typeof q !== "object" || Array.isArray(q)) return q;
  const aliases = await ticketTypeAliases();
  if (!Object.keys(aliases).length) return q;
  const map = (v: any) => (typeof v === "string" && aliases[v] ? aliases[v] : v);
  let out = q;
  for (const f of fields) {
    if (f.includes(".") || !(f in q)) continue;
    const v = q[f];
    let nv = v;
    if (typeof v === "string") nv = map(v);
    else if (v && typeof v === "object" && Array.isArray(v.$in)) nv = { ...v, $in: v.$in.map(map) };
    else if (v && typeof v === "object" && typeof v.$eq === "string") nv = { ...v, $eq: map(v.$eq) };
    if (nv !== v) out = { ...out, [f]: nv };
  }
  return out;
}

async function setting(tx: any, key: string) {
  const [r] = await tx`select id, data from records where entity = 'AppSetting' and data->>'key' = ${key} limit 1`;
  return r as { id: string; data: any } | undefined;
}

async function saveSetting(tx: any, existing: { id: string } | undefined, key: string, value: string) {
  if (existing) {
    await tx`update records set data = data || ${sql.json({ value } as any)}, updated_date = now()
      where entity = 'AppSetting' and id = ${existing.id}`;
  } else {
    await tx`insert into records (entity, id, data) values ('AppSetting', ${newId()},
      ${sql.json({ key, value, category: "tickets" } as any)})`;
  }
}

/** Renames a ticket type everywhere it is stored. Admins only. */
export async function renameTicketType(c: Caller, body: any) {
  if (!c.user) throw new HttpError(401, "Authentication required", "auth_required");
  if (c.user.role !== "admin") throw new HttpError(403, "Only an admin can rename ticket types");
  const from = String(body?.from ?? "").trim();
  const to = String(body?.to ?? "").trim();
  if (!from || !to) throw new HttpError(400, "Give the current name and the new name");
  if (to.length > 80) throw new HttpError(400, "That name is too long");
  if (from === to) return { ok: true, from, to, updated: {} };
  if (LOCKED_TYPES.has(from)) throw new HttpError(400, `"${from}" is a system type and can't be renamed`);
  if (LOCKED_TYPES.has(to)) throw new HttpError(400, `"${to}" is reserved for the system type`);

  const updated: Record<string, number> = {};
  await sql.begin(async (tx: any) => {
    // 1. The list of types.
    const listRow = await setting(tx, LIST_KEY);
    let list: string[] = DEFAULT_TYPES;
    try { if (listRow?.data?.value) list = JSON.parse(listRow.data.value); } catch { /* keep defaults */ }
    if (!Array.isArray(list)) list = [...DEFAULT_TYPES];
    // The app adds these to the list when they're missing from the saved one.
    const shown = [...list];
    for (const t of ["Incident", "Refurbish"]) if (!shown.includes(t)) shown.push(t);
    if (shown.includes(to)) throw new HttpError(409, `There is already a ticket type called "${to}"`);
    if (!shown.includes(from)) throw new HttpError(404, `There is no ticket type called "${from}"`);
    const next = list.includes(from) ? list.map((t) => (t === from ? to : t)) : [...list, to];
    await saveSetting(tx, listRow, LIST_KEY, JSON.stringify(next));

    // 2. Old name → new name, so anything still using an older name keeps working.
    const aliasRow = await setting(tx, ALIAS_KEY);
    let aliases: Record<string, string> = {};
    try { if (aliasRow?.data?.value) aliases = JSON.parse(aliasRow.data.value) || {}; } catch { /* start fresh */ }
    for (const k of Object.keys(aliases)) if (aliases[k] === from) aliases[k] = to;
    aliases[from] = to;
    delete aliases[to]; // renaming back to an earlier name: that name is current again
    await saveSetting(tx, aliasRow, ALIAS_KEY, JSON.stringify(aliases));

    // 3. Every record that stores the type name.
    const r1 = await tx`update records set data = jsonb_set(data, '{ticket_type}', to_jsonb(${to}::text)), updated_date = now()
      where entity in ('Ticket', 'TicketTemplate') and data->>'ticket_type' = ${from}`;
    updated.tickets_and_templates = r1.count;
    const r2 = await tx`update records set data = jsonb_set(data, '{ticket_type}', to_jsonb(${to}::text))
        || case when data->>'name' = ${from + " Workflow"} then jsonb_build_object('name', ${to + " Workflow"}::text) else '{}'::jsonb end,
        updated_date = now()
      where entity = 'WorkflowTemplate' and data->>'ticket_type' = ${from}`;
    updated.workflows = r2.count;
    const r3 = await tx`update records set data = jsonb_set(data, '{auto_trigger_ticket_type}', to_jsonb(${to}::text)), updated_date = now()
      where entity = 'CampaignTemplate' and data->>'auto_trigger_ticket_type' = ${from}`;
    updated.campaign_templates = r3.count;
    const r4 = await tx`update records set data = jsonb_set(data, '{ticket_template,ticket_type}', to_jsonb(${to}::text)), updated_date = now()
      where entity = 'RecurringSchedule' and data->'ticket_template'->>'ticket_type' = ${from}`;
    updated.recurring_schedules = r4.count;

    // 4. Saved ticket views and list preferences that filter on the type.
    let views = 0;
    const rows = await tx`select id, data from records where entity = 'AppSetting'
      and (data->>'key' like 'ticket_views_%' or data->>'key' like 'tickets_prefs_%')
      and data->>'value' like ${"%" + JSON.stringify(from).slice(1, -1).replace(/[\\%_]/g, (m) => "\\" + m) + "%"}`;
    for (const r of rows) {
      let v: any;
      try { v = JSON.parse(r.data.value); } catch { continue; }
      let changed = false;
      const fix = (cfg: any) => { if (cfg && cfg.typeFilter === from) { cfg.typeFilter = to; changed = true; } };
      fix(v);
      for (const view of Array.isArray(v?.views) ? v.views : []) fix(view?.config);
      if (!changed) continue;
      await tx`update records set data = data || ${sql.json({ value: JSON.stringify(v) } as any)}, updated_date = now()
        where entity = 'AppSetting' and id = ${r.id}`;
      views++;
    }
    updated.saved_views = views;

    await tx`insert into records (entity, id, data, created_by, created_by_id) values ('AuditLog', ${newId()},
      ${sql.json({ entity_type: "AppSetting", entity_id: listRow?.id ?? null, action: "update", summary: `Ticket type "${from}" renamed to "${to}"`,
        changed_fields: ["ticket_types"], old_data: { name: from }, new_data: { name: to, updated }, changed_by: c.user!.email, changed_at: new Date().toISOString() } as any)},
      ${c.user!.email}, ${c.user!.id})`;
  });
  forgetTicketTypeAliases();
  log.info(`ticket type renamed "${from}" → "${to}" by ${c.user.email}`, updated);
  return { ok: true, from, to, updated };
}
