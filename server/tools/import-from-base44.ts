// Copy every record and user from the live Base44 app into this server's database,
// keeping ids, dates and "created by", so links between records stay intact.
//
// On netevo-psa:
//   docker compose exec -it app deno task import-base44 [--copy-files] [--only Ticket,Client]
//
// You'll be asked for:
//   - the Base44 app id (VITE_BASE44_APP_ID from the live app; also in its URL in the Base44 editor)
//   - an admin access token: sign in to the live app as an admin, open the browser console (F12)
//     and run   localStorage.getItem('base44_access_token')
//
// Safe to re-run: records are upserted by id. Passwords cannot be copied; users set new
// ones via "Forgot password" on the login page (or an admin re-sends invites).

import { createClient } from "npm:@base44/sdk@0.8.57";
import { config } from "../lib/config.ts";
import { migrate, sql } from "../lib/db.ts";
import { entities, loadEntities, upsertRaw } from "../lib/entities.ts";
import { newId, parseDate } from "../lib/util.ts";
import { ensureRebrand, rebrandDone } from "../lib/rebrand.ts";

const args = Deno.args;
const copyFiles = args.includes("--copy-files");
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? new Set(args[onlyIdx + 1].split(",")) : null;

const appId = Deno.env.get("BASE44_SOURCE_APP_ID") || prompt("Base44 app id:") || "";
const token = Deno.env.get("BASE44_SOURCE_TOKEN") || prompt("Admin access token:") || "";
const serverUrl = Deno.env.get("BASE44_SOURCE_URL") || "https://base44.app";
if (!appId || !token) { console.error("Need both the app id and a token."); Deno.exit(1); }

await migrate();
await loadEntities();
const b44 = createClient({ appId, token, serverUrl });

const me = await b44.auth.me().catch((e) => { console.error(`Token rejected by Base44: ${e.message}`); Deno.exit(1); });
console.log(`Connected to Base44 as ${(me as any).email} (${(me as any).role})`);
if ((me as any).role !== "admin") console.warn("Warning: not an admin; records you can't see won't be copied.");

// ---------------------------------------------------------------- files
const FILE_RX = /https:\/\/[^\s"'<>)]*(?:base44\.(?:app|com)|supabase\.co)[^\s"'<>)]*/g;
const fileMap = new Map<string, string>();
let filesCopied = 0, filesFailed = 0;

async function copyFile(url: string): Promise<string> {
  if (fileMap.has(url)) return fileMap.get(url)!;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(String(r.status));
    const name = (decodeURIComponent(new URL(url).pathname.split("/").pop() || "file")).replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120);
    const id = newId();
    const dir = `${config.dataDir}/uploads/public/${id}`;
    await Deno.mkdir(dir, { recursive: true });
    await Deno.writeFile(`${dir}/${name}`, new Uint8Array(await r.arrayBuffer()));
    const local = `${config.appUrl}/files/public/${id}/${name}`;
    fileMap.set(url, local);
    filesCopied++;
    return local;
  } catch (e) {
    filesFailed++;
    console.warn(`  could not copy ${url}: ${(e as Error).message}`);
    fileMap.set(url, url);
    return url;
  }
}

async function rewriteFiles(v: any): Promise<any> {
  if (typeof v === "string") {
    const urls = v.match(FILE_RX);
    if (!urls) return v;
    let out = v;
    for (const u of urls) out = out.replaceAll(u, await copyFile(u));
    return out;
  }
  if (Array.isArray(v)) return Promise.all(v.map(rewriteFiles));
  if (v && typeof v === "object") {
    const o: any = {};
    for (const [k, x] of Object.entries(v)) o[k] = await rewriteFiles(x);
    return o;
  }
  return v;
}

// ---------------------------------------------------------------- records
async function fetchAll(name: string): Promise<any[]> {
  const all: any[] = [];
  const PAGE = 1000;
  for (let skip = 0; ; skip += PAGE) {
    const batch = await (b44.entities as any)[name].list("created_date", PAGE, skip);
    all.push(...batch);
    if (batch.length < PAGE) break;
  }
  return all;
}

let sampleDate: string | null = null;
const report: { entity: string; base44: number; copied: number; note?: string }[] = [];

// Users first so created_by_id links resolve.
if (!only || only.has("User")) {
  try {
    const users = await fetchAll("User");
    let n = 0;
    for (const u of users) {
      const { id, email, full_name, role, created_date, updated_date, ...rest } = u;
      if (!email) continue;
      const data = Object.fromEntries(Object.entries(rest).filter(([k]) => !["_app_role", "is_verified", "disabled", "app_id", "is_service", "created_by", "created_by_id", "is_sample"].includes(k)));
      await sql`insert into users (id, email, full_name, role, data, created_date, updated_date)
        values (${id}, ${String(email).toLowerCase()}, ${full_name ?? null}, ${role ?? u._app_role ?? "user"}, ${sql.json(data as any)},
                ${parseDate(created_date) ?? new Date()}, ${parseDate(updated_date) ?? new Date()})
        on conflict (id) do update set email = excluded.email, full_name = excluded.full_name, role = excluded.role, data = excluded.data`;
      n++;
    }
    report.push({ entity: "User", base44: users.length, copied: n });
    console.log(`User: ${n}/${users.length}`);
  } catch (e) {
    report.push({ entity: "User", base44: 0, copied: 0, note: (e as Error).message });
  }
}

// Once the company has been switched over, keep this server's company settings.
const keepCompany = await rebrandDone();
let companySkipped = 0;

for (const name of [...entities.keys()].sort()) {
  if (only && !only.has(name)) continue;
  if (name === "User") continue;           // done above
  try {
    const rows = await fetchAll(name);
    let n = 0;
    for (let r of rows) {
      sampleDate ??= r.created_date ?? null;
      if (keepCompany && name === "AppSetting" && /^company/.test(String(r.category ?? ""))) { companySkipped++; n++; continue; }
      if (copyFiles) r = await rewriteFiles(r);
      await upsertRaw(name, r);
      n++;
    }
    report.push({ entity: name, base44: rows.length, copied: n });
    console.log(`${name}: ${n}/${rows.length}`);
  } catch (e) {
    report.push({ entity: name, base44: -1, copied: 0, note: (e as Error).message });
    console.warn(`${name}: FAILED ${(e as Error).message}`);
  }
}

console.log("\nEntity                     Base44   Copied");
for (const r of report) {
  const flag = r.base44 !== r.copied ? "  <-- check" : "";
  console.log(`${r.entity.padEnd(26)} ${String(r.base44).padStart(6)}   ${String(r.copied).padStart(6)}${flag}${r.note ? "  " + r.note : ""}`);
}
if (copyFiles) console.log(`\nFiles copied: ${filesCopied}, failed: ${filesFailed}`);
else console.log("\nFiles were NOT copied (links still point at Base44). Re-run with --copy-files before cancelling Base44.");
if (sampleDate) {
  const naive = !/[zZ]|[+-]\d{2}:?\d{2}$/.test(sampleDate);
  console.log(`Base44 date format sample: ${sampleDate} -> ${naive ? "naive UTC (DATE_FORMAT=naive, the default, is right)" : "set DATE_FORMAT=iso in .env"}`);
}
await ensureRebrand();
if (companySkipped) console.log(`Kept this server's company settings (${companySkipped} Base44 company settings not copied).`);
console.log("Users must set new passwords: 'Forgot password?' on the login page.");
await sql.end();
