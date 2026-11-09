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
    headers: { "x-api-key": config.anthropicApiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await r.json();
  if (!r.ok) throw new HttpError(502, `AI request failed: ${j?.error?.message ?? r.status}`);
  return j;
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
export async function invokeLLM(p: { prompt: string; response_json_schema?: any; file_urls?: string[] | string; model?: string }) {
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
    const body: any = { model: config.llmModel, max_tokens: 8000, messages: [{ role: "user", content }] };
    if (schema) {
      body.tools = [{ name: "respond", description: "Return the answer in the required structure.", input_schema: normaliseSchema(schema) }];
      body.tool_choice = { type: "tool", name: "respond" };
    }
    const r = await anthropic(body);
    if (schema) return r.content.find((c: any) => c.type === "tool_use")?.input ?? {};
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
