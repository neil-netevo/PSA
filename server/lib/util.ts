import { config } from "./config.ts";

/** Parse JSONC (comments + trailing commas) without touching "//" inside strings. */
export function parseJsonc(text: string): any {
  let out = "";
  let i = 0;
  let inStr = false;
  while (i < text.length) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === "\\") { out += text[i + 1] ?? ""; i += 2; continue; }
      if (c === '"') inStr = false;
      i++;
      continue;
    }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
    if (c === "/" && text[i + 1] === "*") { i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++; i += 2; continue; }
    out += c;
    i++;
  }
  out = out.replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(out);
}

/** 24-hex ids, the same shape Base44 uses (Mongo ObjectId style). */
export function newId(): string {
  const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, "0");
  const rnd = crypto.getRandomValues(new Uint8Array(8));
  return ts + Array.from(rnd, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** Format a timestamp the way Base44 does (naive UTC, microseconds) unless DATE_FORMAT=iso. */
export function fmtDate(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date.getTime())) return null;
  const iso = date.toISOString();
  return config.dateFormat === "iso" ? iso : iso.replace("Z", "") + "000";
}

/** Parse a date coming from a client or from Base44 (naive strings are UTC). */
export function parseDate(s: unknown): Date | null {
  if (!s) return null;
  if (s instanceof Date) return s;
  let str = String(s);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(str)) str += "Z";
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(data === undefined ? "null" : JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) {
    return json({ message: e.message, detail: e.message, code: e.code, ...(e.extra ?? {}) }, e.status);
  }
  const msg = e instanceof Error ? e.message : String(e);
  return json({ message: msg, detail: msg }, 500);
}

export async function readBody(req: Request): Promise<any> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const t = await req.text();
    return t ? JSON.parse(t) : {};
  }
  if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
    return await req.formData();
  }
  const t = await req.text();
  if (!t) return {};
  try { return JSON.parse(t); } catch { return t; }
}
