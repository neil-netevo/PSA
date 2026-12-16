// LLM calls for Core.InvokeLLM and the AI analyst agent.
// Uses Claude (ANTHROPIC_API_KEY) if set, otherwise OpenAI (OPENAI_API_KEY).

import { config } from "./config.ts";
import { fetchFileBytes } from "./files.ts";
import { HttpError } from "./util.ts";

export const llmConfigured = () => !!(config.anthropicApiKey || config.openaiApiKey);

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

async function anthropic(body: any): Promise<any> {
  const base = (Deno.env.get("ANTHROPIC_BASE_URL") || "https://api.anthropic.com").replace(/\/$/, "");
  const r = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": config.anthropicApiKey, "anthropic-version": "2023-06-01", "content-type": "application/json",
      // A key that isn't scoped to one workspace must say which workspace to use.
      ...(Deno.env.get("ANTHROPIC_WORKSPACE_ID") ? { "anthropic-workspace-id": Deno.env.get("ANTHROPIC_WORKSPACE_ID")! } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await r.json();
  if (!r.ok) throw new HttpError(502, `AI request failed: ${j?.error?.message ?? r.status}`);
  return j;
}

// Some models refuse a forced tool choice ("tool_choice: type tool/any not supported").
// Then: offer the tool freely, tell the model to use it, and as a last resort read JSON
// from its text. Remembered so later calls go straight to the fallback.
let forcedToolsUnsupported = false;
const FORCE_RE = /tool_choice/i;

function jsonFromText(r: any) {
  const t = (r?.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
  const a = t.indexOf("{"), z = t.lastIndexOf("}");
  if (a < 0 || z <= a) return null;
  try { return JSON.parse(t.slice(a, z + 1)); } catch { return null; }
}

/** One call that must end in the named tool; returns that tool's input. */
async function callForTool(body: any, name: string): Promise<any> {
  const pick = (r: any) => r?.content?.find((c: any) => c.type === "tool_use" && c.name === name)?.input;
  if (!forcedToolsUnsupported) {
    try {
      return pick(await anthropic({ ...body, tool_choice: { type: "tool", name } })) ?? {};
    } catch (e) {
      if (!FORCE_RE.test((e as Error).message)) throw e;
      forcedToolsUnsupported = true;
      console.warn(`[llm] ${config.llmModel} doesn't accept a forced tool choice; asking for the tool instead`);
    }
  }
  const nudge = { type: "text", text: `Give your final answer by calling the ${name} tool (do not answer in plain text).` };
  const msgs = body.messages.map((m: any, i: number) => i === body.messages.length - 1 && m.role === "user"
    ? { ...m, content: [...(Array.isArray(m.content) ? m.content : [{ type: "text", text: String(m.content) }]), nudge] } : m);
  const { tool_choice: _drop, ...rest } = body;
  const r = await anthropic({ ...rest, messages: msgs });
  return pick(r) ?? jsonFromText(r) ?? {};
}

async function openai(body: any): Promise<any> {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${config.openaiApiKey}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await r.json();
  if (!r.ok) throw new HttpError(502, `AI request failed: ${j?.error?.message ?? r.status}`);
  return j;
}

/** Core.InvokeLLM: { prompt, response_json_schema?, file_urls?, add_context_from_internet? } */
export async function invokeLLM(p: { prompt: string; response_json_schema?: any; file_urls?: string[] | string; model?: string; add_context_from_internet?: boolean }) {
  if (!llmConfigured()) throw new HttpError(503, "AI is not configured on this server (set ANTHROPIC_API_KEY in .env)");
  const urls = p.file_urls ? (Array.isArray(p.file_urls) ? p.file_urls : [p.file_urls]) : [];
  const schema = p.response_json_schema;

  if (config.anthropicApiKey) {
    const content: any[] = [];
    for (const u of urls) {
      const f = await fetchFileBytes(u);
      if (f.type.startsWith("image/")) content.push({ type: "image", source: { type: "base64", media_type: f.type, data: b64(f.bytes) } });
      else if (f.type === "application/pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64(f.bytes) } });
      else content.push({ type: "text", text: `File ${f.name}:\n${new TextDecoder().decode(f.bytes).slice(0, 200_000)}` });
    }
    content.push({ type: "text", text: String(p.prompt ?? "") });
    if (p.add_context_from_internet) {
      try {
        return await withWebSearch(content, schema);
      } catch (e) {
        // Web search not available on this API account (or failed): answer without it.
        console.warn(`[llm] web search unavailable, answering without it: ${(e as Error).message}`);
      }
    }
    const body: any = { model: config.llmModel, max_tokens: schema ? 16000 : 8000, messages: [{ role: "user", content }] };
    if (schema) {
      body.tools = [{ name: "respond", description: "Return the answer in the required structure.", input_schema: normaliseSchema(schema) }];
      return await callForTool(body, "respond");
    }
    const r = await anthropic(body);
    return r.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
  }

  const parts: any[] = [{ type: "text", text: String(p.prompt ?? "") }];
  for (const u of urls) {
    const f = await fetchFileBytes(u);
    if (f.type.startsWith("image/")) parts.push({ type: "image_url", image_url: { url: `data:${f.type};base64,${b64(f.bytes)}` } });
    else parts.push({ type: "text", text: `File ${f.name}:\n${new TextDecoder().decode(f.bytes).slice(0, 200_000)}` });
  }
  const body: any = { model: Deno.env.get("OPENAI_MODEL") ?? "gpt-4o", messages: [{ role: "user", content: parts }] };
  if (schema) body.response_format = { type: "json_schema", json_schema: { name: "response", schema: normaliseSchema(schema) } };
  const r = await openai(body);
  const text = r.choices?.[0]?.message?.content ?? "";
  return schema ? JSON.parse(text || "{}") : text;
}

/** Claude with its web search tool: researches first, then answers (via "respond" when a
 *  structure is required). Handles pause_turn continuations of long searches. */
async function withWebSearch(content: any[], schema: any) {
  const search = { type: "web_search_20250305", name: "web_search", max_uses: 6, user_location: { type: "approximate", country: "GB" } };
  const respond = schema ? { name: "respond", description: "Return the final answer in the required structure, after any research.", input_schema: normaliseSchema(schema) } : null;
  const tools: any[] = respond ? [search, respond] : [search];
  const messages: any[] = [{ role: "user", content: [...content, { type: "text", text: "Use web search where it improves accuracy (current models, specifications, availability)." + (schema ? " Then call respond with the final answer." : "") }] }];
  for (let turn = 0; turn < 4; turn++) {
    const r = await anthropic({ model: config.llmModel, max_tokens: 16000, messages, tools });
    const answer = r.content.find((c: any) => c.type === "tool_use" && c.name === "respond");
    if (answer) return answer.input;
    messages.push({ role: "assistant", content: r.content });
    if (r.stop_reason === "pause_turn") continue; // long search: let it carry on
    if (!schema) return r.content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
    // Finished researching without answering: ask for the structured answer now.
    return await callForTool({ model: config.llmModel, max_tokens: 16000, tools,
      messages: [...messages, { role: "user", content: [{ type: "text", text: "Now call respond with the complete answer." }] }] }, "respond");
  }
  throw new Error("web search did not finish");
}

/** Tool input schemas must be objects; wrap anything else. */
function normaliseSchema(s: any) {
  if (s?.type === "object") return s;
  return { type: "object", properties: { result: s }, required: ["result"] };
}

export type ChatTool = { name: string; description: string; input_schema: any };
export type ChatTurn = { role: "user" | "assistant"; content: any };

/** One Claude turn with tools (used by the agent loop). */
export async function chatTurn(system: string, messages: ChatTurn[], tools: ChatTool[]) {
  if (!config.anthropicApiKey) throw new HttpError(503, "The AI analyst needs ANTHROPIC_API_KEY in .env");
  return await anthropic({ model: config.llmModel, max_tokens: 4000, system, messages, tools });
}

export async function transcribe(fileUrl: string): Promise<string> {
  if (!config.openaiApiKey) throw new HttpError(503, "Transcription needs OPENAI_API_KEY in .env");
  const f = await fetchFileBytes(fileUrl);
  const fd = new FormData();
  fd.append("file", new Blob([f.bytes as BlobPart], { type: f.type }), f.name);
  fd.append("model", "whisper-1");
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST", headers: { authorization: `Bearer ${config.openaiApiKey}` }, body: fd,
  });
  const j = await r.json();
  if (!r.ok) throw new HttpError(502, `Transcription failed: ${j?.error?.message ?? r.status}`);
  return j.text ?? "";
}
