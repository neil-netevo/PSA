// Client page → Address: double-clicking the what3words address opens it in Google Maps.
// Google Maps doesn't understand what3words, so the words are turned into a latitude/longitude with
// the what3words API (WHAT3WORDS_API_KEY in .env) and saved on the client, so each address is only
// looked up once. Without a key, or if the lookup fails, it opens the what3words map instead.
//   { client_id } → { url, source: 'google' | 'what3words', error? }
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const norm = (v: any) => String(v || '').trim().toLowerCase()
  .replace(/^https?:\/\/(www\.)?(w3w\.co|what3words\.com)\//, '')
  .replace(/^\/+/, '').replace(/[\s。｡]+/g, '.').replace(/\.+/g, '.').replace(/^\.|\.$/g, '');

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const user = await b.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const db = b.asServiceRole.entities;
  const [c] = body.client_id ? await db.Client.filter({ id: body.client_id }).catch(() => []) : [];
  if (!c) return Response.json({ error: 'Client not found' }, { status: 404 });
  const words = norm(c.what3words);
  if (!/^\p{L}+\.\p{L}+\.\p{L}+$/u.test(words)) return Response.json({ error: 'This client has no valid what3words address' }, { status: 400 });

  const fallback = `https://what3words.com/${encodeURIComponent(words)}`;
  const maps = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  if (c.what3words_for === words && Number.isFinite(c.what3words_lat) && Number.isFinite(c.what3words_lng)) {
    return Response.json({ url: maps(c.what3words_lat, c.what3words_lng), source: 'google' });
  }
  const key = Deno.env.get('WHAT3WORDS_API_KEY');
  if (!key) return Response.json({ url: fallback, source: 'what3words', error: 'No what3words API key on the server, so it opens on the what3words map.' });
  try {
    const r = await fetch(`https://api.what3words.com/v3/convert-to-coordinates?words=${encodeURIComponent(words)}&format=json`, { headers: { 'X-Api-Key': key }, signal: AbortSignal.timeout(10_000) });
    const j: any = await r.json().catch(() => ({}));
    const lat = j?.coordinates?.lat, lng = j?.coordinates?.lng;
    if (!r.ok || !Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error(j?.error?.message || `what3words ${r.status}`);
    await db.Client.update(c.id, { what3words_lat: lat, what3words_lng: lng, what3words_for: words }).catch(() => {});
    return Response.json({ url: maps(lat, lng), source: 'google' });
  } catch (e) {
    console.warn('[what3words]', words, (e as Error).message);
    return Response.json({ url: fallback, source: 'what3words', error: (e as Error).message });
  }
});
