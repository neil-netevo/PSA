import { config } from "./config.ts";

let keyP: Promise<CryptoKey> | null = null;
const getKey = () =>
  keyP ??= crypto.subtle.importKey("raw", new TextEncoder().encode(config.jwtSecret + ":files"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

export async function hmac(msg: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await getKey(), new TextEncoder().encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
