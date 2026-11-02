// Base44 "agents" (the AI Analyst): conversations stored in Postgres, answered by Claude,
// with the agent's configured backend functions available as tools.

import { config, log } from "./config.ts";
import { sql } from "./db.ts";
import { invokeJson } from "./functions.ts";
import { chatTurn, type ChatTool, type ChatTurn } from "./llm.ts";
import { broadcast } from "./realtime.ts";
import { fmtDate, HttpError, newId, parseJsonc } from "./util.ts";
import type { Caller } from "./auth.ts";

const agents = new Map<string, any>();

export async function loadAgents() {
  const dir = `${config.base44Dir}/agents`;
  try {
    for await (const f of Deno.readDir(dir)) {
      if (!/\.jsonc?$/.test(f.name)) continue;
      const a = parseJsonc(await Deno.readTextFile(`${dir}/${f.name}`));
      agents.set(a.name ?? f.name.replace(/\.jsonc?$/, ""), a);
    }
  } catch { /* no agents */ }
  log.info(`loaded ${agents.size} AI agents`);
}

const out = (r: any) => r && ({
  id: r.id, agent_name: r.agent_name, metadata: r.metadata ?? {}, messages: r.messages ?? [],
  created_by: r.created_by, created_by_id: r.created_by_id,
  created_date: fmtDate(r.created_date), updated_date: fmtDate(r.updated_date),
});

function mustUser(c: Caller) {
  if (!c.user) throw new HttpError(401, "Authentication required", "auth_required");
  return c.user;
}

async function own(c: Caller, id: string) {
  const u = mustUser(c);
  const [r] = await sql`select * from agent_conversations where id = ${id}`;
  if (!r || (r.created_by_id !== u.id && u.role !== "admin")) throw new HttpError(404, "Conversation not found", "not_found");
  return r;
}

export async function listConversations(c: Caller, params: URLSearchParams) {
  const u = mustUser(c);
  const name = params.get("agent_name");
  const rows = name
    ? await sql`select * from agent_conversations where created_by_id = ${u.id} and agent_name = ${name} order by updated_date desc limit 200`
    : await sql`select * from agent_conversations where created_by_id = ${u.id} order by updated_date desc limit 200`;
  return rows.map(out);
}

export async function getConversation(c: Caller, id: string) {
  return out(await own(c, id));
}

export async function createConversation(c: Caller, body: any) {
  const u = mustUser(c);
  const name = body?.agent_name;
  if (!agents.has(name)) throw new HttpError(404, `Agent ${name} not found`, "not_found");
  const [r] = await sql`insert into agent_conversations (id, agent_name, created_by_id, created_by, metadata)
    values (${newId()}, ${name}, ${u.id}, ${u.email}, ${sql.json(body?.metadata ?? {})}) returning *`;
  return out(r);
}

export async function updateConversation(c: Caller, id: string, body: any) {
  const r = await own(c, id);
  const metadata = { ...(r.metadata ?? {}), ...(body?.metadata ?? {}) };
  const [n] = await sql`update agent_conversations set metadata = ${sql.json(metadata)}, updated_date = now() where id = ${id} returning *`;
  return out(n);
}

async function saveMessage(convId: string, msg: any) {
  await sql`update agent_conversations
    set messages = (select coalesce(jsonb_agg(m), '[]'::jsonb) from jsonb_array_elements(messages) m where m->>'id' <> ${msg.id}) || ${sql.json([msg])},
        updated_date = now()
    where id = ${convId}`;
  broadcast(`/agent-conversations/${convId}`, { _message: msg });
}

export async function addMessage(c: Caller, convId: string, body: any) {
  const conv = await own(c, convId);
  const msg = { id: newId(), role: body?.role ?? "user", content: String(body?.content ?? ""), created_date: fmtDate(new Date()) };
  await saveMessage(convId, msg);
  if (msg.role === "user") runAgent(c, conv, msg).catch((e) => log.error("agent run failed", e));
  return msg;
}

function toolsFor(agent: any): ChatTool[] {
  return (agent.tool_configs ?? []).filter((t: any) => t.function_name).map((t: any) => ({
    name: t.function_name,
    description: t.description ?? `Calls the ${t.function_name} backend function`,
    input_schema: t.function_name === "agentQueryData"
      ? {
        type: "object",
        properties: {
          entity: { type: "string", description: "Entity name, e.g. Ticket, Client, Invoice" },
          filters: { type: "object", description: "Exact-match field filters" },
          sort: { type: "string", description: "Sort field, '-' prefix for descending" },
          limit: { type: "number" },
          search: { type: "string" },
          search_fields: { type: "array", items: { type: "string" } },
        },
        required: ["entity"],
      }
      : { type: "object", additionalProperties: true },
  }));
}

async function runAgent(c: Caller, conv: any, userMsg: any) {
  const agent = agents.get(conv.agent_name);
  const [fresh] = await sql`select messages from agent_conversations where id = ${conv.id}`;
  const history: ChatTurn[] = (fresh?.messages ?? [])
    .filter((m: any) => (m.role === "user" || m.role === "assistant") && m.content)
    .slice(-30)
    .map((m: any) => ({ role: m.role, content: String(m.content) }));
  if (!history.length || history[history.length - 1].content !== userMsg.content) history.push({ role: "user", content: userMsg.content });

  const system = `${agent?.instructions ?? "You are a helpful assistant."}\n\nToday's date is ${new Date().toISOString().slice(0, 10)}. Currency is GBP.`;
  const tools = toolsFor(agent ?? {});
  const reply: any = { id: newId(), role: "assistant", content: "", tool_calls: [], created_date: fmtDate(new Date()) };

  try {
    const msgs: ChatTurn[] = [...history];
    for (let step = 0; step < 12; step++) {
      const r = await chatTurn(system, msgs, tools);
      const text = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
      if (text) reply.content = (reply.content ? reply.content + "\n\n" : "") + text;
      const uses = r.content.filter((b: any) => b.type === "tool_use");
      if (!uses.length) break;
      msgs.push({ role: "assistant", content: r.content });
      const results: any[] = [];
      for (const u of uses) {
        const tc = { id: u.id, name: u.name, arguments_string: JSON.stringify(u.input ?? {}), status: "running", results: null as any };
        reply.tool_calls.push(tc);
        await saveMessage(conv.id, reply);
        const res = await invokeJson(u.name, c, u.input ?? {});
        const s = typeof res.body === "string" ? res.body : JSON.stringify(res.body);
        tc.status = res.status < 400 ? "completed" : "failed";
        tc.results = s.length > 20000 ? s.slice(0, 20000) + "…(truncated)" : s;
        results.push({ type: "tool_result", tool_use_id: u.id, content: s.slice(0, 60000), is_error: res.status >= 400 });
      }
      msgs.push({ role: "user", content: results });
      await saveMessage(conv.id, reply);
    }
  } catch (e) {
    reply.content = (reply.content ? reply.content + "\n\n" : "") + `Sorry, the analyst failed: ${(e as Error).message}`;
  }
  if (!reply.content) reply.content = "I couldn't produce an answer for that.";
  await saveMessage(conv.id, reply);
}
