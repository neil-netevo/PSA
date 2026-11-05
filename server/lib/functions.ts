// Runs the app's Base44 backend functions (base44/functions/*/entry.ts) inside this process.
// Each function gets a Request with the same headers Base44 sends, so the official
// @base44/sdk createClientFromRequest() inside it talks back to this server.

import { config, log } from "./config.ts";
import { signServiceToken, type Caller } from "./auth.ts";
import { HttpError } from "./util.ts";

type Handler = (req: Request) => Response | Promise<Response>;
const handlers = new Map<string, Handler>();
const failed = new Map<string, string>();
let registering: Handler | null = null;

(globalThis as any).__b44register = (_url: string, h: Handler | { handler?: Handler; fetch?: Handler }, h2?: Handler) => {
  // Deno.serve(handler) | Deno.serve(options, handler) | Deno.serve({ handler })
  const fn = typeof h === "function" ? h : typeof h2 === "function" ? h2 : (h as any)?.handler ?? (h as any)?.fetch;
  registering = fn ?? null;
  return { finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {}, addr: { hostname: "127.0.0.1", port: 0 } };
};

export async function loadFunctions() {
  const dir = config.functionsDir;
  const names: string[] = [];
  try {
    for await (const e of Deno.readDir(dir)) if (e.isDirectory) names.push(e.name);
  } catch {
    log.warn(`no built functions in ${dir}; run: deno task build-functions`);
    return;
  }
  names.sort();
  for (const name of names) {
    registering = null;
    try {
      const mod = await import(`file://${dir}/${name}/entry.ts`);
      const h = registering ?? (typeof mod.default === "function" ? mod.default : mod.default?.fetch);
      if (!h) throw new Error("no handler (expected Deno.serve or export default)");
      handlers.set(name, h);
    } catch (e) {
      failed.set(name, (e as Error).message);
      log.error(`function ${name} failed to load: ${(e as Error).message}`);
    }
  }
  log.info(`loaded ${handlers.size} backend functions${failed.size ? `, ${failed.size} failed` : ""}`);
}

export function functionNames() { return [...handlers.keys()]; }
export function functionFailures() { return Object.fromEntries(failed); }

const internalUrl = () => `http://127.0.0.1:${config.port}`;

export type InvokeOptions = {
  method?: string;
  body?: BodyInit | null;
  contentType?: string | null;
  search?: string;
  headers?: Headers;            // original request headers to pass through (webhooks)
  origin?: string | null;
};

/** Call a function as the given caller. Returns the function's own Response. */
export async function invoke(name: string, caller: Caller, o: InvokeOptions = {}): Promise<Response> {
  const h = handlers.get(name);
  if (!h) {
    if (failed.has(name)) throw new HttpError(500, `Function ${name} failed to load: ${failed.get(name)}`);
    throw new HttpError(404, `Function ${name} not found`, "function_not_found");
  }
  const headers = new Headers();
  // Pass through what webhooks and functions look at (signatures, origin, content type).
  o.headers?.forEach((v, k) => {
    const lk = k.toLowerCase();
    if (["authorization", "on-behalf-of", "host", "content-length", "connection", "cookie"].includes(lk)) return;
    if (lk.startsWith("base44-")) return;
    headers.set(k, v);
  });
  if (o.contentType) headers.set("content-type", o.contentType);
  headers.set("Base44-App-Id", config.appId);
  headers.set("Base44-Api-Url", internalUrl());
  headers.set("Base44-Service-Authorization", `Bearer ${await signServiceToken(caller.user?.id)}`);
  if (caller.token) headers.set("Authorization", `Bearer ${caller.token}`);
  if (!headers.get("origin")) headers.set("origin", o.origin || config.appUrl);

  const method = (o.method ?? "POST").toUpperCase();
  const req = new Request(`${config.appUrl}/functions/${name}${o.search ?? ""}`, {
    method,
    headers,
    body: method === "GET" || method === "HEAD" ? undefined : (o.body ?? "{}"),
  });
  const t0 = performance.now();
  try {
    const res = await h(req);
    const line = `fn ${name} ${res.status} ${Math.round(performance.now() - t0)}ms${caller.user ? ` (${caller.user.email})` : ""}`;
    if (res.status >= 400) {
      // Log why it failed (functions usually return {error: "..."}), without consuming the response.
      const why = await res.clone().text().catch(() => "");
      log.warn(`${line}: ${why.slice(0, 500)}`);
    } else {
      log.info(line);
    }
    return res;
  } catch (e) {
    log.error(`fn ${name} threw after ${Math.round(performance.now() - t0)}ms:`, e);
    return Response.json({ error: (e as Error)?.message ?? String(e) }, { status: 500 });
  }
}

/** Convenience for the scheduler, triggers and the AI agent: JSON in, parsed body out. */
export async function invokeJson(name: string, caller: Caller, payload: unknown): Promise<{ status: number; body: any }> {
  const res = await invoke(name, caller, { body: JSON.stringify(payload ?? {}), contentType: "application/json" });
  const text = await res.text();
  let body: any = text;
  try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: res.status, body };
}
