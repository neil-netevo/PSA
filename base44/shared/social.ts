// Social accounts: Facebook Page connection through Meta's Graph API.
// Page tokens are stored encrypted (AES-GCM, key derived from SESSION_SECRET) and never sent to the browser.

export const GRAPH = () => `https://graph.facebook.com/${Deno.env.get('META_GRAPH_VERSION') || 'v23.0'}`;
export const metaConfigured = () => !!(Deno.env.get('META_APP_ID') && Deno.env.get('META_APP_SECRET'));
export const FB_SCOPES = 'pages_show_list,pages_manage_posts,pages_read_engagement,read_insights,business_management';
export const redirectUri = () => `${(Deno.env.get('APP_URL') || '').replace(/\/$/, '')}/functions/socialConnect`;

async function aesKey() {
  // Derived from SESSION_SECRET (separate label), so tokens don't depend on the password vault's key.
  const secret = Deno.env.get('SESSION_SECRET') || '';
  if (secret.length < 16) throw new Error('SESSION_SECRET not set');
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('social-token-key:' + secret));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function encrypt(text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(), new TextEncoder().encode(text)));
  return `${b64(iv)}.${b64(ct)}`;
}
export async function decrypt(enc: string): Promise<string> {
  const [iv, ct] = String(enc || '').split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(), unb64(ct));
  return new TextDecoder().decode(pt);
}

// Signed OAuth state: user id + expiry, so the callback (which has no session) knows who connected.
async function hmac(data: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('social-state:' + (Deno.env.get('SESSION_SECRET') || '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data)));
  return b64(sig.slice(0, 18)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function makeState(email: string) {
  const body = btoa(JSON.stringify({ e: email, x: Date.now() + 15 * 60_000, n: crypto.randomUUID().slice(0, 8) })).replace(/=+$/, '');
  return `${body}.${await hmac(body)}`;
}
export async function readState(state: string): Promise<{ e: string } | null> {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig || (await hmac(body)) !== sig) return null;
  try { const d = JSON.parse(atob(body)); return d.x > Date.now() ? d : null; } catch { return null; }
}

export async function graph(path: string, params: Record<string, string> = {}, method = 'GET') {
  const url = new URL(`${GRAPH()}/${path.replace(/^\//, '')}`);
  let body: URLSearchParams | undefined;
  if (method === 'GET') for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  else body = new URLSearchParams(params);
  const r = await fetch(url, { method, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Facebook error ${r.status}`);
  return j;
}

/** Link to the post's article (or button URL), tagged with the network so portal reads show where people came from. */
export function postLink(post: any, publicBase: string, source: string): string {
  if (post.article_published && post.article_slug) return `${publicBase}/portal/article/${post.article_slug}?s=${source}`;
  return post.email?.button_url || '';
}
