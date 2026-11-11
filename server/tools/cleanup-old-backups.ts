// Removes the old in-app backups that the NAS backup replaced: the nightly JSON exports,
// weekly ticket snapshots and daily work logs (AppSetting categories backup, weekly_snapshot,
// worklog), the Ops Register snapshots (eod_snapshot, hourly_snapshot, operations_register),
// and the files they point at. Shows what it would remove unless --apply is given.
// On netevo-psa:
//   docker compose exec app deno task cleanup-old-backups            (look)
//   docker compose exec app deno task cleanup-old-backups --apply    (remove)

import { sql } from "../lib/db.ts";
import { config } from "../lib/config.ts";

const apply = Deno.args.includes("--apply");
const UPLOADS = `${config.dataDir}/uploads`;
const FILE_RE = /(?:public|private)\/[A-Za-z0-9]+\/[^"'\s?&)]+/g;

const rows = await sql`select id, data from records where entity = 'AppSetting'
  and (data->>'category' in ('backup', 'weekly_snapshot', 'worklog', 'eod_snapshot', 'hourly_snapshot', 'operations_register') or data->>'key' = 'ops_register_email')`;
const files = new Set<string>();
for (const r of rows) {
  for (const f of String(r.data?.value ?? "").match(FILE_RE) ?? []) {
    files.add(decodeURIComponent(f));
    // A nightly backup's manifest lists one file per entity: include those too.
    if (f.endsWith(".json")) {
      try { for (const g of (await Deno.readTextFile(`${UPLOADS}/${decodeURIComponent(f)}`)).match(FILE_RE) ?? []) files.add(decodeURIComponent(g)); } catch { /* gone */ }
    }
  }
}
const dirs = new Set([...files].map((f) => f.split("/").slice(0, 2).join("/")));
let bytes = 0;
for (const d of dirs) {
  try { for await (const e of Deno.readDir(`${UPLOADS}/${d}`)) bytes += (await Deno.stat(`${UPLOADS}/${d}/${e.name}`)).size; } catch { /* gone */ }
}
console.log(`${rows.length} old backup records, ${dirs.size} files (${(bytes / 1048576).toFixed(1)} MB)`);
if (!apply) {
  console.log("Nothing removed. Run again with --apply to remove them.");
  Deno.exit(0);
}
for (const d of dirs) await Deno.remove(`${UPLOADS}/${d}`, { recursive: true }).catch(() => {});
await sql`delete from records where entity = 'AppSetting' and (data->>'category' in ('backup', 'weekly_snapshot', 'worklog', 'eod_snapshot', 'hourly_snapshot', 'operations_register') or data->>'key' = 'ops_register_email')`;
console.log("Removed.");
await sql.end();
