// In-memory stand-in for the entities API (filter/list/create/update/delete), for tests that run
// without the database. Every create/update is recorded as a change event, like the server's.
export function matches(rec: any, q: any): boolean {
  for (const [k, cond] of Object.entries(q || {})) {
    const v = rec[k];
    if (cond && typeof cond === "object" && !Array.isArray(cond)) {
      for (const [op, x] of Object.entries(cond as any)) {
        if (op === "$ne" && v === x) return false;
        if (op === "$in" && !(x as any[]).includes(v)) return false;
        if (op === "$gte" && !(String(v ?? "") >= String(x))) return false;
        if (op === "$lte" && !(String(v ?? "") <= String(x))) return false;
      }
    } else if (v !== cond) return false;
  }
  return true;
}

export function memoryDb() {
  const events: any[] = [];
  let n = 0;
  const cache: Record<string, any> = {};
  const entity = (name: string) => {
    const rows: any[] = [];
    const sorted = (list: any[], sort?: string) => {
      if (!sort) return list;
      const desc = sort.startsWith("-"), f = sort.replace(/^-/, "");
      return [...list].sort((a, b) => (String(a[f] ?? "") < String(b[f] ?? "") ? -1 : String(a[f] ?? "") > String(b[f] ?? "") ? 1 : 0) * (desc ? -1 : 1));
    };
    return {
      rows,
      async filter(q: any, sort?: string, limit = 5000, skip = 0) { return sorted(rows.filter((r) => matches(r, q)), sort).slice(skip, skip + limit).map((r) => structuredClone(r)); },
      async list(sort?: string, limit = 5000, skip = 0) { return sorted(rows, sort).slice(skip, skip + limit).map((r) => structuredClone(r)); },
      async create(d: any) {
        const r = { ...(name === "Client" ? { archived: false } : {}), ...structuredClone(d), id: `${name}_${++n}`, created_date: new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString() };
        rows.push(r);
        events.push({ event: { type: "create", entity_name: name, entity_id: r.id }, data: structuredClone(r), old_data: null, changed_fields: [] });
        return structuredClone(r);
      },
      async update(id: string, patch: any) {
        const r = rows.find((x) => x.id === id);
        if (!r) throw new Error(`${name} ${id} not found`);
        const old = structuredClone(r);
        Object.assign(r, structuredClone(patch));
        events.push({ event: { type: "update", entity_name: name, entity_id: id }, data: structuredClone(r), old_data: old, changed_fields: Object.keys(patch) });
        return structuredClone(r);
      },
      async delete(id: string) { const i = rows.findIndex((x) => x.id === id); if (i >= 0) rows.splice(i, 1); },
    };
  };
  const db: any = new Proxy({}, { get: (_t, name: string) => (cache[name] ??= entity(name)) });
  return { db, events };
}
