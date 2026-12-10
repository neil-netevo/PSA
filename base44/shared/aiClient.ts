// Claude calls for the sales assistant (Spec 7): one place for the model, settings, structured
// output, refusal handling, and a log of every call (prompt, response, tokens, cost) against the
// client and job, with a monthly cost cap that pauses the non-essential jobs.
//
// Same key and base URL as the server's own Claude integration (server/lib/llm.ts): ANTHROPIC_API_KEY,
// ANTHROPIC_BASE_URL. Everything takes `db` (an entities object) and an optional `call` so tests run
// without the network.

export const AI_MODEL = 'claude-opus-5-5';
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** US dollars per million tokens. Batch requests are half price. */
export const PRICES: Record<string, { input: number; output: number; cache_read: number; cache_write: number }> = {
  'claude-opus-5-5': { input: 4, output: 20, cache_read: 0.2, cache_write: 5 },
  'claude-opus-5': { input: 5, output: 25, cache_read: 0.5, cache_write: 6.25 },
  'claude-opus-4-8': { input: 5, output: 25, cache_read: 0.5, cache_write: 6.25 },
  'claude-sonnet-5-5': { input: 2, output: 10, cache_read: 0.1, cache_write: 2.5 },
};

export function costUsd(model: string, usage: any, batch = false): number {
  const p = PRICES[model] || PRICES[AI_MODEL];
  const u = usage || {};
  const usd = ((u.input_tokens || 0) * p.input + (u.output_tokens || 0) * p.output
    + (u.cache_read_input_tokens || 0) * p.cache_read + (u.cache_creation_input_tokens || 0) * p.cache_write) / 1_000_000;
  return Math.round((batch ? usd / 2 : usd) * 1e6) / 1e6;
}

/** Every object gets additionalProperties: false and all its properties required (structured outputs need both). */
export function strictSchema(s: any): any {
  if (!s || typeof s !== 'object') return s;
  if (Array.isArray(s)) return s.map(strictSchema);
  const out: any = {};
  for (const [k, v] of Object.entries(s)) out[k] = k === 'properties' ? Object.fromEntries(Object.entries(v as any).map(([pk, pv]) => [pk, strictSchema(pv)])) : strictSchema(v);
  if (out.type === 'object' && out.properties) {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties);
  }
  return out;
}

export type AiCall = (body: any, betas: string[]) => Promise<any>;

/** POST /v1/messages. */
export const anthropicCall: AiCall = async (body, betas) => {
  const key = (Deno.env.get('ANTHROPIC_API_KEY') || '').trim();
  if (!key) throw new Error('Claude is not set up on this server (ANTHROPIC_API_KEY)');
  const base = (Deno.env.get('ANTHROPIC_BASE_URL') || 'https://api.anthropic.com').replace(/\/$/, '');
  const r = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', ...(betas.length ? { 'anthropic-beta': betas.join(',') } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Claude request failed: ${j?.error?.message ?? r.status}`);
  return j;
};

export const aiConfigured = () => !!(Deno.env.get('ANTHROPIC_API_KEY') || '').trim();

// ── Monthly cap ─────────────────────────────────────────────────────────────
const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

export async function monthSpend(db: any, now = new Date()) {
  const rows = await db.AIUsageLog.filter({ at: { $gte: monthStart(now) } }, '-at', 20000).catch(() => []);
  let usd = 0, gbp = 0, calls = 0;
  const byJob: Record<string, { calls: number; gbp: number }> = {};
  for (const r of rows) {
    usd += Number(r.cost_usd) || 0; gbp += Number(r.cost_gbp) || 0; calls++;
    const j = byJob[r.job] || (byJob[r.job] = { calls: 0, gbp: 0 });
    j.calls++; j.gbp += Number(r.cost_gbp) || 0;
  }
  return { usd: Math.round(usd * 100) / 100, gbp: Math.round(gbp * 100) / 100, calls, by_job: byJob };
}

export type AiOptions = {
  job: string; essential: boolean; client_id?: string | null; related_id?: string | null;
  system: string; prompt: string; schema: any; effort: 'low' | 'medium' | 'high';
  max_tokens?: number; cap_gbp?: number; usd_to_gbp?: number;
  call?: AiCall; now?: Date;
};
export type AiResult = { ok: true; data: any; log_id: string | null; cost_gbp: number } | { ok: false; error: string; paused?: boolean; log_id?: string | null };

/**
 * One Claude call that must return JSON matching `schema` (structured outputs). Checks the monthly
 * cap first for non-essential jobs, checks stop_reason before reading content, and logs the call.
 */
export async function claudeJson(db: any, o: AiOptions): Promise<AiResult> {
  const now = o.now || new Date();
  const rate = o.usd_to_gbp ?? 0.79;
  if (!o.essential && o.cap_gbp && o.cap_gbp > 0) {
    const spent = await monthSpend(db, now);
    if (spent.gbp >= o.cap_gbp) return { ok: false, paused: true, error: `Monthly Claude cap of £${o.cap_gbp} reached (£${spent.gbp} spent); ${o.job} is paused until next month` };
  }
  const body: any = {
    model: AI_MODEL,
    max_tokens: o.max_tokens || 8000,
    thinking: { type: 'adaptive' },
    output_config: { effort: o.effort, format: { type: 'json_schema', schema: strictSchema(o.schema) } },
    fallbacks: 'default',
    system: o.system,
    messages: [{ role: 'user', content: o.prompt }],
  };
  const call = o.call || anthropicCall;
  let r: any = null, error: string | null = null, data: any = null;
  try {
    r = await call(body, [FALLBACK_BETA]);
    if (r?.stop_reason === 'refusal') error = `Claude declined this request${r?.stop_details?.category ? ` (${r.stop_details.category})` : ''}`;
    else if (r?.stop_reason === 'max_tokens') error = 'Claude ran out of room before finishing';
    else {
      const text = (r?.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
      try { data = JSON.parse(text); } catch { error = 'Claude did not return valid JSON'; }
    }
  } catch (e) { error = (e as Error).message; }
  const model = r?.model || AI_MODEL;
  const usd = costUsd(model, r?.usage);
  const gbp = Math.round(usd * rate * 10000) / 10000;
  const log = await db.AIUsageLog.create({
    at: now.toISOString(), job: o.job, essential: o.essential, client_id: o.client_id || null, related_id: o.related_id || null,
    model, effort: o.effort, prompt: `${o.system}\n\n---\n\n${o.prompt}`.slice(0, 40000),
    response: data ? JSON.stringify(data).slice(0, 40000) : null, stop_reason: r?.stop_reason || null, error,
    input_tokens: r?.usage?.input_tokens || 0, output_tokens: r?.usage?.output_tokens || 0,
    cache_read_tokens: r?.usage?.cache_read_input_tokens || 0, cache_write_tokens: r?.usage?.cache_creation_input_tokens || 0,
    cost_usd: usd, cost_gbp: gbp,
  }).catch(() => null);
  if (error) return { ok: false, error, log_id: log?.id || null };
  return { ok: true, data, log_id: log?.id || null, cost_gbp: gbp };
}
