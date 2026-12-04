// Read-only CardDAV address book of Managed Services clients, for phones (DAVx⁵ on Android,
// or an iPhone's built-in CardDAV account). The phone checks it on a schedule and picks up new,
// changed and removed contacts by itself. Nothing on the phone is sent back.
//
//   /.well-known/carddav          → /dav/
//   /dav/                         principal + address-book home
//   /dav/clients/                 the address book
//   /dav/clients/<id>.vcf         one contact (a client, or one of a client's contacts)
//
// Login: HTTP Basic, the username and password from Settings → Phone → Contacts on your phone
// (AppSetting contacts_sync/carddav: { enabled, username, token_hash, ... }). Served on the public
// portal host too, since psa.netevo.co.uk is behind Cloudflare Access and a phone can't log in there.
import { sql } from "./db.ts";
import { log } from "./config.ts";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const xmlEsc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]!));

type Settings = { enabled?: boolean; username?: string; token_hash?: string };
async function settings(): Promise<Settings> {
  const [row] = await sql`select data from records where entity = 'AppSetting' and data->>'category' = 'contacts_sync' and data->>'key' = 'carddav' limit 1`;
  try { return row?.data?.value ? JSON.parse(row.data.value) : {}; } catch { return {}; }
}
async function noteSync(ua: string) {
  // Remember when a phone last fetched, for the settings page (at most once a minute).
  const now = Date.now();
  if (now - lastNoted < 60_000) return;
  lastNoted = now;
  await sql`update records set data = jsonb_set(data, '{value}', to_jsonb((coalesce(nullif(data->>'value',''),'{}')::jsonb || jsonb_build_object('last_sync_at', ${new Date(now).toISOString()}::text, 'last_client', ${ua.slice(0, 120)}::text))::text))
    where entity = 'AppSetting' and data->>'category' = 'contacts_sync' and data->>'key' = 'carddav'`.catch(() => {});
}
let lastNoted = 0;

// Slow down password guessing: a short pause after each failure, longer after many from one address.
const fails = new Map<string, { n: number; at: number }>();
async function authorised(req: Request, ip: string): Promise<boolean> {
  const s = await settings();
  if (!s.enabled || !s.username || !s.token_hash) return false;
  const h = req.headers.get("authorization") || "";
  const m = h.match(/^Basic\s+(.+)$/i);
  let ok = false;
  if (m) {
    try {
      const [u, ...rest] = atob(m[1]).split(":");
      const p = rest.join(":");
      ok = u.toLowerCase() === s.username.toLowerCase() && (await sha256(p)) === s.token_hash;
    } catch { ok = false; }
  }
  if (!ok && m) {
    const f = fails.get(ip) || { n: 0, at: 0 };
    f.n = Date.now() - f.at > 3600_000 ? 1 : f.n + 1; f.at = Date.now(); fails.set(ip, f);
    await new Promise((r) => setTimeout(r, Math.min(10_000, 500 * f.n)));
    if (f.n % 10 === 0) log.warn(`carddav: ${f.n} failed logins from ${ip}`);
  }
  return ok;
}

// ── Contacts ──────────────────────────────────────────────────────────────
const vEsc = (v: any) => String(v ?? "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;").trim();
/** UK numbers as +44 so the phone matches them to incoming calls whichever way they were typed. */
function tel(n: any) {
  let d = String(n ?? "").replace(/[^\d+]/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (d.startsWith("0")) d = "+44" + d.slice(1);
  if (/^44\d{9,10}$/.test(d)) d = "+" + d;
  return d;
}
const fold = (line: string) => {
  // vCard lines over 75 octets are folded (CRLF + space).
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (enc.encode(cur + ch).length > 75) { out.push(cur); cur = " " + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n");
};

type Card = { id: string; vcf: string; etag: string };

function vcard(o: { uid: string; first?: string; last?: string; org?: string; title?: string; email?: string; mobile?: string; phone?: string; adr?: string[]; note?: string; url?: string; rev: string }) {
  const first = (o.first || "").trim(), last = (o.last || "").trim();
  const fn = [first, last].filter(Boolean).join(" ") || o.org || "Client";
  const lines = [
    "BEGIN:VCARD", "VERSION:3.0", `UID:${o.uid}`, `FN:${vEsc(fn)}`,
    `N:${vEsc(last)};${vEsc(first || (!last ? fn : ""))};;;`,
    o.org ? `ORG:${vEsc(o.org)}` : "",
    o.title ? `TITLE:${vEsc(o.title)}` : "",
    o.mobile ? `TEL;TYPE=CELL:${tel(o.mobile)}` : "",
    o.phone && tel(o.phone) !== tel(o.mobile) ? `TEL;TYPE=WORK,VOICE:${tel(o.phone)}` : "",
    o.email ? `EMAIL;TYPE=INTERNET,WORK:${vEsc(o.email)}` : "",
    o.adr && o.adr.some(Boolean) ? `ADR;TYPE=WORK:;;${o.adr.map(vEsc).join(";")}` : "",
    o.url ? `URL:${o.url}` : "",
    "CATEGORIES:Netevo Managed Services",
    o.note ? `NOTE:${vEsc(o.note)}` : "",
    `REV:${o.rev}`, "END:VCARD",
  ].filter(Boolean);
  return lines.map(fold).join("\r\n") + "\r\n";
}

async function cards(): Promise<Card[]> {
  const appUrl = (Deno.env.get("APP_URL") || "").replace(/\/$/, "");
  const clients = await sql`select id, data, updated_date from records where entity = 'Client' and data->>'client_type' = 'Managed Services'
    and coalesce((data->>'archived')::boolean, false) = false and coalesce(data->>'status', 'Active') <> 'Inactive'`;
  const ids = clients.map((c: any) => c.id);
  const contacts = ids.length ? await sql`select id, data, updated_date from records where entity = 'ClientContact' and data->>'client_id' = any(${ids})` : [];
  const out: Card[] = [];
  const add = async (id: string, vcf: string) => out.push({ id, vcf, etag: `"${(await sha256(vcf)).slice(0, 32)}"` });
  for (const c of clients) {
    const d = c.data || {};
    const org = d.company_name || "";
    const person = !!(d.first_name || d.last_name) && (!org || org === `${d.first_name || ""} ${d.last_name || ""}`.trim());
    await add(c.id, vcard({
      uid: `psa-client-${c.id}`,
      first: d.first_name, last: d.last_name,
      org: person ? "" : org,
      email: d.email, mobile: d.mobile, phone: d.phone,
      adr: [[d.address_line1, d.address_line2].filter(Boolean).join(", "), d.city, d.county, d.postcode, d.country],
      url: appUrl ? `${appUrl}/clients/${c.id}` : "",
      note: [d.client_ref ? `Client ${d.client_ref}` : "", d.what3words ? `///${String(d.what3words).replace(/^\/+/, "")}` : "", "Managed Services client (from the Netevo PSA)"].filter(Boolean).join(" · "),
      rev: new Date(c.updated_date || Date.now()).toISOString().replace(/\.\d{3}/, ""),
    }));
  }
  const orgOf = new Map(clients.map((c: any) => [c.id, c.data?.company_name || [c.data?.first_name, c.data?.last_name].filter(Boolean).join(" ")]));
  for (const k of contacts) {
    const d = k.data || {};
    if (!d.first_name && !d.last_name && !d.email && !d.mobile && !d.phone) continue;
    await add(k.id, vcard({
      uid: `psa-contact-${k.id}`,
      first: d.first_name, last: d.last_name, org: orgOf.get(d.client_id) || "", title: d.job_title,
      email: d.email, mobile: d.mobile, phone: d.phone,
      url: appUrl ? `${appUrl}/clients/${d.client_id}` : "",
      note: `Contact at ${orgOf.get(d.client_id) || "a client"} (from the Netevo PSA)`,
      rev: new Date(k.updated_date || Date.now()).toISOString().replace(/\.\d{3}/, ""),
    }));
  }
  return out;
}

// ── WebDAV ────────────────────────────────────────────────────────────────
const NS = `xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav" xmlns:cs="http://calendarserver.org/ns/"`;
const BASE = "/dav/";
const BOOK = "/dav/clients/";
const ms = (body: string) => new Response(`<?xml version="1.0" encoding="utf-8"?>\n<d:multistatus ${NS}>${body}</d:multistatus>`,
  { status: 207, headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store" } });
const resp = (href: string, props: string) => `<d:response><d:href>${xmlEsc(href)}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
const readOnly = `<d:current-user-privilege-set><d:privilege><d:read/></d:privilege></d:current-user-privilege-set>`;

function principalProps() {
  return `<d:resourcetype><d:collection/><d:principal/></d:resourcetype><d:displayname>Netevo PSA</d:displayname>
    <d:current-user-principal><d:href>${BASE}</d:href></d:current-user-principal>
    <card:addressbook-home-set><d:href>${BASE}</d:href></card:addressbook-home-set>${readOnly}`;
}
function bookProps(ctag: string, n: number) {
  return `<d:resourcetype><d:collection/><card:addressbook/></d:resourcetype><d:displayname>Netevo clients</d:displayname>
    <card:addressbook-description>Managed Services clients and their contacts (${n}), from the Netevo PSA</card:addressbook-description>
    <cs:getctag>${ctag}</cs:getctag><d:getetag>"${ctag}"</d:getetag>
    <d:supported-report-set><d:supported-report><d:report><card:addressbook-multiget/></d:report></d:supported-report><d:supported-report><d:report><card:addressbook-query/></d:report></d:supported-report></d:supported-report-set>
    <d:current-user-principal><d:href>${BASE}</d:href></d:current-user-principal>${readOnly}`;
}
const cardProps = (c: Card, withData: boolean) =>
  `<d:getetag>${c.etag}</d:getetag><d:getcontenttype>text/vcard; charset=utf-8</d:getcontenttype><d:resourcetype/>${withData ? `<card:address-data>${xmlEsc(c.vcf)}</card:address-data>` : ""}`;

export function isCardDav(path: string) {
  return path === "/.well-known/carddav" || path === "/dav" || path.startsWith("/dav/");
}

export async function carddav(req: Request, url: URL, ip: string): Promise<Response> {
  const path = url.pathname;
  if (path === "/.well-known/carddav" || path === "/dav") return new Response(null, { status: 301, headers: { location: BASE } });
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: { dav: "1, 3, addressbook", allow: "OPTIONS, GET, HEAD, PROPFIND, REPORT" } });
  }
  if (!(await authorised(req, ip))) {
    return new Response("Login required", { status: 401, headers: { "www-authenticate": 'Basic realm="Netevo PSA contacts", charset="UTF-8"' } });
  }
  noteSync(req.headers.get("user-agent") || "");
  const depth = req.headers.get("depth") ?? "1";

  if (req.method === "PROPFIND") {
    if (path === BASE) {
      if (depth === "0") return ms(resp(BASE, principalProps()));
      const all = await cards();
      return ms(resp(BASE, principalProps()) + resp(BOOK, bookProps(await ctagOf(all), all.length)));
    }
    if (path === BOOK) {
      const all = await cards();
      const top = resp(BOOK, bookProps(await ctagOf(all), all.length));
      if (depth === "0") return ms(top);
      return ms(top + all.map((c) => resp(`${BOOK}${c.id}.vcf`, cardProps(c, false))).join(""));
    }
    const one = path.match(/^\/dav\/clients\/([^/]+)\.vcf$/);
    if (one) {
      const c = (await cards()).find((x) => x.id === one[1]);
      return c ? ms(resp(path, cardProps(c, false))) : new Response("Not found", { status: 404 });
    }
    return new Response("Not found", { status: 404 });
  }

  if (req.method === "REPORT" && path === BOOK) {
    const body = await req.text();
    const all = await cards();
    if (/addressbook-multiget/i.test(body)) {
      const hrefs = [...body.matchAll(/<(?:[a-z]+:)?href>([^<]+)<\/(?:[a-z]+:)?href>/gi)].map((m) => decodeURIComponent(m[1].trim()));
      const byId = new Map(all.map((c) => [c.id, c]));
      return ms(hrefs.map((h) => {
        const id = h.match(/([^/]+)\.vcf$/)?.[1] || "";
        const c = byId.get(id);
        return c ? resp(h, cardProps(c, true))
          : `<d:response><d:href>${xmlEsc(h)}</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>`;
      }).join(""));
    }
    // addressbook-query (no filters supported): everything.
    return ms(all.map((c) => resp(`${BOOK}${c.id}.vcf`, cardProps(c, true))).join(""));
  }

  if ((req.method === "GET" || req.method === "HEAD") && path.startsWith(BOOK) && path.endsWith(".vcf")) {
    const id = path.slice(BOOK.length, -4);
    const c = (await cards()).find((x) => x.id === id);
    if (!c) return new Response("Not found", { status: 404 });
    return new Response(req.method === "HEAD" ? null : c.vcf, { headers: { "content-type": "text/vcard; charset=utf-8", etag: c.etag, "cache-control": "no-store" } });
  }
  if (req.method === "GET" && (path === BASE || path === BOOK)) {
    // A browser visiting the address: say what it is rather than a blank page.
    return new Response("Netevo PSA contacts (CardDAV). Add this address to DAVx⁵ or your phone's CardDAV account.", { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  if (["PUT", "DELETE", "MKCOL", "PROPPATCH", "MOVE", "COPY", "POST"].includes(req.method)) {
    return new Response("This address book is read-only: change contacts in the PSA.", { status: 403 });
  }
  return new Response("Not found", { status: 404 });
}

async function ctagOf(all: Card[]) {
  return (await sha256(all.map((c) => c.id + c.etag).sort().join("|"))).slice(0, 32);
}
