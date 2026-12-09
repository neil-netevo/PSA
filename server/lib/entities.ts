// Base44 entity API: list / filter / get / create / update / delete / bulk / updateMany / count,
// with each entity's access rules enforced for normal users.

import { config, log } from "./config.ts";
import { sql } from "./db.ts";
import { changedFields, emitChange } from "./events.ts";
import { matches, orderBy, Params, RECORD_COLUMNS, USER_COLUMNS, whereClause } from "./query.ts";
import { accessQuery, Op, Principal } from "./rls.ts";
import { fmtDate, HttpError, newId, parseDate, parseJsonc } from "./util.ts";
import { forgetUser, userToPublic, type Caller } from "./auth.ts";
import { applyDefaultAssignee, forgetDefaultAssignee } from "./autoassign.ts";
import { checkClickitLock } from "./clickitLock.ts";
import { aliasTicketTypeQuery, applyTicketTypeAliases, forgetTicketTypeAliases } from "./tickettypes.ts";

export type EntityDef = { name: string; schema: any; rls: any };
export const entities = new Map<string, EntityDef>();

export async function loadEntities() {
  const dir = `${config.base44Dir}/entities`;
  for await (const f of Deno.readDir(dir)) {
    if (!f.name.endsWith(".jsonc") && !f.name.endsWith(".json")) continue;
    const def = parseJsonc(await Deno.readTextFile(`${dir}/${f.name}`));
    entities.set(def.name, { name: def.name, schema: def, rls: def.rls });
  }
  log.info(`loaded ${entities.size} entity definitions`);
}

export function entityDef(name: string): EntityDef {
  const d = entities.get(name);
  if (!d) throw new HttpError(404, `Entity ${name} not found`, "entity_not_found");
  return d;
}

const BUILTIN = new Set(["id", "_id", "created_date", "updated_date", "created_by", "created_by_id", "is_sample", "app_id", "entity_name"]);

function cleanData(data: any): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "Record data must be an object");
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) if (!BUILTIN.has(k) && v !== undefined) out[k] = v;
  return out;
}

function applyDefaults(def: EntityDef, data: Record<string, unknown>) {
  const props = def.schema?.properties ?? {};
  for (const [k, p] of Object.entries<any>(props)) {
    if (data[k] === undefined && p && "default" in p) data[k] = structuredClone(p.default);
  }
  return data;
}

export function serialize(row: any): any {
  if (!row) return row;
  return {
    ...(row.data ?? {}),
    id: row.id,
    created_date: fmtDate(row.created_date),
    updated_date: fmtDate(row.updated_date),
    created_by: row.created_by ?? null,
    created_by_id: row.created_by_id ?? null,
    is_sample: false,
  };
}

function project(rec: any, fields?: string | string[]) {
  if (!fields) return rec;
  const list = (Array.isArray(fields) ? fields : String(fields).split(",")).map((s) => s.trim()).filter(Boolean);
  if (!list.length) return rec;
  const out: any = { id: rec.id };
  for (const f of list) if (f in rec) out[f] = rec[f];
  return out;
}

/** The access query for this caller, or null when no restriction applies. */
function access(c: Caller, def: EntityDef, op: Op): any {
  if (c.service) return null;
  const q = accessQuery(def.rls, op, c.user);
  if (q && q.$const === true && Object.keys(q).length === 1) return null;
  return q;
}

function deny(op: string, entity: string): never {
  throw new HttpError(403, `You don't have permission to ${op} ${entity}`, "permission_denied");
}

function who(c: Caller): { email: string | null; id: string | null } {
  if (c.user) return { email: c.user.email, id: c.user.id };
  return { email: c.service ? "service" : null, id: null };
}

const MAX_LIMIT = 5000;

// ---------------------------------------------------------------- reads

type ListOpts = { q?: any; sort?: string; limit?: number; skip?: number; fields?: string };

export async function list(c: Caller, entity: string, o: ListOpts) {
  if (entity === "User") return await listUsers(c, o);
  const def = entityDef(entity);
  const acc = access(c, def, "read");
  if (acc?.$const === false) deny("read", entity);
  const p = new Params();
  const where = [`entity = ${p.add(entity)}`, whereClause(await aliasTicketTypeQuery(entity, o.q), p, RECORD_COLUMNS)];
  if (acc) where.push(whereClause(acc, p, RECORD_COLUMNS));
  const limit = Math.min(Number(o.limit) || MAX_LIMIT, MAX_LIMIT);
  const text = `select * from records where ${where.join(" and ")} order by ${orderBy(o.sort, p, RECORD_COLUMNS)}
    limit ${limit} offset ${Math.max(0, Number(o.skip) || 0)}`;
  const rows = await sql.unsafe(text, p.values as any[]);
  return rows.map((r) => project(serialize(r), o.fields));
}

export async function count(c: Caller, entity: string, q: any) {
  if (entity === "User") return { count: (await listUsers(c, { q, limit: MAX_LIMIT })).length };
  const def = entityDef(entity);
  const acc = access(c, def, "read");
  if (acc?.$const === false) deny("read", entity);
  const p = new Params();
  const where = [`entity = ${p.add(entity)}`, whereClause(await aliasTicketTypeQuery(entity, q), p, RECORD_COLUMNS)];
  if (acc) where.push(whereClause(acc, p, RECORD_COLUMNS));
  const [r] = await sql.unsafe(`select count(*)::int as n from records where ${where.join(" and ")}`, p.values as any[]);
  return { count: r.n };
}

/** Cursor paging (list(options) / filter(query, options)). The cursor is an opaque offset. */
export async function page(c: Caller, entity: string, o: ListOpts & { cursor?: string; distinct?: string }) {
  let offset = 0;
  let state: any = {};
  if (o.cursor) {
    try { state = JSON.parse(atob(o.cursor)); offset = Number(state.o) || 0; } catch { throw new HttpError(400, "Invalid cursor"); }
    o = { ...o, q: state.q, sort: state.s, fields: state.f, distinct: state.d, limit: state.l };
  }
  const limit = Math.min(Number(o.limit) || 100, o.distinct ? 1000 : MAX_LIMIT);
  let items: any[];
  if (o.distinct) {
    const all = await list(c, entity, { q: o.q, sort: o.distinct, limit: MAX_LIMIT });
    const vals = [...new Set(all.map((r: any) => JSON.stringify(r[o.distinct!] ?? null)))].map((s) => JSON.parse(s)).sort();
    items = vals.slice(offset, offset + limit + 1);
  } else {
    items = await list(c, entity, { q: o.q, sort: o.sort, fields: o.fields, limit: limit + 1, skip: offset });
  }
  const has_more = items.length > limit;
  items = items.slice(0, limit);
  const next = has_more
    ? btoa(JSON.stringify({ o: offset + limit, q: o.q, s: o.sort, f: o.fields, d: o.distinct, l: limit }))
    : null;
  return { items, next_cursor: next, has_more };
}

export async function getOne(c: Caller, entity: string, id: string) {
  if (entity === "User") return await getUser(c, id);
  const def = entityDef(entity);
  const [row] = await sql`select * from records where entity = ${entity} and id = ${id}`;
  if (!row) throw new HttpError(404, `${entity} ${id} not found`, "not_found");
  const rec = serialize(row);
  const acc = access(c, def, "read");
  if (acc && !matches(rec, acc)) throw new HttpError(404, `${entity} ${id} not found`, "not_found");
  return rec;
}

// ---------------------------------------------------------------- writes

export async function create(c: Caller, entity: string, body: any, opts: { quiet?: boolean } = {}) {
  if (entity === "User") return await createUserRecord(c, body);
  const def = entityDef(entity);
  const data = applyDefaults(def, cleanData(body));
  await applyDefaultAssignee(entity, data);
  await applyTicketTypeAliases(entity, data);
  if (entity === "AppSetting") { forgetDefaultAssignee(); forgetTicketTypeAliases(); }
  const by = who(c);
  const id = typeof body?.id === "string" && c.service && /^[A-Za-z0-9_-]{6,64}$/.test(body.id) ? body.id : newId();
  const acc = access(c, def, "create");
  if (acc) {
    const probe = { ...data, id, created_by: by.email, created_by_id: by.id };
    if (!matches(probe, acc)) deny("create", entity);
  }
  const [row] = await sql`insert into records (entity, id, data, created_by, created_by_id)
    values (${entity}, ${id}, ${sql.json(data as any)}, ${by.email}, ${by.id}) returning *`;
  const rec = serialize(row);
  if (!opts.quiet) emitChange({ type: "create", entity, id, data: rec, user: c.user });
  return rec;
}

export async function bulkCreate(c: Caller, entity: string, body: any) {
  if (!Array.isArray(body)) throw new HttpError(400, "bulkCreate expects an array");
  const out = [];
  for (const item of body) out.push(await create(c, entity, item));
  return out;
}

async function loadForWrite(c: Caller, def: EntityDef, id: string, op: Op) {
  const [row] = await sql`select * from records where entity = ${def.name} and id = ${id}`;
  if (!row) throw new HttpError(404, `${def.name} ${id} not found`, "not_found");
  const rec = serialize(row);
  const acc = access(c, def, op);
  if (acc && !matches(rec, acc)) {
    const canRead = !access(c, def, "read") || matches(rec, access(c, def, "read"));
    if (!canRead) throw new HttpError(404, `${def.name} ${id} not found`, "not_found");
    deny(op, def.name);
  }
  return { row, rec };
}

function applyUpdate(current: Record<string, unknown>, body: any): Record<string, unknown> {
  const hasOps = body && Object.keys(body).some((k) => k.startsWith("$"));
  if (!hasOps) return { ...current, ...cleanData(body) };
  const next: any = structuredClone(current);
  for (const [op, fields] of Object.entries<any>(body)) {
    for (const [k, v] of Object.entries<any>(fields ?? {})) {
      if (BUILTIN.has(k)) continue;
      if (op === "$set") next[k] = v;
      else if (op === "$unset") delete next[k];
      else if (op === "$inc") next[k] = (Number(next[k]) || 0) + Number(v);
      else if (op === "$push") next[k] = [...(Array.isArray(next[k]) ? next[k] : []), ...(v?.$each ?? [v])];
      else if (op === "$pull") next[k] = (Array.isArray(next[k]) ? next[k] : []).filter((x: any) => JSON.stringify(x) !== JSON.stringify(v));
      else if (op === "$addToSet") {
        const arr = Array.isArray(next[k]) ? next[k] : [];
        for (const x of v?.$each ?? [v]) if (!arr.some((y: any) => JSON.stringify(y) === JSON.stringify(x))) arr.push(x);
        next[k] = arr;
      } else throw new HttpError(400, `Unsupported update operator ${op}`);
    }
  }
  return next;
}

export async function update(c: Caller, entity: string, id: string, body: any) {
  if (entity === "User") return await updateUserRecord(c, id, body);
  if (entity === "AppSetting") { forgetDefaultAssignee(); forgetTicketTypeAliases(); }
  const def = entityDef(entity);
  const { row, rec: before } = await loadForWrite(c, def, id, "update");
  const data = applyUpdate(row.data ?? {}, body);
  await applyTicketTypeAliases(entity, data);
  await checkClickitLock(c, entity, before, { ...data, id: before.id, created_date: before.created_date, updated_date: before.updated_date, created_by: before.created_by, created_by_id: before.created_by_id, is_sample: before.is_sample });
  const [nrow] = await sql`update records set data = ${sql.json(data as any)}, updated_date = now()
    where entity = ${entity} and id = ${id} returning *`;
  const rec = serialize(nrow);
  emitChange({ type: "update", entity, id, data: rec, old_data: before, changed_fields: changedFields(before, rec), user: c.user });
  return rec;
}

export async function bulkUpdate(c: Caller, entity: string, body: any) {
  if (!Array.isArray(body)) throw new HttpError(400, "bulkUpdate expects an array of {id, ...fields}");
  const out = [];
  for (const item of body) {
    const { id, ...rest } = item ?? {};
    if (!id) throw new HttpError(400, "Each item needs an id");
    out.push(await update(c, entity, id, rest));
  }
  return out;
}

export async function updateMany(c: Caller, entity: string, q: any, data: any) {
  const rows = await list(c, entity, { q, limit: MAX_LIMIT });
  let n = 0;
  for (const r of rows) { await update(c, entity, r.id, data); n++; }
  return { updated: n, modified_count: n, matched_count: rows.length };
}

export async function remove(c: Caller, entity: string, id: string) {
  if (entity === "User") return await deleteUserRecord(c, id);
  const def = entityDef(entity);
  const { rec } = await loadForWrite(c, def, id, "delete");
  await checkClickitLock(c, entity, rec);
  await sql`delete from records where entity = ${entity} and id = ${id}`;
  emitChange({ type: "delete", entity, id, data: rec, user: c.user });
  return { success: true, id };
}

export async function deleteMany(c: Caller, entity: string, q: any) {
  if (!q || (typeof q === "object" && Object.keys(q).length === 0 && !c.service)) {
    throw new HttpError(400, "deleteMany needs a filter (refusing to delete everything)");
  }
  const rows = await list(c, entity, { q, limit: MAX_LIMIT });
  for (const r of rows) await remove(c, entity, r.id);
  return { deleted: rows.length, deleted_count: rows.length, success: true };
}

// ---------------------------------------------------------------- the built-in User entity
// Admins see and edit everyone; other users only see themselves.

async function listUsers(c: Caller, o: ListOpts) {
  const p = new Params();
  const where = [whereClause(o.q, p, USER_COLUMNS)];
  if (!c.service && c.user?.role !== "admin") {
    if (!c.user) throw new HttpError(401, "Authentication required", "auth_required");
    where.push(`id = ${p.add(c.user.id)}`);
  }
  const limit = Math.min(Number(o.limit) || MAX_LIMIT, MAX_LIMIT);
  const rows = await sql.unsafe(
    `select * from users where ${where.join(" and ")} order by ${orderBy(o.sort, p, USER_COLUMNS)} limit ${limit} offset ${Math.max(0, Number(o.skip) || 0)}`,
    p.values as any[],
  );
  return rows.map((r) => project(userToPublic(r), o.fields));
}

async function getUser(c: Caller, id: string) {
  if (!c.service && c.user?.role !== "admin" && c.user?.id !== id) throw new HttpError(404, "User not found", "not_found");
  const [row] = await sql`select * from users where id = ${id}`;
  if (!row) throw new HttpError(404, "User not found", "not_found");
  return userToPublic(row);
}

const USER_COLS = new Set(["email", "full_name", "role", "disabled"]);

async function writeUser(id: string, body: any, allowPrivileged: boolean) {
  const [row] = await sql`select * from users where id = ${id}`;
  if (!row) throw new HttpError(404, "User not found", "not_found");
  const data = { ...(row.data ?? {}) };
  let full_name = row.full_name, role = row.role, disabled = row.disabled, email = row.email;
  for (const [k, v] of Object.entries<any>(cleanData(body))) {
    if (k === "full_name") full_name = v;
    else if (k === "role" || k === "_app_role") { if (allowPrivileged) role = v; }
    else if (k === "disabled") { if (allowPrivileged) disabled = !!v; }
    else if (k === "email") { if (allowPrivileged) email = String(v).toLowerCase(); }
    else if (["password", "password_hash", "token_version", "last_login", "is_verified"].includes(k)) continue;
    else if (!USER_COLS.has(k)) data[k] = v;
  }
  const [n] = await sql`update users set full_name = ${full_name}, role = ${role}, disabled = ${disabled},
    email = ${email}, data = ${sql.json(data)}, updated_date = now(),
    token_version = token_version + ${disabled !== row.disabled || role !== row.role ? 1 : 0}
    where id = ${id} returning *`;
  forgetUser(id);
  const rec = userToPublic(n);
  emitChange({ type: "update", entity: "User", id, data: rec, old_data: userToPublic(row), changed_fields: changedFields(userToPublic(row), rec) });
  return rec;
}

async function updateUserRecord(c: Caller, id: string, body: any) {
  const admin = c.service || c.user?.role === "admin";
  if (!admin && c.user?.id !== id) throw new HttpError(403, "You can only edit your own profile", "permission_denied");
  return await writeUser(id, body, admin);
}

export async function updateMe(c: Caller, body: any) {
  if (!c.user) throw new HttpError(401, "Authentication required", "auth_required");
  return await writeUser(c.user.id, body, false);
}

async function createUserRecord(c: Caller, body: any) {
  if (!c.service && c.user?.role !== "admin") deny("create", "User");
  const { createUser } = await import("./auth.ts");
  const row = await createUser(String(body?.email ?? ""), body?.role ?? "user", { full_name: body?.full_name, data: cleanData(body) });
  return userToPublic(row);
}

async function deleteUserRecord(c: Caller, id: string) {
  if (!c.service && c.user?.role !== "admin") deny("delete", "User");
  if (c.user?.id === id) throw new HttpError(400, "You can't delete your own account");
  await sql`delete from users where id = ${id}`;
  forgetUser(id);
  return { success: true, id };
}

// ---------------------------------------------------------------- import helper (migration tool)

export async function upsertRaw(entity: string, rec: any) {
  const data = cleanData(rec);
  const created = parseDate(rec.created_date) ?? new Date();
  const updated = parseDate(rec.updated_date) ?? created;
  await sql`insert into records (entity, id, data, created_date, updated_date, created_by, created_by_id)
    values (${entity}, ${String(rec.id)}, ${sql.json(data as any)}, ${created}, ${updated}, ${rec.created_by ?? null}, ${rec.created_by_id ?? null})
    on conflict (entity, id) do update set data = excluded.data, created_date = excluded.created_date,
      updated_date = excluded.updated_date, created_by = excluded.created_by, created_by_id = excluded.created_by_id`;
}

export function canRead(def: EntityDef | undefined, user: Principal, rec: any): boolean {
  if (!def) return !!user && user.role === "admin";
  const q = accessQuery(def.rls, "read", user);
  return matches(rec, q);
}
