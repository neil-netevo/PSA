// Phone and desktop notifications (Web Push), so PSA alerts arrive with the app closed.
//
//  - Each phone/browser that turns notifications on (Settings → My Profile → Phone notifications)
//    is saved in push_subscriptions, with which kinds of alert it wants.
//  - When a Notification record is created for a user, or a call comes in (CLIQueue), the matching
//    devices get a push with up to two action buttons (e.g. "Open client" / "New ticket").
//  - "Mark read" works straight from the notification through a signed, short-lived action token.
//
// The signing keys (VAPID) are made on first use and kept in server_kv. Set VAPID_PUBLIC_KEY and
// VAPID_PRIVATE_KEY in .env to supply your own; changing them means every device signs up again.

import webpush from "web-push";
import { jwtVerify, SignJWT } from "jose";
import { sql } from "./db.ts";
import { config, log } from "./config.ts";
import { emitChange, onChange, type ChangeEvent } from "./events.ts";
import { HttpError, json, readBody } from "./util.ts";
import { requireUser, type Caller } from "./auth.ts";

const STAFF = new Set(["admin", "manager", "technician", "billing", "sales"]);
const actKey = new TextEncoder().encode(`push-action:${config.jwtSecret}`);

export type Prefs = { calls: boolean; messages: boolean; travel: boolean; other: boolean };
const DEFAULT_PREFS: Prefs = { calls: true, messages: true, travel: true, other: true };

// ---------------------------------------------------------------- keys

let vapid: { publicKey: string; privateKey: string } | null = null;

async function keys() {
  if (vapid) return vapid;
  const pub = Deno.env.get("VAPID_PUBLIC_KEY")?.trim(), priv = Deno.env.get("VAPID_PRIVATE_KEY")?.trim();
  if (pub && priv) return (vapid = { publicKey: pub, privateKey: priv });
  const [row] = await sql`select v from server_kv where k = 'vapid'`;
  if (row) return (vapid = row.v);
  const made = webpush.generateVAPIDKeys();
  await sql`insert into server_kv (k, v) values ('vapid', ${sql.json(made)}) on conflict (k) do nothing`;
  const [again] = await sql`select v from server_kv where k = 'vapid'`;
  log.info("push: made new signing keys");
  return (vapid = again.v);
}

// ---------------------------------------------------------------- sending

export type PushMessage = {
  title: string;
  body?: string;
  url?: string;                                   // opened when the notification itself is tapped
  tag?: string;                                   // same tag replaces the earlier notification
  kind: keyof Prefs;
  actions?: { action: string; title: string; url?: string }[];   // url, or action "read"
  requireInteraction?: boolean;
  notification_id?: string;                       // for "Mark read"
};

// Who to contact about these pushes (the push services require an email or https address).
function vapidSubject() {
  const mail = config.adminEmail || Deno.env.get("RESEND_FROM_EMAIL") || "";
  if (/@/.test(mail)) return `mailto:${mail}`;
  if (config.appUrl.startsWith("https://")) return config.appUrl;
  return "mailto:psa@netevo.co.uk";
}

async function sendTo(sub: any, msg: PushMessage, userId: string) {
  const k = await keys();
  const payload: any = {
    title: msg.title, body: msg.body || "", url: msg.url || "/", tag: msg.tag,
    requireInteraction: !!msg.requireInteraction, actions: msg.actions || [], kind: msg.kind,
  };
  if (msg.notification_id) {
    payload.act = await new SignJWT({ typ: "push-act", nid: msg.notification_id, uid: userId })
      .setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(actKey);
  }
  let details;
  try {
    details = webpush.generateRequestDetails(
      { endpoint: sub.endpoint, keys: sub.keys },
      JSON.stringify(payload),
      {
        vapidDetails: { subject: vapidSubject(), publicKey: k.publicKey, privateKey: k.privateKey },
        TTL: msg.kind === "calls" ? 60 : 24 * 3600,
        urgency: msg.kind === "calls" || msg.kind === "travel" ? "high" : "normal",
      },
    );
  } catch (e) {
    await sql`update push_subscriptions set fail_count = fail_count + 1, last_error = ${(e as Error).message} where endpoint = ${sub.endpoint}`;
    log.warn("push: couldn't prepare a notification:", (e as Error).message);
    return { ok: false, error: (e as Error).message };
  }
  try {
    const r = await fetch(details.endpoint, { method: details.method, headers: details.headers, body: details.body, signal: AbortSignal.timeout(15000) });
    if (r.status === 404 || r.status === 410) {
      // The phone unsubscribed or the browser was reset: forget it.
      await sql`delete from push_subscriptions where endpoint = ${sub.endpoint}`;
      return { ok: false, error: "device no longer subscribed (removed)" };
    }
    if (!r.ok) {
      const text = (await r.text().catch(() => "")).slice(0, 200);
      await sql`update push_subscriptions set fail_count = fail_count + 1, last_error = ${`${r.status} ${text}`} where endpoint = ${sub.endpoint}`;
      return { ok: false, error: `${r.status} ${text}` };
    }
    await sql`update push_subscriptions set last_ok = now(), fail_count = 0, last_error = null where endpoint = ${sub.endpoint}`;
    return { ok: true };
  } catch (e) {
    await sql`update push_subscriptions set fail_count = fail_count + 1, last_error = ${(e as Error).message} where endpoint = ${sub.endpoint}`;
    return { ok: false, error: (e as Error).message };
  }
}

/** Push to every device of these users that wants this kind of alert. */
export async function pushToUsers(userIds: string[], msg: PushMessage, opts: { ignorePrefs?: boolean } = {}) {
  if (!userIds.length) return [];
  const subs = await sql`select * from push_subscriptions where user_id = any(${userIds})`;
  const out = [];
  for (const s of subs) {
    const prefs: Prefs = { ...DEFAULT_PREFS, ...(s.prefs || {}) };
    if (!opts.ignorePrefs && !prefs[msg.kind]) continue;
    out.push({ device: s.device, ...(await sendTo(s, msg, s.user_id)) });
  }
  return out;
}

// ---------------------------------------------------------------- what triggers a push

const normPhone = (n: any) => {
  let d = String(n || "").replace(/\D/g, "");
  if (d.startsWith("44") && d.length >= 12) d = "0" + d.slice(2);
  return d;
};
const fmtPhone = (raw: string) => {
  const n = normPhone(raw);
  return n.length === 11 && n.startsWith("0") ? `${n.slice(0, 5)} ${n.slice(5, 8)} ${n.slice(8)}` : raw;
};
const clientName = (c: any) => c.company_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || "Client";
const OPEN = (s: string) => !["Closed", "Resolved", "Cancelled", "Complete", "Completed"].includes(s);
const MESSAGE_TYPES = new Set(["inbound_sms", "client_chat", "inbound_email", "sms_failed"]);

async function onNotification(e: ChangeEvent) {
  const n = e.data || {};
  if (!n.user_email || n.is_read) return;
  const [u] = await sql`select id from users where lower(email) = ${String(n.user_email).toLowerCase()} and not disabled`;
  if (!u) return;
  const url = n.link || "/notifications";
  const actions: PushMessage["actions"] = [{ action: "open", title: "Open", url }, { action: "read", title: "Mark read" }];
  // A text with no ticket: offer to start one for that client.
  const clientLink = /^\/clients\/([^/?#]+)/.exec(url);
  if (MESSAGE_TYPES.has(n.type) && clientLink) {
    actions.splice(1, 0, { action: "ticket", title: "New ticket", url: `/tickets?new_ticket=1&client_id=${clientLink[1]}` });
    actions.length = 2;
  }
  await pushToUsers([u.id], {
    kind: MESSAGE_TYPES.has(n.type) ? "messages" : n.type === "travel" ? "travel" : "other",
    // "Running late" and "Tight schedule" stay on screen until dealt with.
    requireInteraction: n.type === "travel" && /^(Running late|Tight schedule)/.test(String(n.title || "")),
    title: n.title || "Netevo PSA",
    body: n.message || "",
    url,
    tag: `n:${n.link || e.id}`,
    actions,
    notification_id: e.id,
  });
}

async function onCall(e: ChangeEvent) {
  const from = e.data?.from;
  if (!from) return;
  const norm = normPhone(from);
  const staff = (await sql`select id, role from users where not disabled`).filter((u: any) => STAFF.has(u.role)).map((u: any) => u.id);
  if (!staff.length) return;
  // Who is it? (same matching as the in-app caller pop-up)
  const clients = await sql`select id, data from records where entity = 'Client'`;
  const hit = norm.length >= 6 ? clients.find((r: any) => ["phone", "mobile", "home_phone", "caller_id"].some((f) => r.data?.[f] && normPhone(r.data[f]) === norm)) : null;
  if (hit) {
    const c = { ...hit.data, id: hit.id };
    const tickets = (await sql`select id, data from records where entity = 'Ticket' and data->>'client_id' = ${c.id}`)
      .filter((t: any) => OPEN(t.data?.status));
    const list = tickets.slice(0, 3).map((t: any) => `#${t.data.ticket_number}${t.data.title ? ` ${String(t.data.title).slice(0, 30)}` : ""}`).join(", ");
    await pushToUsers(staff, {
      kind: "calls", requireInteraction: true, tag: `call:${norm}`,
      title: `📞 ${clientName(c)}`,
      body: `${fmtPhone(from)} is calling. ${tickets.length ? `${tickets.length} open ticket${tickets.length > 1 ? "s" : ""}: ${list}` : "No open tickets."}`,
      url: `/clients/${c.id}`,
      actions: [
        tickets.length === 1
          ? { action: "ticket", title: `Ticket #${tickets[0].data.ticket_number}`, url: `/tickets/${tickets[0].id}` }
          : { action: "client", title: "Open client", url: `/clients/${c.id}` },
        { action: "new", title: "New ticket", url: `/tickets?new_ticket=1&client_id=${c.id}` },
      ],
    });
  } else {
    await pushToUsers(staff, {
      kind: "calls", requireInteraction: true, tag: `call:${norm}`,
      title: `📞 ${fmtPhone(from)}`,
      body: "Incoming call from a number that isn't on any client.",
      url: `/clients?new=true&phone=${encodeURIComponent(from)}`,
      actions: [
        { action: "client", title: "New client", url: `/clients?new=true&phone=${encodeURIComponent(from)}` },
        { action: "new", title: "New ticket", url: `/tickets?new_ticket=1&phone=${encodeURIComponent(from)}` },
      ],
    });
  }
}

export function startPush() {
  onChange((e) => {
    if (e.type !== "create") return;
    if (e.entity === "Notification") return onNotification(e).catch((err) => log.warn("push (notification) failed:", err.message));
    if (e.entity === "CLIQueue") return onCall(e).catch((err) => log.warn("push (call) failed:", err.message));
  });
}

// ---------------------------------------------------------------- /api/push/*

export async function pushApi(req: Request, path: string, c: Caller): Promise<Response> {
  const op = path.slice("/api/push/".length);

  // From the notification's "Mark read" button: authorised by the signed token, not a login.
  if (op === "action" && req.method === "POST") {
    const body = await readBody(req);
    let p: any;
    try { p = (await jwtVerify(String(body.t || ""), actKey)).payload; } catch { throw new HttpError(401, "Link expired"); }
    if (p.typ !== "push-act" || body.action !== "read") throw new HttpError(400, "Unknown action");
    const [u] = await sql`select email from users where id = ${p.uid}`;
    const res = await sql`update records set data = data || '{"is_read": true}'::jsonb, updated_date = now()
      where entity = 'Notification' and id = ${p.nid} and lower(data->>'user_email') = ${String(u?.email || "").toLowerCase()} returning id, data`;
    // So the bell and lists in any open PSA window update too.
    if (res[0]) emitChange({ type: "update", entity: "Notification", id: res[0].id, data: { ...res[0].data, id: res[0].id }, changed_fields: ["is_read"], user: null });
    return json({ ok: res.length > 0 });
  }

  requireUser(c);
  const uid = c.user.id;

  if (op === "key" && req.method === "GET") return json({ publicKey: (await keys()).publicKey });

  if (op === "subscribe" && req.method === "POST") {
    const b = await readBody(req);
    const s = b.subscription;
    if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) throw new HttpError(400, "Not a push subscription");
    if (!/^https:\/\//.test(s.endpoint)) throw new HttpError(400, "Bad endpoint");
    const prefs = { ...DEFAULT_PREFS, ...(b.prefs || {}) };
    await sql`insert into push_subscriptions (endpoint, user_id, keys, device, prefs)
      values (${s.endpoint}, ${uid}, ${sql.json(s.keys)}, ${String(b.device || "").slice(0, 80)}, ${sql.json(prefs)})
      on conflict (endpoint) do update set user_id = excluded.user_id, keys = excluded.keys, device = excluded.device,
        prefs = excluded.prefs, fail_count = 0, last_error = null`;
    return json({ ok: true });
  }

  if (op === "prefs" && req.method === "POST") {
    const b = await readBody(req);
    const prefs = { ...DEFAULT_PREFS, ...(b.prefs || {}) };
    await sql`update push_subscriptions set prefs = ${sql.json(prefs)} where endpoint = ${String(b.endpoint || "")} and user_id = ${uid}`;
    return json({ ok: true });
  }

  if (op === "unsubscribe" && req.method === "POST") {
    const b = await readBody(req);
    await sql`delete from push_subscriptions where endpoint = ${String(b.endpoint || "")} and user_id = ${uid}`;
    return json({ ok: true });
  }

  if (op === "devices" && req.method === "GET") {
    const rows = await sql`select endpoint, device, prefs, created_date, last_ok, last_error from push_subscriptions where user_id = ${uid} order by created_date`;
    return json(rows.map((r: any) => ({ ...r, prefs: { ...DEFAULT_PREFS, ...(r.prefs || {}) } })));
  }

  if (op === "test" && req.method === "POST") {
    const results = await pushToUsers([uid], {
      kind: "other", title: "Test from Netevo PSA", body: "Phone notifications are working. Tap a button to try it.",
      url: "/notifications", tag: "test",
      actions: [{ action: "open", title: "Open PSA", url: "/" }, { action: "tickets", title: "Tickets", url: "/tickets" }],
    }, { ignorePrefs: true });
    return json({ ok: results.some((r) => r.ok), results });
  }

  throw new HttpError(404, "Not found");
}
