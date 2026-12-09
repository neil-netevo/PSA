// Labels for the consent codes the server returns. The rules themselves live only in
// base44/shared/campaign.ts emailConsent() (the server also sends its own label with each result).
export const BASIS_LABELS = {
  opt_in: "Opted in",
  business: "Corporate subscriber, no opt-out",
  existing_business: "Existing business client (legal form not set), no opt-out",
  soft_opt_in: "Soft opt-in (bought from or quoted by us)",
};

export const BLOCK_LABELS = {
  no_email: "No valid email",
  unsubscribed: "Unsubscribed",
  bounced: "Email bounced",
  no_consent: "Home customer without opt-in",
  sole_trader_no_opt_in: "Sole trader without opt-in",
  partnership_no_opt_in: "Partnership without opt-in",
  legal_form_unknown: "Legal form unknown",
};

export const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
