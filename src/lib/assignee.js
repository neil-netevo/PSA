import { base44 } from "@/api/base44Client";

/** A user's name as stored in a ticket's assigned_to (same format as the "Assign to Me" button). */
export const assigneeName = (u) => String(u?.full_name || u?.email || "").split(" ")
  .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : "")).join(" ").trim();

/** The logged-in user's assignee name, for tickets they create ("" if unknown). */
export async function myAssigneeName() {
  return assigneeName(await base44.auth.me().catch(() => null));
}
