// Settings → Company → "Assign new work to": new tickets, appointments and CRM tasks that are
// created without an assignee are given to that person — however they're created (forms,
// inbound email, booking-in, recurring schedules, RMM alerts...).
//
// Stored as AppSetting { category: "assignment", key: "default_assignee", value: <user email> }.
// The name written into assigned_to matches the app's pickers: the user's full name with
// each word capitalised (CRM tasks use the plain full name, as their picker does).

import { sql } from "./db.ts";

export const AUTO_ASSIGN_ENTITIES = new Set(["Ticket", "Appointment", "CRMTask"]);

let cache: { at: number; display: string | null; plain: string | null } | null = null;

export function forgetDefaultAssignee() { cache = null; }

const cap = (s: string) => s.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)).join(" ");

async function load() {
  if (cache && Date.now() - cache.at < 30_000) return cache;
  let display: string | null = null, plain: string | null = null;
  try {
    const [s] = await sql`select data->>'value' as v from records
      where entity = 'AppSetting' and data->>'category' = 'assignment' and data->>'key' = 'default_assignee' limit 1`;
    const email = String(s?.v || "").trim().toLowerCase();
    if (email) {
      const [u] = await sql`select full_name, email from users where lower(email) = ${email} and not disabled limit 1`;
      if (u) { plain = u.full_name || u.email; display = cap(plain!); }
    }
  } catch { /* no setting */ }
  cache = { at: Date.now(), display, plain };
  return cache;
}

/** Fills data.assigned_to in place when it's empty and a default assignee is set. */
export async function applyDefaultAssignee(entity: string, data: Record<string, unknown>) {
  if (!AUTO_ASSIGN_ENTITIES.has(entity)) return;
  if (String(data.assigned_to ?? "").trim()) return;
  const d = await load();
  const name = entity === "CRMTask" ? d.plain : d.display;
  if (name) data.assigned_to = name;
}
