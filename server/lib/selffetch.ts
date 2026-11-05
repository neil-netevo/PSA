// Backend functions download our own uploads by their full URL (logos for PDFs, invoice
// PDFs and attachments for emails), e.g. https://psa.netevo.co.uk/files/public/....
// From inside the container that name may not resolve (the Sky Hub won't hand out the
// LAN address) and would loop out through Caddy anyway, so fetch those straight from
// this server. Only /files/ URLs on APP_URL / PUBLIC_APP_URL are rewritten.

import { config } from "./config.ts";

const own = [config.appUrl, Deno.env.get("PUBLIC_APP_URL") ?? ""]
  .map((u) => u.replace(/\/$/, ""))
  .filter((u) => /^https?:\/\//.test(u));
const local = `http://127.0.0.1:${config.port}`;
const realFetch = globalThis.fetch;

function rewrite(url: string): string | null {
  for (const base of own) {
    if (url.startsWith(base + "/files/")) return local + url.slice(base.length);
  }
  return null;
}

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const to = rewrite(url);
  if (to) {
    if (typeof input === "string" || input instanceof URL) return realFetch(to, init);
    return realFetch(new Request(to, input), init);
  }
  return realFetch(input as any, init);
}) as typeof fetch;
