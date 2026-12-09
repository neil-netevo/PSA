// Sales prospects: clients with status "Prospect". Mirrors base44/shared/prospects.ts.
export const SALES_STAGES = ["Targeted", "In sequence", "Engaged", "Meeting booked", "Proposal sent", "Won", "Lost"];
export const OPEN_STAGES = ["Targeted", "In sequence", "Engaged", "Meeting booked", "Proposal sent"];
export const LOST_REASONS = ["Price", "Timing", "Stayed with current provider", "No reply", "Too small", "Other"];
export const LEGAL_FORMS = ["Ltd", "LLP", "PLC", "Sole trader", "Partnership", "Charity", "Other corporate body", "Other", "Unknown"];
export const SEGMENTS = ["Professional services", "Trades and construction", "Manufacturing", "Healthcare", "Office services", "Other"];
export const LEAD_SOURCES = ["Outbound", "Health Check", "Referral", "Partner", "Event", "Inbound call", "Website", "Other"];
export const SCORE_BANDS = ["Hot", "Warm", "Cold"];
export const SALES_FIELDS = ["legal_form", "company_number", "sic_codes", "segment", "staff_count", "distance_miles", "lead_score", "lead_source",
  "last_trigger", "last_trigger_at", "current_it_provider", "sales_stage", "lost_reason"];

export const isProspect = (c) => !!c && c.status === "Prospect";

/** Hot 70+, Warm 45-69, Cold under 45. */
export function scoreBand(score) {
  if (score === null || score === undefined || score === "") return null;
  const n = Number(score);
  if (!Number.isFinite(n)) return null;
  return n >= 70 ? "Hot" : n >= 45 ? "Warm" : "Cold";
}

export const bandClass = { Hot: "bg-red-100 text-red-700 border-red-200", Warm: "bg-amber-100 text-amber-700 border-amber-200", Cold: "bg-sky-100 text-sky-700 border-sky-200" };
export const stageClass = {
  Targeted: "bg-slate-100 text-slate-700", "In sequence": "bg-indigo-100 text-indigo-700", Engaged: "bg-cyan-100 text-cyan-700",
  "Meeting booked": "bg-violet-100 text-violet-700", "Proposal sent": "bg-amber-100 text-amber-800", Won: "bg-green-100 text-green-700", Lost: "bg-red-100 text-red-700",
};

/** Show the Sales panel when the client is a prospect or any sales field is filled in. */
export const hasSalesInfo = (c) => isProspect(c) || SALES_FIELDS.some(k => {
  const v = c?.[k];
  return Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== "" && !(k === "legal_form" && v === "Unknown");
});
