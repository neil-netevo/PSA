// Labels for the consent result the campaignAudience function returns.
export const BASIS_LABELS = {
  opt_in: "Opted in",
  business: "Business (until they opt out)",
  soft_opt_in: "Soft opt-in (past customer)",
};

export const BLOCK_LABELS = {
  no_email: "No valid email",
  unsubscribed: "Unsubscribed",
  bounced: "Email bounced",
  no_consent: "No consent (home customer)",
};

/** Same rules as base44/shared/campaign.ts emailConsent(), without soft opt-in. */
export function clientEmailConsent(c) {
  const email = String(c?.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, reason: "no_email" };
  if (c.email_bounced) return { ok: false, reason: "bounced" };
  if (c.marketing_email_opt_out) return { ok: false, reason: "unsubscribed" };
  if (c.email_opt_in || c.newsletter_opt_in) return { ok: true, basis: "opt_in" };
  if (c.client_category === "Business" || c.client_category === "Both") return { ok: true, basis: "business" };
  return { ok: false, reason: "no_consent" };
}

export const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
