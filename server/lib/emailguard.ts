// Every email the PSA sends goes to Resend through fetch (backend functions, the Resend SDK and the
// server's own emails all run in this process). This wraps fetch so that, before Resend is called,
// addresses on the bounce list (EmailSuppression, active) are taken off the email; if nobody is left
// it isn't sent and the caller gets a clear error. When Resend rejects an address as invalid, the
// address goes on the list. A request can skip the check with the header x-psa-ignore-bounce: 1.
//
// It also spaces out emails to the same person: when one has just gone to an address, the next is
// handed to Resend with a scheduled_at a few minutes later (Settings → Email Limits), so a client
// doesn't get an invoice, a receipt and a ticket update all at once. Never delayed: emails marked
// with the email header X-PSA-Urgent (sign-in codes, password resets), emails to our own staff,
// emails that already have a scheduled time, and batch sends.
import { log } from "./config.ts";
import { sql } from "./db.ts";
import { invokeJson } from "./functions.ts";

const token = crypto.randomUUID() + crypto.randomUUID();
Deno.env.set("EMAIL_GUARD_TOKEN", token);
const service = { user: null, service: true } as any;
const realFetch = globalThis.fetch;
const RESEND = /^https:\/\/api\.resend\.com\/emails(\/batch)?\/?(\?.*)?$/;

const addrOf = (s: any) => String(s || "").trim().replace(/^.*<([^>]+)>.*$/, "$1").trim().toLowerCase();
const list = (v: any): string[] => (Array.isArray(v) ? v : v ? String(v).split(/[;,]/) : []).map((x) => String(x).trim()).filter(Boolean);

async function blockedOf(addrs: string[]): Promise<Map<string, any>> {
  const out = new Map<string, any>();
  if (!addrs.length) return out;
  try {
    const rows = await sql`select data from records where entity = 'EmailSuppression' and lower(data->>'email') = any(${addrs}) and (data->>'active')::boolean = true`;
    for (const r of rows) out.set(String(r.data.email).toLowerCase(), r.data);
  } catch (e) { log.warn(`email guard: lookup failed, sending anyway: ${(e as Error).message}`); }
  return out;
}

// ── Spacing emails to the same address ───────────────────────────────────
const nextFree = new Map<string, number>();       // address → earliest time the next email may arrive
const scheduled = new Map<string, string>();      // Resend id → when it will be delivered (read by campaign sending)
(globalThis as any).__psaEmailScheduled = scheduled;
let cfg = { gap: 5, max: 60, staff: new Set<string>(), at: 0 };
async function spacing() {
  if (Date.now() - cfg.at < 60_000) return cfg;
  try {
    const [row] = await sql`select data from records where entity = 'AppSetting' and data->>'category' = 'email' and data->>'key' = 'limits' limit 1`;
    let v: any = {};
    try { v = row?.data?.value ? JSON.parse(row.data.value) : {}; } catch { /* default */ }
    const staff = await sql`select lower(email) as email from users where not disabled`;
    cfg = {
      gap: Number.isFinite(Number(v.same_recipient_gap_minutes)) ? Math.max(0, Math.min(120, Number(v.same_recipient_gap_minutes))) : 5,
      max: Number.isFinite(Number(v.same_recipient_max_delay_minutes)) ? Math.max(1, Math.min(1440, Number(v.same_recipient_max_delay_minutes))) : 60,
      staff: new Set(staff.map((r: any) => r.email)), at: Date.now(),
    };
  } catch { cfg.at = Date.now(); }
  return cfg;
}
// Forget addresses whose slot has passed.
setInterval(() => { const now = Date.now(); for (const [k, t] of nextFree) if (t < now - 3600_000) nextFree.delete(k); if (scheduled.size > 5000) scheduled.clear(); }, 600_000);

/** When this email should arrive: now, or a few minutes after the last one to any of its recipients. */
async function slotFor(email: any): Promise<number | null> {
  const c = await spacing();
  const urgent = String(email?.headers?.["X-PSA-Urgent"] ?? email?.headers?.["x-psa-urgent"] ?? "") === "1";
  if (email?.headers) { delete email.headers["X-PSA-Urgent"]; delete email.headers["x-psa-urgent"]; if (!Object.keys(email.headers).length) delete email.headers; }
  const addrs = [...list(email.to), ...list(email.cc), ...list(email.bcc)].map(addrOf).filter((a) => !c.staff.has(a));
  if (!c.gap || !addrs.length) return null;
  const now = Date.now();
  const gap = c.gap * 60_000;
  if (urgent || email.scheduled_at) {
    for (const a of addrs) nextFree.set(a, Math.max(nextFree.get(a) || 0, now + gap));
    return null;
  }
  let t = Math.max(now, ...addrs.map((a) => nextFree.get(a) || 0));
  t = Math.min(t, now + c.max * 60_000);
  for (const a of addrs) nextFree.set(a, t + gap);
  return t - now > 20_000 ? t : null;   // only worth scheduling if it's more than a moment away
}

const tell = (payload: any) => invokeJson("emailSuppression", service, { ...payload, token }).catch(() => {});

/** Take bounced addresses off one email. Returns the cleaned email, or null if nobody is left to send to. */
function clean(email: any, blocked: Map<string, any>, skipped: string[]) {
  const keep = (v: any) => {
    const kept = list(v).filter((a) => { if (blocked.has(addrOf(a))) { skipped.push(addrOf(a)); return false; } return true; });
    return Array.isArray(v) ? kept : kept.join(", ");
  };
  const to = keep(email.to);
  if (!list(to).length) return null;
  return { ...email, to, ...(email.cc ? { cc: keep(email.cc) } : {}), ...(email.bcc ? { bcc: keep(email.bcc) } : {}) };
}

// ── Making every email look like a proper one to spam filters ────────────
// Customers can't reach the staff host (it's behind Cloudflare Access), so pictures stored there
// are pointed at the public portal instead; the HTML gets a full document wrapper; and a plain-text
// copy is added, since HTML-only mail scores worse with Gmail and Outlook.
const trimSlash = (v: string) => v.trim().replace(/\/$/, "");
function hosts() {
  const staff = trimSlash(Deno.env.get("APP_URL") || "");
  const firstPublic = (Deno.env.get("PUBLIC_HOSTS") || "").split(",").map((x) => x.trim()).filter(Boolean)[0];
  const pub = trimSlash(Deno.env.get("PUBLIC_APP_URL") || "") || (firstPublic ? `https://${firstPublic}` : "");
  return { staff, pub };
}
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©" };
export function htmlToText(html: string): string {
  let t = String(html || "")
    .replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<div[^>]*display\s*:\s*none[^>]*>[\s\S]*?<\/div>/gi, "")       // hidden preview text
    .replace(/<img[^>]*\bwidth="1"[^>]*>/gi, "")                                     // tracking pixel
    .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
      const label = inner.replace(/<[^>]+>/g, "").trim();
      const url = href.replace(/&amp;/g, "&");
      if (/^(mailto:|tel:)/i.test(url)) return label || url.replace(/^(mailto:|tel:)/i, "");
      if (!label) return "";
      return label === url ? url : `${label} (${url})`;
    })
    .replace(/<img[^>]*>/gi, (m) => {                                                 // pictures: their alt text, but not small icons
      const alt = m.match(/\balt="([^"]*)"/i)?.[1] || "";
      const w = Number(m.match(/\bwidth="(\d+)"/i)?.[1] || 0);
      return alt && (!w || w >= 40) ? `[${alt}]` : "";
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n - ")
    .replace(/<\/(p|div|h[1-6]|tr|table|ul|ol|blockquote)>/gi, "\n\n")
    .replace(/<\/td>/gi, "  ")
    .replace(/<hr[^>]*>/gi, "\n----\n")
    .replace(/<[^>]+>/g, "");
  t = t.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENT[e.toLowerCase()] ?? m;
  });
  return t.split("\n").map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function polish(email: any) {
  if (!email || typeof email.html !== "string" || !email.html) return email;
  let html = email.html;
  const { staff, pub } = hosts();
  if (staff && pub && staff !== pub) {
    html = html.split(`${staff}/files/public/`).join(`${pub}/files/public/`);
    // Customer pages (portal, quotes, ticket status) only open on the public host.
    for (const page of ["portal", "view-quote", "ticket-status", "it-health-check", "cyber-essentials-check"]) {
      html = html.split(`${staff}/${page}`).join(`${pub}/${page}`);
    }
  }
  if (!/<html[\s>]/i.test(html)) {
    const title = String(email.subject || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
    html = `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>`
      + `<body style="margin:0;padding:16px;background:#ffffff;font-family:'Segoe UI',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2937">${html}</body></html>`;
  }
  const out = { ...email, html };
  if (!email.text) out.text = htmlToText(html);
  return out;
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = String(init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "POST" || !RESEND.test(url)) return realFetch(input as any, init);

  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  let text: string;
  try { text = typeof init?.body === "string" ? init.body : input instanceof Request ? await input.clone().text() : ""; } catch { text = ""; }
  let payload: any;
  try { payload = JSON.parse(text); } catch { return realFetch(input as any, init); }
  if (headers.get("x-psa-ignore-bounce") === "1") {
    headers.delete("x-psa-ignore-bounce");
    const polished = Array.isArray(payload) ? payload.map(polish) : polish(payload);
    return realFetch(url, { ...init, method: "POST", headers, body: JSON.stringify(polished) });
  }

  const batch = Array.isArray(payload);
  const emails: any[] = (batch ? payload : [payload]).map(polish);
  const all = [...new Set(emails.flatMap((e) => [...list(e.to), ...list(e.cc), ...list(e.bcc)].map(addrOf)))];
  const blocked = await blockedOf(all);
  const skipped: string[] = [];
  let send = emails;
  if (blocked.size) {
    send = emails.map((e) => clean(e, blocked, skipped)).filter(Boolean);
    const subject = emails[0]?.subject || "";
    log.info(`email guard: skipped ${[...new Set(skipped)].join(", ")} (bounced before) on "${String(subject).slice(0, 80)}"`);
    tell({ action: "skipped", emails: [...new Set(skipped)], subject });
    if (!send.length) {
      const a = [...new Set(skipped)];
      const why = blocked.get(a[0])?.reason;
      const message = `Not sent: ${a.join(", ")} bounced before${why ? ` (${String(why).slice(0, 140)})` : ""}. Update the client's email address, or clear the bounce on the client, then send again.`;
      return new Response(JSON.stringify({ statusCode: 422, name: "recipient_bounced", message }), { status: 422, headers: { "content-type": "application/json" } });
    }
  }

  let when: number | null = null;
  if (!batch) {
    when = await slotFor(send[0]);
    if (when) {
      send[0].scheduled_at = new Date(when).toISOString();
      log.info(`email guard: "${String(send[0].subject || "").slice(0, 60)}" to ${list(send[0].to).map(addrOf).join(", ")} held until ${send[0].scheduled_at} (another email went to them just now)`);
    }
  }
  const body = JSON.stringify(batch ? send : send[0]);
  const res = await realFetch(url, { ...init, method: "POST", headers, body });
  if (when && res.ok) {
    const j = await res.clone().json().catch(() => ({}));
    if (j?.id) scheduled.set(j.id, new Date(when).toISOString());
  }

  // Resend refused the address itself: put it on the list so we don't keep trying.
  if (res.status === 422 && !batch) {
    const j = await res.clone().json().catch(() => ({}));
    const to = list(send[0].to).map(addrOf);
    if (to.length === 1 && /invalid.*(`to`|to field|email address)|not a valid email/i.test(String(j?.message || ""))) {
      tell({ action: "record", email: to[0], kind: "invalid", reason: `Resend rejected the address: ${String(j.message).slice(0, 200)}`, subject: send[0].subject });
    }
  }
  return res;
}) as typeof fetch;
