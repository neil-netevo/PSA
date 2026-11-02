// Translates Base44/Mongo-style filter queries into SQL over a jsonb `data` column,
// and evaluates the same queries in JS (for access rules on new records and for triggers).

import { HttpError } from "./util.ts";

export type ColKind = "text" | "ts" | "bool";
/** Real columns that some fields map to (everything else is data->'field'). */
export type ColumnMap = Record<string, { col: string; kind: ColKind }>;

export const RECORD_COLUMNS: ColumnMap = {
  id: { col: "id", kind: "text" },
  created_date: { col: "created_date", kind: "ts" },
  updated_date: { col: "updated_date", kind: "ts" },
  created_by: { col: "created_by", kind: "text" },
  created_by_id: { col: "created_by_id", kind: "text" },
};

export const USER_COLUMNS: ColumnMap = {
  id: { col: "id", kind: "text" },
  email: { col: "email", kind: "text" },
  full_name: { col: "full_name", kind: "text" },
  role: { col: "role", kind: "text" },
  disabled: { col: "disabled", kind: "bool" },
  created_date: { col: "created_date", kind: "ts" },
  updated_date: { col: "updated_date", kind: "ts" },
};

export class Params {
  values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `$${this.values.length}`;
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
const hasOps = (v: unknown) => isPlainObject(v) && Object.keys(v).some((k) => k.startsWith("$"));

function jsonPath(field: string, p: Params): string {
  const parts = field.split(".");
  return "data" + parts.map((k) => ` -> ${p.add(k)}::text`).join("");
}

function toJsonParam(v: unknown, p: Params): string {
  return `${p.add(JSON.stringify(v instanceof Date ? v.toISOString() : v))}::text::jsonb`;
}

function jsonEq(x: string, v: unknown, p: Params): string {
  if (v === null || v === undefined) return `(${x} IS NULL OR ${x} = 'null'::jsonb)`;
  if (isPlainObject(v) || Array.isArray(v)) return `(${x} = ${toJsonParam(v, p)})`;
  const j = toJsonParam(v, p);
  return `(${x} = ${j} OR (jsonb_typeof(${x}) = 'array' AND ${x} @> jsonb_build_array(${j})))`;
}

function jsonCmp(x: string, op: string, v: unknown, p: Params): string {
  if (typeof v === "number") {
    return `(jsonb_typeof(${x}) = 'number' AND (${x} #>> '{}')::numeric ${op} ${p.add(v)}::numeric)`;
  }
  if (typeof v === "boolean") return `(${x} ${op} ${toJsonParam(v, p)})`;
  const s = v instanceof Date ? v.toISOString() : String(v);
  return `(jsonb_typeof(${x}) = 'string' AND (${x} #>> '{}') COLLATE "C" ${op} ${p.add(s)})`;
}

function colEq(c: { col: string; kind: ColKind }, v: unknown, p: Params): string {
  if (v === null || v === undefined) return `(${c.col} IS NULL)`;
  if (c.kind === "ts") return `(${c.col} = ${p.add(normTs(v))}::timestamptz)`;
  if (c.kind === "bool") return `(${c.col} = ${p.add(Boolean(v))})`;
  return `(${c.col} = ${p.add(String(v))})`;
}

function normTs(v: unknown): string {
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s) ? s + "Z" : s;
}

function colCmp(c: { col: string; kind: ColKind }, op: string, v: unknown, p: Params): string {
  if (c.kind === "ts") return `(${c.col} ${op} ${p.add(normTs(v))}::timestamptz)`;
  return `(${c.col} COLLATE "C" ${op} ${p.add(String(v))})`;
}

const CMP: Record<string, string> = { $gt: ">", $gte: ">=", $lt: "<", $lte: "<=" };

function fieldCondition(field: string, cond: unknown, p: Params, cols: ColumnMap): string {
  const col = cols[field];
  const x = col ? null : jsonPath(field, p);
  const eq = (v: unknown) => (col ? colEq(col, v, p) : jsonEq(x!, v, p));
  if (!hasOps(cond)) return eq(cond);

  const parts: string[] = [];
  const c = cond as Record<string, unknown>;
  for (const [op, v] of Object.entries(c)) {
    switch (op) {
      case "$eq": parts.push(eq(v)); break;
      case "$ne": parts.push(`NOT COALESCE(${eq(v)}, false)`); break;
      case "$in": {
        const arr = Array.isArray(v) ? v : [v];
        parts.push(arr.length ? `(${arr.map(eq).join(" OR ")})` : "false");
        break;
      }
      case "$nin": {
        const arr = Array.isArray(v) ? v : [v];
        parts.push(arr.length ? `NOT COALESCE((${arr.map(eq).join(" OR ")}), false)` : "true");
        break;
      }
      case "$gt": case "$gte": case "$lt": case "$lte":
        parts.push(col ? colCmp(col, CMP[op], v, p) : jsonCmp(x!, CMP[op], v, p));
        break;
      case "$exists": {
        const present = col ? `(${col.col} IS NOT NULL)` : `(${x} IS NOT NULL AND ${x} <> 'null'::jsonb)`;
        parts.push(v ? present : `NOT ${present}`);
        break;
      }
      case "$regex": {
        const flags = String(c.$options ?? "");
        const rx = v instanceof RegExp ? v.source : String(v);
        const ci = flags.includes("i") || (v instanceof RegExp && v.flags.includes("i"));
        const txt = col ? `${col.col}::text` : `(${x} #>> '{}')`;
        parts.push(`(${txt} ${ci ? "~*" : "~"} ${p.add(rx)})`);
        break;
      }
      case "$options": break;
      case "$all": {
        const arr = Array.isArray(v) ? v : [v];
        parts.push(arr.length ? `(${arr.map(eq).join(" AND ")})` : "true");
        break;
      }
      case "$size":
        parts.push(`(jsonb_typeof(${x}) = 'array' AND jsonb_array_length(${x}) = ${p.add(Number(v))}::int)`);
        break;
      case "$not":
        parts.push(`NOT COALESCE(${fieldCondition(field, v, p, cols)}, false)`);
        break;
      case "$elemMatch": {
        // Match any array element against a sub-query on the element's own fields.
        const sub = new Params();
        sub.values = p.values;
        const inner = whereClause(v as Record<string, unknown>, sub, {}, "elem");
        parts.push(`EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${x}) = 'array' THEN ${x} ELSE '[]'::jsonb END) AS elem WHERE ${inner})`);
        break;
      }
      default:
        throw new HttpError(400, `Unsupported query operator ${op}`);
    }
  }
  return parts.length ? `(${parts.join(" AND ")})` : "true";
}

/** Build a WHERE fragment. `dataCol` lets $elemMatch reuse the builder on array elements. */
export function whereClause(q: unknown, p: Params, cols: ColumnMap, dataCol = "data"): string {
  if (q === null || q === undefined) return "true";
  if (!isPlainObject(q)) throw new HttpError(400, "Query must be an object");
  const parts: string[] = [];
  for (const [k, v] of Object.entries(q)) {
    if (k === "$const") { parts.push(v ? "true" : "false"); continue; }
    if (k === "$or" || k === "$and" || k === "$nor") {
      const arr = (Array.isArray(v) ? v : []).map((s) => whereClause(s, p, cols, dataCol));
      if (k === "$or") parts.push(arr.length ? `(${arr.join(" OR ")})` : "false");
      else if (k === "$and") parts.push(arr.length ? `(${arr.join(" AND ")})` : "true");
      else parts.push(arr.length ? `NOT (${arr.join(" OR ")})` : "true");
      continue;
    }
    if (k === "$text" || k === "$where") throw new HttpError(400, `Unsupported query operator ${k}`);
    const frag = fieldCondition(k, v, p, dataCol === "data" ? cols : {});
    parts.push(dataCol === "data" ? frag : frag.replaceAll("data -> ", `${dataCol} -> `));
  }
  return parts.length ? `(${parts.join(" AND ")})` : "true";
}

/** ORDER BY for Base44 sort strings: "-created_date", "name", or "a,-b". */
export function orderBy(sort: string | undefined, p: Params, cols: ColumnMap): string {
  const items = (sort || "-created_date").split(",").map((s) => s.trim()).filter(Boolean);
  const parts = items.map((s) => {
    const desc = s.startsWith("-");
    const f = s.replace(/^[-+]/, "");
    const c = cols[f];
    const expr = c ? c.col : jsonPath(f, p);
    return `${expr} ${desc ? "DESC NULLS LAST" : "ASC NULLS FIRST"}`;
  });
  parts.push("id ASC");
  return parts.join(", ");
}

// ---------------------------------------------------------------------------
// JS evaluation of the same query language (records as plain objects).

function get(obj: any, path: string): any {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function valEq(a: any, b: any): boolean {
  if (b === null || b === undefined) return a === null || a === undefined;
  if (Array.isArray(a) && !Array.isArray(b)) return a.some((x) => valEq(x, b));
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

function cmp(a: any, op: string, b: any): boolean {
  if (a === null || a === undefined) return false;
  if (typeof b === "number") { if (typeof a !== "number") return false; }
  else if (typeof a !== typeof b && !(b instanceof Date)) return false;
  const x = b instanceof Date ? new Date(a).getTime() : a;
  const y = b instanceof Date ? b.getTime() : b;
  return op === "$gt" ? x > y : op === "$gte" ? x >= y : op === "$lt" ? x < y : x <= y;
}

export function matches(rec: any, q: any): boolean {
  if (!q) return true;
  for (const [k, v] of Object.entries(q)) {
    if (k === "$const") { if (!v) return false; continue; }
    if (k === "$or") { if (!(v as any[]).some((s) => matches(rec, s))) return false; continue; }
    if (k === "$and") { if (!(v as any[]).every((s) => matches(rec, s))) return false; continue; }
    if (k === "$nor") { if ((v as any[]).some((s) => matches(rec, s))) return false; continue; }
    const a = get(rec, k);
    if (!hasOps(v)) { if (!valEq(a, v)) return false; continue; }
    for (const [op, val] of Object.entries(v as any)) {
      let ok = true;
      switch (op) {
        case "$eq": ok = valEq(a, val); break;
        case "$ne": ok = !valEq(a, val); break;
        case "$in": ok = (val as any[]).some((x) => valEq(a, x)); break;
        case "$nin": ok = !(val as any[]).some((x) => valEq(a, x)); break;
        case "$gt": case "$gte": case "$lt": case "$lte": ok = cmp(a, op, val); break;
        case "$exists": ok = (a !== undefined && a !== null) === Boolean(val); break;
        case "$regex": ok = typeof a === "string" && new RegExp(val as string, String((v as any).$options ?? "")).test(a); break;
        case "$options": break;
        case "$all": ok = Array.isArray(a) && (val as any[]).every((x) => a.some((y: any) => valEq(y, x))); break;
        case "$size": ok = Array.isArray(a) && a.length === val; break;
        case "$not": ok = !matches(rec, { [k]: val }); break;
        case "$elemMatch": ok = Array.isArray(a) && a.some((el) => matches(el, val)); break;
        default: throw new HttpError(400, `Unsupported query operator ${op}`);
      }
      if (!ok) return false;
    }
  }
  return true;
}
