// Contact check: reading company websites, picking email/phone/social, verifying a guessed site,
// comparing with the Client record (differences only), Use found / Keep PSA. In memory with fake sites:
//   cd server && deno test -A tests/contactfinder_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  extractPage, pickEmail, pickPhone, phoneDigits, formatPhone, robotsAllows, guessDomains, verifySite, compareContacts, WebReader,
  checkProspect, runCheck, differences, applyFound, keepStored, dueForContactCheck, normValue,
} from "../../base44/shared/contactFinder.ts";
import { memoryDb } from "./memdb.ts";

const noSleep = async () => {};

// Fake web: pages by URL, plus robots.txt.
function fakeWeb(pages: Record<string, string>, robots: Record<string, string> = {}) {
  const hits: string[] = [];
  const f = (async (url: string) => {
    hits.push(String(url));
    const u = new URL(String(url));
    if (u.pathname === "/robots.txt") return robots[u.origin] ? new Response(robots[u.origin], { headers: { "content-type": "text/plain" } }) : new Response("", { status: 404 });
    const html = pages[u.href] ?? pages[u.href.replace(/\/$/, "")];
    if (html == null) return new Response("nope", { status: 404 });
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }) as unknown as typeof fetch;
  return { f, hits, reader: () => new WebReader(f, noSleep, 0) };
}

const ALLETT_HOME = `<html><head><script type="application/ld+json">{"@type":"Organization","telephone":"+44 (0)1889 270000","sameAs":["https://www.facebook.com/AllettMowers","https://www.linkedin.com/company/allett-ltd/"]}</script></head>
<body><nav><a href="/contact-us">Contact us</a><a href="/about">About</a><a href="https://www.facebook.com/sharer/sharer.php?u=x">Share</a></nav>
<h1>Allett</h1><p>Call us on 01889 270000</p><footer>Allett Ltd, Regal House, Hixon ST18 0PF. Registered in England, company number 02628192. Site by <a href="mailto:hello@webagency.co.uk">Web Agency</a></footer>
<img src="logo@2x.png"></body></html>`;
const ALLETT_CONTACT = `<html><body><h1>Contact Allett</h1><a href="mailto:sales@allett.co.uk">sales@allett.co.uk</a> or john.smith [at] allett [dot] co [dot] uk
<a href="tel:01889271234">Service line</a><a href="https://linkedin.com/company/allett-ltd">LinkedIn</a></body></html>`;

Deno.test("UK phone numbers normalise and format", () => {
  assertEquals(phoneDigits("+44 (0)1889 270000"), "01889270000");
  assertEquals(phoneDigits("0044 121 496 0000"), "01214960000");
  assertEquals(formatPhone("+441889270000"), "01889 270000");
  assertEquals(formatPhone("02079460000"), "020 7946 0000");
  assertEquals(formatPhone("01214960000"), "0121 496 0000");
  assertEquals(formatPhone("07700900000"), "07700 900000");
  assertEquals(normValue("website", "https://www.Allett.co.uk/"), "allett.co.uk");
  assertEquals(normValue("linkedin_url", "https://uk.linkedin.com/company/allett-ltd/"), normValue("linkedin_url", "https://www.linkedin.com/company/allett-ltd"));
});

Deno.test("a page gives emails, phones, social links and contact pages; junk and other companies' emails are dropped", () => {
  const p = extractPage(ALLETT_HOME, "https://www.allett.co.uk/");
  assertEquals(p.links, ["https://www.allett.co.uk/contact-us", "https://www.allett.co.uk/about"]);
  assert(p.phones.some((h) => h.how === "schema"));
  assertEquals(p.facebook_url.map((h) => h.value), ["https://www.facebook.com/AllettMowers"]); // sharer link ignored
  const c = extractPage(ALLETT_CONTACT, "https://www.allett.co.uk/contact-us");
  const email = pickEmail([...p.emails, ...c.emails], "allett.co.uk")!;
  assertEquals(email.value, "sales@allett.co.uk"); // generic on own domain beats the named person; web agency dropped
  assertEquals(email.alternatives, ["john.smith@allett.co.uk"]);
  assertEquals(email.personal, false);
  assertEquals(email.source_url, "https://www.allett.co.uk/contact-us");
  const phone = pickPhone([...p.phones, ...c.phones])!;
  assertEquals(phone.value, "01889 270000"); // on the site three times
  assertEquals(phone.alternatives, ["01889 271234"]);
  // Only a named person on a free mail address: kept, flagged personal.
  const solo = pickEmail([{ value: "dave.jones@gmail.com", how: "mailto", url: "x" }, { value: "noreply@site.co.uk", how: "text", url: "x" }], "site.co.uk")!;
  assertEquals(solo.value, "dave.jones@gmail.com");
  assertEquals(solo.personal, true);
});

Deno.test("robots.txt is respected", () => {
  const r = "User-agent: *\nDisallow: /private\nAllow: /private/contact\n\nUser-agent: BadBot\nDisallow: /";
  assert(robotsAllows(r, "/"));
  assert(!robotsAllows(r, "/private/x"));
  assert(robotsAllows(r, "/private/contact"));
  assert(!robotsAllows("User-agent: *\nDisallow: /", "/contact"));
  assert(robotsAllows(null, "/anything"));
});

Deno.test("domains guessed from the name; a guessed site must show the company's number, postcode or town", () => {
  assertEquals(guessDomains("Mesh Wiring Systems Ltd").slice(0, 3), ["meshwiringsystems.co.uk", "meshwiringsystems.com", "meshwiringsystems.uk"]);
  assert(guessDomains("Mesh Wiring Systems Ltd").includes("meshwiring.co.uk"));
  assert(guessDomains("ALLETT LIMITED").includes("allett.co.uk"));
  const c = { company_name: "Allett Ltd", company_number: "02628192", postcode: "ST18 0PF", city: "Hixon" };
  assertEquals(verifySite("Allett mowers. Company number 02628192", c).confidence, "confirmed");
  assertEquals(verifySite("Allett, Hixon, Staffordshire", c).confidence, "likely");
  assertEquals(verifySite("Allett Bakery, Glasgow G1 1AA", c).ok, false);
  assertEquals(verifySite("Mowers for sale", c).ok, false);
});

Deno.test("compare: only missing or different details count; the stored value also on the site matches", () => {
  const found = {
    website: { value: "https://www.allett.co.uk", source: "Company website", source_url: "https://www.allett.co.uk" },
    phone: { value: "01889 270000", source: "Company website", source_url: "x", alternatives: ["01889 271234"] },
    email: { value: "sales@allett.co.uk", source: "Company website", source_url: "y" },
  };
  const r = compareContacts({ website: "allett.co.uk", phone: "01889271234", email: "old@allett.co.uk" }, found);
  assertEquals(r.map((f) => [f.field, f.state]), [["website", "same"], ["phone", "same"], ["email", "different"], ["facebook_url", "not_found"], ["linkedin_url", "not_found"]]);
  const kept = compareContacts({ email: "old@allett.co.uk" }, found, { email: "sales@allett.co.uk" });
  assertEquals(kept.find((f) => f.field === "email")!.state, "same");
  assertEquals(compareContacts({}, found).filter((f) => f.state === "missing").length, 3);
});

Deno.test("check a prospect with no website: guesses the domain, reads contact pages, never fetches Facebook or LinkedIn", async () => {
  const web = fakeWeb({ "https://allett.co.uk/": ALLETT_HOME.replace(/www\.allett/g, "allett"), "https://allett.co.uk/contact-us": ALLETT_CONTACT, "https://allett.co.uk/about": "<p>About Allett</p>" });
  const ch = { get: async (p: string) => (p === "/company/02628192" ? { company_name: "ALLETT LIMITED", company_status: "active", registered_office_address: { address_line_1: "Regal House", postal_code: "ST18 0PF" } } : null) };
  const c = { id: "c1", company_name: "Allett Ltd", company_number: "02628192", postcode: "ST18 0PF", city: "Hixon", status: "Prospect" };
  const r = await checkProspect(c, { reader: web.reader(), ch, search: null });
  const by = Object.fromEntries(r.fields.map((f: any) => [f.field, f]));
  assertEquals(by.website.found, "https://allett.co.uk");
  assertEquals(by.website.state, "missing");
  assertEquals(by.email.found, "sales@allett.co.uk");
  assertEquals(by.phone.found, "01889 270000");
  assertEquals(by.facebook_url.found, "https://www.facebook.com/AllettMowers");
  assertEquals(by.linkedin_url.found, "https://www.linkedin.com/company/allett-ltd");
  assertEquals(r.website_confidence, "confirmed");
  assertEquals(r.ch_status, "active");
  assert(!web.hits.some((u) => /facebook|linkedin/.test(u)));
  assert(web.hits.includes("https://allett.co.uk/robots.txt"));
});

Deno.test("a guessed site for a different company is rejected, then web search is used", async () => {
  const web = fakeWeb({
    "https://meshwiringsystems.co.uk/": "<h1>Mesh Wiring Systems</h1><p>Glasgow G2 1AA</p>", // same name, wrong place
    "https://mesh-ws.co.uk/": `<h1>Mesh Wiring Systems Ltd</h1><p>Jupiter Business Park, Hixon ST18 0PA. 01889 500600</p><a href="mailto:info@mesh-ws.co.uk">Email</a>`,
  });
  let searched = 0;
  const search = async () => { searched++; return { website: "https://mesh-ws.co.uk", linkedin_url: "https://www.linkedin.com/company/mesh-wiring-systems" }; };
  const c = { id: "c2", company_name: "Mesh Wiring Systems Ltd", postcode: "ST18 0PA", city: "Hixon", status: "Prospect" };
  const r = await checkProspect(c, { reader: web.reader(), ch: null, search });
  const by = Object.fromEntries(r.fields.map((f: any) => [f.field, f]));
  assertEquals(searched, 1);
  assertEquals(by.website.found, "https://mesh-ws.co.uk");
  assertEquals(by.email.found, "info@mesh-ws.co.uk");
  assertEquals(by.phone.found, "01889 500600");
  assertEquals(by.linkedin_url.source, "Web search");
  assertEquals(by.facebook_url.state, "not_found");
});

Deno.test("robots.txt that blocks everything means nothing is read", async () => {
  const web = fakeWeb({ "https://allett.co.uk/": ALLETT_HOME }, { "https://allett.co.uk": "User-agent: *\nDisallow: /" });
  const r = await checkProspect({ id: "c", company_name: "Allett Ltd", website: "allett.co.uk", status: "Prospect" }, { reader: web.reader() });
  assert(r.notes.some((n: string) => n.includes("didn't load")));
  assert(!web.hits.includes("https://allett.co.uk/"));
});

Deno.test("stored results: differences only, Use found saves with the source, Keep PSA hides it until the site changes", async () => {
  const { db } = memoryDb() as any;
  const a = await db.Client.create({ company_name: "Allett Ltd", company_number: "02628192", postcode: "ST18 0PF", city: "Hixon", status: "Prospect", sales_stage: "Targeted", legal_form: "Ltd", email: "old@allett.co.uk", phone: "01889 270000" });
  const same = await db.Client.create({ company_name: "Same Ltd", status: "Prospect", sales_stage: "Targeted", website: "same.co.uk", phone: "01889 111222" });
  await db.Client.create({ company_name: "Won Ltd", status: "Active", sales_stage: "Won" });
  const web = fakeWeb({
    "https://allett.co.uk/": ALLETT_HOME.replace(/www\.allett/g, "allett"), "https://allett.co.uk/contact-us": ALLETT_CONTACT,
    "https://same.co.uk/": "<h1>Same</h1><p>Tel 01889 111222</p>",
  });
  const due = await dueForContactCheck(db);
  assertEquals(due.map((c: any) => c.company_name).sort(), ["Allett Ltd", "Same Ltd"]);
  for (const c of due) await runCheck(db, c, { reader: web.reader() });
  assertEquals((await dueForContactCheck(db)).length, 0); // checked: not due again for 30 days
  const rows = await differences(db);
  assertEquals(rows.map((r: any) => r.company), ["Allett Ltd"]); // Same Ltd matches, so it isn't shown
  const fields = Object.fromEntries(rows[0].fields.map((f: any) => [f.field, f.state]));
  assertEquals(fields, { website: "missing", email: "different", facebook_url: "missing", linkedin_url: "missing" }); // phone matches
  // Use found for website and email.
  const r = await applyFound(db, rows[0].id, ["website", "email"], "neil@example.com");
  assertEquals(r.updated.sort(), ["email", "website"]);
  const [after] = await db.Client.filter({ id: a.id });
  assertEquals(after.email, "sales@allett.co.uk");
  assertEquals(after.contact_sources.email.previous, "old@allett.co.uk");
  assertEquals(after.contact_sources.email.source_url, "https://allett.co.uk/contact-us");
  assertEquals((await differences(db))[0].fields.map((f: any) => f.field), ["facebook_url", "linkedin_url"]);
  // Keep PSA (empty) for the social pages: nothing left to show.
  await keepStored(db, rows[0].id, ["facebook_url", "linkedin_url"]);
  assertEquals((await differences(db)).length, 0);
  const [chk] = await db.ContactCheck.filter({ client_id: a.id });
  assertEquals(chk.status, "Matches");
  // A recheck with the same site keeps them hidden.
  await runCheck(db, after, { reader: web.reader() });
  assertEquals((await differences(db)).length, 0);
  assertEquals(same.website, "same.co.uk");
});
