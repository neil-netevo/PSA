// Base44 entity access rules ("rls" in each entity's .jsonc), enforced for normal users.
// Service-role calls (backend functions using asServiceRole) bypass them, as on Base44.
//
// Rule grammar seen in this app:
//   {}                                   -> anyone (including signed-out visitors)
//   { "user_condition": { "role": "admin" } }
//   { "created_by_id": "{{user.id}}" }
//   { "data.assigned_to": "{{user.email}}" }
//   { "$or": [ ...rules ] } / { "$and": [ ... ] }
// A rule is turned into an ordinary query: user_condition parts become constants,
// record parts become field conditions.

export type Op = "read" | "create" | "update" | "delete";
export type Principal = { id: string; email: string; role: string; full_name?: string; [k: string]: any } | null;

function fillTemplate(v: unknown, user: Principal): unknown {
  if (typeof v !== "string") return v;
  const m = v.match(/^\{\{\s*user\.([a-zA-Z0-9_.]+)\s*\}\}$/);
  if (!m) return v;
  if (!user) return { __no_user__: true };
  return m[1].split(".").reduce((o: any, k) => (o == null ? undefined : o[k]), user) ?? null;
}

function userMatches(cond: Record<string, unknown>, user: Principal): boolean {
  if (!user) return false;
  return Object.entries(cond).every(([k, v]) => {
    const actual = user[k] ?? user.data?.[k];
    if (Array.isArray(v)) return v.includes(actual);
    return actual === fillTemplate(v, user);
  });
}

/** Convert a rule into a query. Returns {$const:false} when nothing can match. */
export function ruleToQuery(rule: any, user: Principal): any {
  if (rule === undefined || rule === null) return { $const: !!user }; // no rule: signed-in users only
  if (typeof rule !== "object") return { $const: !!rule };
  const keys = Object.keys(rule);
  if (keys.length === 0) return { $const: true };
  const and: any[] = [];
  for (const k of keys) {
    const v = rule[k];
    if (k === "$or") { and.push({ $or: (v as any[]).map((r) => ruleToQuery(r, user)) }); continue; }
    if (k === "$and") { and.push({ $and: (v as any[]).map((r) => ruleToQuery(r, user)) }); continue; }
    if (k === "user_condition") { and.push({ $const: userMatches(v, user) }); continue; }
    const field = k.startsWith("data.") ? k.slice(5) : k;
    const val = fillTemplate(v, user);
    if (val && typeof val === "object" && (val as any).__no_user__) { and.push({ $const: false }); continue; }
    and.push({ [field]: val });
  }
  return and.length === 1 ? and[0] : { $and: and };
}

/** Simplify constant branches so plain role rules don't touch the database. */
export function simplify(q: any): any {
  if (!q || typeof q !== "object") return q;
  if ("$const" in q && Object.keys(q).length === 1) return q;
  if (q.$or) {
    const parts = q.$or.map(simplify);
    if (parts.some((p: any) => p.$const === true && Object.keys(p).length === 1)) return { $const: true };
    const rest = parts.filter((p: any) => !(p.$const === false && Object.keys(p).length === 1));
    return rest.length === 0 ? { $const: false } : rest.length === 1 ? rest[0] : { $or: rest };
  }
  if (q.$and) {
    const parts = q.$and.map(simplify);
    if (parts.some((p: any) => p.$const === false && Object.keys(p).length === 1)) return { $const: false };
    const rest = parts.filter((p: any) => !(p.$const === true && Object.keys(p).length === 1));
    return rest.length === 0 ? { $const: true } : rest.length === 1 ? rest[0] : { $and: rest };
  }
  return q;
}

export function accessQuery(rls: any, op: Op, user: Principal): any {
  // An entity with no rls block at all: any signed-in user (Base44's default for this app).
  if (!rls) return { $const: !!user };
  return simplify(ruleToQuery(rls[op], user));
}
