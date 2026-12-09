// ClickIT Support / Netevo PSA: self-hosted server that speaks the Base44 API, so the app's
// React front end and its backend functions run unchanged on our own hardware.

import { config, log } from "./lib/config.ts";
import { migrate, sql } from "./lib/db.ts";
import {
  bootstrapAdmin, changePassword, createUser, getCaller, login, makePasswordToken, requireUser, userToPublic, usePasswordToken,
  type Caller,
} from "./lib/auth.ts";
import * as E from "./lib/entities.ts";
import { functionFailures, functionNames, invoke, loadFunctions } from "./lib/functions.ts";
import { ensureRebrand } from "./lib/rebrand.ts";
import { loadWorkflows, startScheduler, startTriggers, workflowStatus } from "./lib/workflows.ts";
import { handleSocket } from "./lib/realtime.ts";
import { serveFile, signedUrl, uploadPrivate, uploadPublic } from "./lib/files.ts";
import { invokeLLM, transcribe } from "./lib/llm.ts";
import { sendEmail, sendInvite, sendReset } from "./lib/email.ts";
import * as A from "./lib/agents.ts";
import { errorResponse, HttpError, json, readBody } from "./lib/util.ts";
import "./lib/selffetch.ts";
import "./lib/emailguard.ts";
import { pushApi, startPush } from "./lib/push.ts";
import { renameTicketType } from "./lib/tickettypes.ts";
import { carddav, isCardDav } from "./lib/carddav.ts";

await migrate();
await E.loadEntities();
await A.loadAgents();
await bootstrapAdmin();
await ensureRebrand();

const LOGIN_HTML = (await Deno.readTextFile(new URL("./public/login.html", import.meta.url)))
  .replaceAll("__APP_ID__", JSON.stringify(config.appId))
  .replaceAll("__APP_NAME__", config.appName.replace(/[<>&"]/g, ""));

const clientIp = (req: Request, info: Deno.ServeHandlerInfo) =>
  req.headers.get("x-forwarded-for")?.split(",")[0].trim() || (info.remoteAddr as Deno.NetAddr).hostname;

// ------------------------------------------------------------------ /api/apps/:appId/...

async function appApi(req: Request, url: URL, parts: string[], info: Deno.ServeHandlerInfo): Promise<Response> {
  const m = req.method;
  const c: Caller = await getCaller(req);
  const [area, ...rest] = parts;
  const qp = url.searchParams;

  if (area === "entities") {
    const [entity, a, b] = rest;
    if (!entity) throw new HttpError(404, "Not found");
    if (entity === "User" && a === "me") {
      requireUser(c);
      if (m === "GET") return json(c.user);
      if (m === "PUT" || m === "PATCH") return json(await E.updateMe(c, await readBody(req)));
    }
    const q = qp.get("q") ? JSON.parse(qp.get("q")!) : undefined;
    if (!a) {
      if (m === "GET") return json(await E.list(c, entity, { q, sort: qp.get("sort") ?? undefined, limit: Number(qp.get("limit")) || undefined, skip: Number(qp.get("skip")) || 0, fields: qp.get("fields") ?? undefined }));
      if (m === "POST") return json(await E.create(c, entity, await readBody(req)));
      if (m === "DELETE") return json(await E.deleteMany(c, entity, await readBody(req)));
    }
    if (a === "v2" && b === "list" && m === "GET") {
      return json(await E.page(c, entity, { q, sort: qp.get("sort") ?? undefined, limit: Number(qp.get("limit")) || undefined, fields: qp.get("fields") ?? undefined, cursor: qp.get("cursor") ?? undefined, distinct: qp.get("distinct") ?? undefined }));
    }
    if (a === "count" && m === "GET") return json(await E.count(c, entity, q));
    if (a === "bulk" && m === "POST") return json(await E.bulkCreate(c, entity, await readBody(req)));
    if (a === "bulk" && m === "PUT") return json(await E.bulkUpdate(c, entity, await readBody(req)));
    if (a === "update-many" && m === "PATCH") { const body = await readBody(req); return json(await E.updateMany(c, entity, body.query, body.data)); }
    if (a === "upsert" && m === "POST") {
      const body = await readBody(req);
      const key: string = body.key;
      const res = [];
      for (const r of body.records ?? []) {
        const [hit] = await E.list(c, entity, { q: { [key]: r[key] }, limit: 1 });
        res.push(hit ? await E.update(c, entity, hit.id, r) : await E.create(c, entity, r));
      }
      return json(res);
    }
    if (a === "aggregate" || a === "import") throw new HttpError(501, `${a} is not supported on this server`);
    if (a && !b) {
      if (m === "GET") return json(await E.getOne(c, entity, a));
      if (m === "PUT" || m === "PATCH") return json(await E.update(c, entity, a, await readBody(req)));
      if (m === "DELETE") return json(await E.remove(c, entity, a));
    }
    throw new HttpError(404, "Not found");
  }

  if (area === "functions" && rest[0]) {
    const body = m === "GET" || m === "HEAD" ? null : new Uint8Array(await req.arrayBuffer());
    return await invoke(rest[0], c, { method: m, body, contentType: req.headers.get("content-type"), search: url.search, headers: req.headers, origin: req.headers.get("origin") ?? req.headers.get("x-origin-url") });
  }

  if (area === "integration-endpoints") {
    const name = rest[0] === "Core" ? rest[1] : rest.at(-1);
    if (!c.user && !c.service) throw new HttpError(401, "Authentication required", "auth_required");
    const body = await readBody(req);
    const get = (k: string) => (body instanceof FormData ? body.get(k) : body?.[k]);
    switch (name) {
      case "SendEmail": return json(await sendEmail({ to: get("to"), subject: get("subject"), body: get("body"), from_name: get("from_name") }));
      case "UploadFile": return json(await uploadPublic(get("file") as File));
      case "UploadPrivateFile": return json(await uploadPrivate(get("file") as File));
      case "CreateFileSignedUrl": return json(await signedUrl(get("file_uri"), get("expires_in")));
      case "InvokeLLM": return json(await invokeLLM(body));
      case "TranscribeAudio": return json({ text: await transcribe(get("audio_url") ?? get("file_url")) });
      case "GenerateImage": throw new HttpError(501, "Image generation is not available on this server");
      case "ExtractDataFromUploadedFile": {
        const res = await invokeLLM({ prompt: "Extract the data from this file and return it in the requested structure.", file_urls: [get("file_url")], response_json_schema: get("json_schema") });
        return json({ status: "success", output: res });
      }
      default: throw new HttpError(501, `Integration ${rest.join("/")} is not available on this server`);
    }
  }

  if (area === "auth") {
    const [action] = rest;
    const body = m === "POST" ? await readBody(req) : {};
    if (action === "login") return json(await login(body.email, body.password, clientIp(req, info)));
    if (action === "change-password") {
      requireUser(c);
      return json(await changePassword(c.user.id, body.current_password, body.new_password));
    }
    if (action === "reset-password-request") {
      const [u] = await sql`select * from users where lower(email) = ${String(body.email ?? "").toLowerCase()} and not disabled`;
      if (u) {
        const t = await makePasswordToken(u.id, "reset");
        await sendReset(u.email, t).catch((e) => log.warn(`reset email failed: ${e.message}; link: ${config.appUrl}/login?reset=${t}`));
      }
      return json({ success: true }); // same answer either way
    }
    if (action === "reset-password") { await usePasswordToken(body.reset_token, body.new_password); return json({ success: true }); }
    if (action === "register") throw new HttpError(403, "Self sign-up is disabled. Ask an administrator to invite you.");
    throw new HttpError(404, "Not found");
  }

  if ((area === "users" && rest[0] === "invite-user") || (area === "runtime" && rest[0] === "users" && rest[1] === "invite-user")) {
    requireUser(c);
    if (c.user.role !== "admin") throw new HttpError(403, "Only admins can invite users");
    const body = await readBody(req);
    const row = await createUser(String(body.user_email ?? ""), body.role ?? "user");
    const t = await makePasswordToken(row.id, "invite");
    const link = `${config.appUrl}/login?invite=${t}`;
    let emailed = true;
    await sendInvite(row.email, t).catch((e) => { emailed = false; log.warn(`invite email failed: ${e.message}; link: ${link}`); });
    return json({ success: true, user: userToPublic(row), emailed, ...(emailed ? {} : { invite_link: link }) });
  }

  if (area === "agents" && rest[0] === "conversations") {
    const [, x, y, z] = rest;
    if (!x && m === "GET") return json(await A.listConversations(c, qp));
    if (!x && m === "POST") return json(await A.createConversation(c, await readBody(req)));
    if (x === "v2" && z === "messages" && m === "POST") return json(await A.addMessage(c, y, await readBody(req)));
    if (x && !y && m === "GET") return json(await A.getConversation(c, x));
    if (x && !y && (m === "PUT" || m === "PATCH")) return json(await A.updateConversation(c, x, await readBody(req)));
    if (x && y === "messages" && m === "POST") return json(await A.addMessage(c, x, await readBody(req)));
  }

  if (area === "analytics" || area === "app-logs") return m === "GET" ? json([]) : new Response(null, { status: 204 });

  throw new HttpError(404, `Not supported: ${m} /api/apps/${config.appId}/${parts.join("/")}`);
}

// ------------------------------------------------------------------ top level

async function adminStatus(req: Request) {
  const c = await getCaller(req);
  requireUser(c);
  if (c.user.role !== "admin") throw new HttpError(403, "Admins only");
  const [{ n }] = await sql`select count(*)::int as n from records`;
  return json({ records: n, entities: E.entities.size, functions: functionNames().length, function_failures: functionFailures(), workflows: await workflowStatus() });
}

async function serveStatic(url: URL): Promise<Response> {
  let p = decodeURIComponent(url.pathname);
  if (p.includes("..")) return new Response("Not found", { status: 404 });
  if (p === "/") p = "/index.html";
  const file = `${config.distDir}${p}`;
  try {
    const st = await Deno.stat(file);
    if (st.isFile) {
      const ext = p.split(".").pop()!;
      const types: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", ico: "image/x-icon", json: "application/json", webmanifest: "application/manifest+json", woff2: "font/woff2", woff: "font/woff", txt: "text/plain" };
      return new Response(await Deno.readFile(file), {
        headers: {
          "content-type": types[ext] ?? "application/octet-stream",
          "cache-control": p.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
        },
      });
    }
  } catch { /* fall through to the SPA */ }
  if (/\.[a-z0-9]{2,5}$/i.test(p) && !p.endsWith(".html")) return new Response("Not found", { status: 404 });
  return new Response(await Deno.readFile(`${config.distDir}/index.html`), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}

// Hosts reachable from the internet (e.g. portal.netevo.co.uk through a Cloudflare Tunnel) only
// get the customer pages, their functions, webhooks and public files. Staff screens and the
// data API answer 404 there. Comma-separated, empty = no public host.
const PUBLIC_HOSTS = new Set((Deno.env.get("PUBLIC_HOSTS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
const PUBLIC_FUNCTIONS = new Set((Deno.env.get("PUBLIC_FUNCTIONS") ??
  "clientPortalAuth,getCompanyProfiles,squareWebhook,contractSign,approvePublicQuote,getPublicQuote,getTicketStatus,submitHealthCheck,receiveInboundEmail,receiveSMS,incomingCall,outgoingCall,checkPartsApprovalReply,getBookingByRef,getAgentInstaller,campaignTrack,campaignPreferences,resendEvents,getArticle,dailyBriefing,networkAI,diskRecoveryLogs")
  .split(",").map((s) => s.trim()).filter(Boolean));
const PUBLIC_PAGES = /^\/(portal|ticket-status|view-quote|it-health-check|cyber-essentials-check)(\/|$)/;

function publicHostAllows(path: string): boolean {
  if (PUBLIC_PAGES.test(path) || path.startsWith("/assets/") || path.startsWith("/files/public/")) return true;
  if (isCardDav(path)) return true;   // phone address book (its own login)
  if (/^\/[^/]+\.(png|svg|ico|json|webmanifest|txt)$/.test(path)) return true;
  if (path.startsWith("/api/apps/public/prod/public-settings/")) return true;
  const fm = path.match(/^\/(?:api\/apps\/[^/]+\/)?functions\/([A-Za-z0-9_-]+)\/?$/);
  return !!fm && PUBLIC_FUNCTIONS.has(fm[1]);
}

async function handle(req: Request, info: Deno.ServeHandlerInfo): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (PUBLIC_HOSTS.has(host)) {
    if (path === "/") return new Response(null, { status: 302, headers: { location: "/portal" } });
    if (!publicHostAllows(path)) return new Response("Not found", { status: 404 });
  }
  try {
    if (path.startsWith("/ws-user-apps/socket.io")) return await handleSocket(req);
    if (isCardDav(path)) return await carddav(req, url, req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || (info.remoteAddr as Deno.NetAddr).hostname);
    if (path === "/api/health") { await sql`select 1`; return json({ ok: true }); }
    if (path === "/api/admin/status") return await adminStatus(req);
    if (path.startsWith("/api/apps/public/prod/public-settings/by-id/")) {
      return json({ id: config.appId, name: config.appName, public_settings: { auth_config: { enable_username_password: true } }, requires_auth: true });
    }
    if (path === "/api/apps/auth/logout") {
      const from = url.searchParams.get("from_url") ?? "/";
      return new Response(null, { status: 302, headers: { location: `/login?logged_out=1&from_url=${encodeURIComponent(from)}` } });
    }
    const m = path.match(/^\/api\/apps\/([^/]+)\/(.+)$/);
    if (m) {
      if (m[1] !== config.appId) throw new HttpError(404, `Unknown app ${m[1]}`);
      return await appApi(req, url, m[2].split("/").map(decodeURIComponent), info);
    }
    if (path.startsWith("/api/push/")) return await pushApi(req, path, await getCaller(req));
    if (path === "/api/ticket-types/rename" && req.method === "POST") return json(await renameTicketType(await getCaller(req), await readBody(req)));
    if (path.startsWith("/api/")) throw new HttpError(404, "Not found");
    // Webhooks from Twilio, Resend etc.: Base44's public function URLs.
    const fm = path.match(/^\/functions\/([A-Za-z0-9_-]+)\/?$/);
    if (fm) {
      const body = req.method === "GET" || req.method === "HEAD" ? null : new Uint8Array(await req.arrayBuffer());
      return await invoke(fm[1], await getCaller(req), { method: req.method, body, contentType: req.headers.get("content-type"), search: url.search, headers: req.headers });
    }
    if (path.startsWith("/files/")) return await serveFile(url);
    if (path === "/login") return new Response(LOGIN_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    return await serveStatic(url);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status >= 500) log.error(`${req.method} ${path}:`, e);
    return errorResponse(e);
  }
}

Deno.serve({ port: config.port, hostname: "0.0.0.0", onListen: ({ port }) => log.info(`listening on :${port} as ${config.appUrl}`) }, handle);

// Functions call back into the API, so load them (and start jobs) once we're listening.
await loadFunctions();
await loadWorkflows();
startTriggers();
startPush();
await startScheduler();
log.info("ready");
