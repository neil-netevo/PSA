// ClickIT records are read-only until the person unlocks them with their own password.
//
// A ClickIT record is an invoice, quote, sale or contract made before the brand cutover and
// issued by ClickIT Group Ltd, or a finished ticket from before the cutover. (New invoices
// issued as ClickIT aren't locked.) Open ClickIT-era tickets stay editable: they're still being worked.
// Unlocking lasts 15 minutes for that person. Backend jobs (service role) are never blocked,
// and neither are bookkeeping fields such as "when it was emailed".

import { sql } from "./db.ts";
import { HttpError } from "./util.ts";
import type { Caller } from "./auth.ts";

export const UNLOCK_MINUTES = 15;
const grants = new Map<string, number>();   // user id → unlocked until (ms)

export function unlockFor(userId: string): number {
  const until = Date.now() + UNLOCK_MINUTES * 60_000;
  grants.set(userId, until);
  return until;
}
export function relock(userId: string) { grants.delete(userId); }
export function unlockedUntil(userId?: string | null): number {
  if (!userId) return 0;
  const t = grants.get(userId) || 0;
  if (t <= Date.now()) { grants.delete(userId); return 0; }
  return t;
}

let cut = { v: "2026-11-01", at: 0 };
export async function cutoverDate(): Promise<string> {
  if (Date.now() - cut.at < 60_000) return cut.v;
  const [r] = await sql`select data->>'value' as v from records where entity = 'AppSetting' and data->>'key' = 'brand_cutover_date' limit 1`;
  const v = String(r?.v || "").slice(0, 10);
  cut = { v: /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "2026-11-01", at: Date.now() };
  return cut.v;
}

const DOCS = new Set(["Invoice", "Quote", "Sale", "Contract"]);
const FINISHED = /^(resolved|closed|completed|collected|cancelled)$/i;

/** Which company issued this record: 'clickit' or 'netevo'. */
export function companyKeyOf(rec: any, cutover: string): "clickit" | "netevo" {
  if (rec?.issuing_company === "clickit" || rec?.issuing_company === "netevo") return rec.issuing_company;
  const d = rec?.invoice_date || rec?.quote_date || rec?.issue_date || rec?.sale_date || rec?.created_date;
  return d && String(d).slice(0, 10) < cutover ? "clickit" : "netevo";
}

function isLocked(entity: string, rec: any, cutover: string): boolean {
  // Only the historical records are locked: made before the cutover and issued by ClickIT.
  // New invoices issued as ClickIT (e.g. to collect ClickIT money) are everyday work.
  const madeBefore = !!rec?.created_date && String(rec.created_date).slice(0, 10) < cutover;
  if (DOCS.has(entity)) return madeBefore && companyKeyOf(rec, cutover) === "clickit";
  if (entity === "Ticket") {
    const d = rec?.created_date;
    return !!d && String(d).slice(0, 10) < cutover && FINISHED.test(String(rec?.status || ""));
  }
  return false;
}

// Fields that record what happened to a document (sent, viewed, reminded), not what it says.
const HARMLESS = /^(read_by|viewed_at|last_viewed.*|sent_at|.*_sent_at|last_sent.*|emailed.*|email_(sent|status|count|history|log).*|reminder.*|last_reminder.*|statement_.*|sms_(sent|status).*)$/;

/**
 * Throws 423 when a signed-in person changes or deletes a locked ClickIT record without
 * having unlocked. `before` is the record as stored; `after` the record as it would be saved.
 */
export async function checkClickitLock(c: Caller, entity: string, before: any, after?: any) {
  if (c.service || !c.user) return;
  if (!DOCS.has(entity) && entity !== "Ticket") return;
  const cutover = await cutoverDate();
  const locked = isLocked(entity, before, cutover) || (after ? isLocked(entity, after, cutover) : false);
  if (!locked) return;
  if (after) {
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
    const changed = [...keys].filter((k) => !["updated_date", "created_date", "id"].includes(k) && JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]));
    if (changed.every((k) => HARMLESS.test(k))) return;
  }
  if (unlockedUntil(c.user.id)) return;
  throw new HttpError(423, "This is a ClickIT record, so it's locked. Unlock ClickIT records with your password to change it.", "clickit_locked");
}

// Backend functions are bundled on their own and can't import server code, but they run in
// this process: clickitUnlock reaches the unlock state through this global.
(globalThis as any).__clickitLock = { unlockFor, relock, unlockedUntil, cutoverDate, UNLOCK_MINUTES };
