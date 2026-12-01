// Uploaded files: public ones are served at /files/public/..., private ones only via signed URLs.

import { config } from "./config.ts";
import { HttpError, newId } from "./util.ts";
import { hmac } from "./sign.ts";

const safeName = (n: string) => (n || "file").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120);

async function save(kind: "public" | "private", file: File): Promise<string> {
  if (!(file instanceof File)) throw new HttpError(400, "No file uploaded (field 'file')");
  if (file.size > 100 * 1024 * 1024) throw new HttpError(413, "File too large (max 100 MB)");
  const id = newId();
  const dir = `${config.dataDir}/uploads/${kind}/${id}`;
  await Deno.mkdir(dir, { recursive: true });
  const name = safeName(file.name);
  await Deno.writeFile(`${dir}/${name}`, new Uint8Array(await file.arrayBuffer()));
  return `${kind}/${id}/${name}`;
}

export async function uploadPublic(file: File) {
  const rel = await save("public", file);
  return { file_url: `${config.appUrl}/files/${rel}` };
}

export async function uploadPrivate(file: File) {
  const rel = await save("private", file);
  return { file_uri: rel };
}

export async function signedUrl(fileUri: string, expiresIn = 300) {
  const rel = String(fileUri ?? "").replace(/^\/+/, "");
  if (!rel.startsWith("private/") || rel.includes("..")) throw new HttpError(400, "Invalid file_uri");
  const exp = Math.floor(Date.now() / 1000) + Math.min(Math.max(Number(expiresIn) || 300, 30), 7 * 24 * 3600);
  const sig = await hmac(`${rel}:${exp}`);
  return { signed_url: `${config.appUrl}/files/${rel}?exp=${exp}&sig=${sig}` };
}

const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
  pdf: "application/pdf", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8", log: "text/plain; charset=utf-8", csv: "text/csv", json: "application/json", zip: "application/zip",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", aac: "audio/aac", amr: "audio/amr", mpga: "audio/mpeg", mp4: "video/mp4", webm: "video/webm",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export async function serveFile(url: URL): Promise<Response> {
  const rel = decodeURIComponent(url.pathname.replace(/^\/files\//, ""));
  if (rel.includes("..") || !/^(public|private)\/[A-Za-z0-9]+\/[^/]+$/.test(rel)) return new Response("Not found", { status: 404 });
  if (rel.startsWith("private/")) {
    const exp = Number(url.searchParams.get("exp"));
    const sig = url.searchParams.get("sig") ?? "";
    if (!exp || exp < Date.now() / 1000 || sig !== await hmac(`${rel}:${exp}`)) return new Response("Link expired", { status: 403 });
  }
  try {
    const data = await Deno.readFile(`${config.dataDir}/uploads/${rel}`);
    const ext = rel.split(".").pop()?.toLowerCase() ?? "";
    const type = TYPES[ext] ?? "application/octet-stream";
    const inline = type.startsWith("image/") || type === "application/pdf" || type.startsWith("text/") || type.startsWith("audio/") || type.startsWith("video/");
    return new Response(data, {
      headers: {
        "content-type": type,
        "cache-control": rel.startsWith("public/") ? "public, max-age=31536000, immutable" : "private, no-store",
        "content-disposition": `${inline && type !== "image/svg+xml" ? "inline" : "attachment"}; filename="${rel.split("/").pop()}"`,
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

/** Read a file the app knows by URL: our own uploads straight from disk, anything else over HTTP. */
export async function fetchFileBytes(urlStr: string): Promise<{ bytes: Uint8Array; type: string; name: string }> {
  const prefix = `${config.appUrl}/files/`;
  if (urlStr.startsWith(prefix)) {
    const u = new URL(urlStr);
    const rel = decodeURIComponent(u.pathname.replace(/^\/files\//, ""));
    if (!rel.includes("..")) {
      const bytes = await Deno.readFile(`${config.dataDir}/uploads/${rel}`);
      const ext = rel.split(".").pop()?.toLowerCase() ?? "";
      return { bytes, type: TYPES[ext] ?? "application/octet-stream", name: rel.split("/").pop()! };
    }
  }
  const r = await fetch(urlStr, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new HttpError(400, `Could not fetch ${urlStr}: ${r.status}`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get("content-type")?.split(";")[0] ?? "application/octet-stream", name: urlStr.split("/").pop() ?? "file" };
}
