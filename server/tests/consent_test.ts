// Spec 3: marketing email consent by legal form (UK PECR).
//   cd server && deno test -A tests/consent_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { memoryDb } from "./memdb.ts";
import { consentSummary, emailConsent, resolveAudience } from "../../base44/shared/campaign.ts";
import { chLegalForm } from "../../base44/shared/prospects.ts";
import { enrolClient, normaliseSequence, onClientChangeForSequences } from "../../base44/shared/sequences.ts";

const biz = (x: any = {}) => ({ email: "info@firm.co.uk", client_category: "Business", status: "Prospect", ...x });
const code = (c: any) => c.ok ? c.basis : c.reason;

Deno.test("rule 1: suppressed is always no, even with opt-in or a corporate form", () => {
  assertEquals(code(emailConsent(biz({ legal_form: "Ltd", marketing_email_opt_out: true, email_opt_in: true }))), "unsubscribed");
  assertEquals(code(emailConsent(biz({ legal_form: "PLC", email_bounced: true, email_bounced_address: "info@firm.co.uk" }))), "bounced");
  assertEquals(code(emailConsent(biz({ legal_form: "Ltd", email_bounced: true, email_bounced_address: "old@firm.co.uk" }))), "business", "bounce on an old address doesn't count");
  assertEquals(code(emailConsent(biz({ legal_form: "Ltd", email: "" }))), "no_email");
  const u = emailConsent(biz({ legal_form: "Sole trader", marketing_email_opt_out: true }), { softOptIn: true, isCustomer: true });
  assertEquals([u.allowed, u.label], [false, "Unsubscribed"]);
});

Deno.test("rule 2: explicit opt-in is yes, whatever the legal form", () => {
  for (const f of ["Sole trader", "Partnership", "Unknown", "Other", undefined]) assertEquals(code(emailConsent(biz({ legal_form: f, email_opt_in: true }))), "opt_in");
  assertEquals(code(emailConsent({ email: "a@b.com", client_category: "Residential", newsletter_opt_in: true })), "opt_in");
});

Deno.test("rule 3: corporate subscribers (Ltd, LLP, PLC, Charity, other corporate body) yes until they opt out", () => {
  for (const f of ["Ltd", "LLP", "PLC", "Charity", "Other corporate body"]) {
    const c = emailConsent(biz({ legal_form: f }));
    assertEquals([c.ok, c.allowed, c.basis, c.label], [true, true, "business", "Corporate subscriber, no opt-out"], f);
    assertEquals(code(emailConsent(biz({ legal_form: f, status: "Active" }))), "business");
  }
  assertEquals(code(emailConsent(biz({ legal_form: "Ltd", client_category: "Both" }))), "business");
});

Deno.test("rule 4: sole traders and partnerships need opt-in, or soft opt-in when the audience allows it and they're past customers", () => {
  const s = emailConsent(biz({ legal_form: "Sole trader" }));
  assertEquals([s.allowed, s.reason, s.label], [false, "sole_trader_no_opt_in", "Sole trader without opt-in"]);
  assertEquals(emailConsent(biz({ legal_form: "Partnership" })).label, "Partnership without opt-in");
  assertEquals(code(emailConsent(biz({ legal_form: "Sole trader", status: "Active" }))), "sole_trader_no_opt_in", "existing clients too");
  assertEquals(code(emailConsent(biz({ legal_form: "Sole trader" }), { softOptIn: true, isCustomer: true })), "soft_opt_in");
  assertEquals(code(emailConsent(biz({ legal_form: "Partnership" }), { softOptIn: true, isCustomer: false })), "partnership_no_opt_in", "soft opt-in needs a past purchase or quote");
  assertEquals(code(emailConsent(biz({ legal_form: "Sole trader" }), { softOptIn: false, isCustomer: true })), "sole_trader_no_opt_in", "and an audience that allows it");
});

Deno.test("rule 5: Other / Unknown legal form: existing business clients keep getting the newsletter, prospects are refused", () => {
  for (const f of ["Unknown", "Other", undefined, ""]) {
    const existing = emailConsent(biz({ legal_form: f, status: "Active" }));
    assertEquals([existing.allowed, existing.basis], [true, "existing_business"], `existing client, legal form ${f}`);
    assertEquals(code(emailConsent(biz({ legal_form: f, status: "Inactive" }))), "existing_business");
    const p = emailConsent(biz({ legal_form: f }));
    assertEquals([p.allowed, p.reason, p.label], [false, "legal_form_unknown", "Legal form unknown"], `prospect, legal form ${f}`);
  }
});

Deno.test("rule 6: home customers unchanged (opt-in, or soft opt-in as a past customer)", () => {
  const home = { email: "jo@gmail.com", client_category: "Residential", status: "Active" };
  assertEquals(emailConsent(home).label, "Home customer without opt-in");
  assertEquals(code(emailConsent(home, { softOptIn: true, isCustomer: true })), "soft_opt_in");
  assertEquals(code(emailConsent(home, { softOptIn: true, isCustomer: false })), "no_consent");
});

Deno.test("audience preview: reasons per client and the summary line; quotes count for soft opt-in, drafts don't", async () => {
  const m = memoryDb();
  const sr = { entities: m.db };
  const mk = (x: any) => m.db.Client.create({ client_category: "Business", ...x });
  await mk({ company_name: "Corp Ltd", email: "a@corp.co.uk", status: "Prospect", legal_form: "Ltd" });
  await mk({ company_name: "Mystery", email: "a@mystery.co.uk", status: "Prospect" });
  await mk({ company_name: "Mystery 2", email: "a@mystery2.co.uk", status: "Prospect", legal_form: "Other" });
  const sole = await mk({ company_name: "Joe Plumbing", email: "joe@plumb.co.uk", status: "Prospect", legal_form: "Sole trader" });
  const sole2 = await mk({ company_name: "Sam Sparks", email: "sam@sparks.co.uk", status: "Prospect", legal_form: "Sole trader" });
  await mk({ company_name: "Gone Ltd", email: "a@gone.co.uk", status: "Prospect", legal_form: "Ltd", marketing_email_opt_out: true });
  await mk({ company_name: "Old Client", email: "a@old.co.uk", status: "Active" }); // existing, legal form never set
  await m.db.Quote.create({ client_id: sole.id, status: "sent" });
  await m.db.Quote.create({ client_id: sole2.id, status: "draft" });

  const rows = await resolveAudience(sr, { statuses: ["Prospect", "Active"] });
  const by = Object.fromEntries(rows.map((r: any) => [r.name, r.can_email ? r.basis : r.reason]));
  assertEquals(by, { "Corp Ltd": "business", "Gone Ltd": "unsubscribed", "Joe Plumbing": "sole_trader_no_opt_in", "Mystery": "legal_form_unknown",
    "Mystery 2": "legal_form_unknown", "Old Client": "existing_business", "Sam Sparks": "sole_trader_no_opt_in" });
  assertEquals(rows.find((r: any) => r.name === "Mystery").consent_label, "Legal form unknown");

  const soft = await resolveAudience(sr, { statuses: ["Prospect"], include_soft_opt_in: true });
  assertEquals(soft.find((r: any) => r.name === "Joe Plumbing").basis, "soft_opt_in", "quoted by us");
  assertEquals(soft.find((r: any) => r.name === "Sam Sparks").reason, "sole_trader_no_opt_in", "a draft quote wasn't sent");

  const reasons: Record<string, number> = {};
  for (const r of rows) if (!r.can_email) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
  assertEquals(consentSummary(rows.length, reasons), "7 match, 5 skipped: 2 legal form unknown, 2 sole trader without opt-in, 1 unsubscribed");
  assertEquals(consentSummary(3, {}), "3 match, none skipped");
});

Deno.test("sequences: a sole trader prospect can't be enrolled without opt-in; a legal form change stops a live one", async () => {
  const m = memoryDb();
  const t = await m.db.CampaignTemplate.create({ name: "Intro", subject: "Hi", is_marketing: true, is_active: true });
  const seq = await m.db.Sequence.create({ ...normaliseSequence({ name: "Seq", steps: [{ kind: "email", template_id: t.id }] }) });
  const sole = await m.db.Client.create({ company_name: "Joe Plumbing", email: "joe@plumb.co.uk", status: "Prospect", client_category: "Business", legal_form: "Sole trader" });
  const r = await enrolClient(m.db, seq, sole, { via: "manual", by: "x" });
  assertEquals([r.ok, r.error], [false, "Can't be sent marketing email: Sole trader without opt-in"]);
  const optedIn = await m.db.Client.create({ company_name: "Ann Accounts", email: "ann@acc.co.uk", status: "Prospect", client_category: "Business", legal_form: "Sole trader", email_opt_in: true });
  assert((await enrolClient(m.db, seq, optedIn, { via: "manual", by: "x" })).ok, "sole trader with opt-in can");
  const ltd = await m.db.Client.create({ company_name: "Corp Ltd", email: "a@corp.co.uk", status: "Prospect", client_category: "Business", legal_form: "Ltd" });
  assert((await enrolClient(m.db, seq, ltd, { via: "manual", by: "x" })).ok);
  m.events.length = 0;
  await m.db.Client.update(ltd.id, { legal_form: "Sole trader" }); // it turns out they're not a company
  for (const e of [...m.events]) if (e.event.entity_name === "Client") await onClientChangeForSequences(m.db, e, "x");
  const [en] = await m.db.SequenceEnrollment.filter({ client_id: ltd.id });
  assertEquals([en.status, en.stop_reason, en.stop_note], ["Stopped", "Not contactable", "Sole trader without opt-in"]);
});

Deno.test("Companies House company type → legal form", () => {
  const cases: Record<string, string> = {
    "ltd": "Ltd", "private-limited-guarant-nsc": "Ltd", "private-limited-guarant-nsc-limited-exemption": "Ltd", "private-unlimited": "Ltd",
    "private-limited-shares-section-30-exemption": "Ltd", "plc": "PLC", "old-public-company": "PLC", "llp": "LLP",
    "charitable-incorporated-organisation": "Charity", "scottish-charitable-incorporated-organisation": "Charity",
    "limited-partnership": "Partnership", "scottish-partnership": "Partnership",
    "registered-society-non-jurisdictional": "Other corporate body", "royal-charter": "Other corporate body", "uk-establishment": "Other corporate body",
    "": "Unknown",
  };
  for (const [t, want] of Object.entries(cases)) assertEquals(chLegalForm(t), want, t);
});
