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

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = String(init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "POST" || !RESEND.test(url)) return realFetch(input as any, init);

  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  if (headers.get("x-psa-ignore-bounce") === "1") { headers.delete("x-psa-ignore-bounce"); return realFetch(input as any, { ...init, headers }); }
  let text: string;
  try { text = typeof init?.body === "string" ? init.body : input instanceof Request ? await input.clone().text() : ""; } catch { text = ""; }
  let payload: any;
  try { payload = JSON.parse(text); } catch { return realFetch(input as any, init); }

  const batch = Array.isArray(payload);
  const emails: any[] = batch ? payload : [payload];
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
