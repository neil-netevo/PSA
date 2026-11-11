// Runs base44/workflows/*.jsonc: scheduled jobs (interval / cron / one-time) and
// entity triggers (create / update / delete), each calling a backend function.

import { Cron } from "croner";
import { config, log } from "./config.ts";
import { sql } from "./db.ts";
import { onChange, type ChangeEvent } from "./events.ts";
import { invokeJson } from "./functions.ts";
import { callerForUser, ownerCaller, type Caller } from "./auth.ts";
import { parseJsonc } from "./util.ts";

type Workflow = { name: string; file: string; trigger: any; steps: { fn: string; args: any }[] };
const workflows: Workflow[] = [];
const running = new Set<string>();

export async function loadWorkflows() {
  const dir = `${config.base44Dir}/workflows`;
  try {
    for await (const f of Deno.readDir(dir)) {
      if (!f.name.endsWith(".jsonc") && !f.name.endsWith(".json")) continue;
      const w = parseJsonc(await Deno.readTextFile(`${dir}/${f.name}`));
      const steps = (w.definition?.do ?? []).flatMap((s: any) =>
        Object.values(s).filter((x: any) => x?.call === "invoke_backend_function")
          .map((x: any) => ({ fn: x.with?.function_name, args: x.with?.args ?? {} })));
      if (!steps.length) { log.warn(`workflow "${w.name}": no backend function steps, skipped`); continue; }
      workflows.push({ name: w.name, file: f.name, trigger: w.trigger ?? {}, steps });
    }
  } catch (e) {
    log.warn(`no workflows loaded: ${(e as Error).message}`);
  }
  log.info(`loaded ${workflows.length} workflows`);
}

const STEP_TIMEOUT_MS = 10 * 60_000;

async function runWorkflow(w: Workflow, payload: any, as?: Caller | null) {
  if (running.has(w.name) && w.trigger?.config?.trigger_type === "scheduled") {
    log.warn(`workflow "${w.name}" still running from last time; skipping this run`);
    return;
  }
  running.add(w.name);
  let ok = true, err: string | null = null;
  try {
    for (const s of w.steps) {
      const caller = as ?? (w.trigger?.config?.trigger_type === "scheduled" ? await ownerCaller() : { user: null, service: true });
      // A step that hangs (e.g. an unreachable SMS or mail server) must not block this job for
      // ever: give up after 10 minutes so the next scheduled run can go ahead.
      const r = await Promise.race([
        invokeJson(s.fn, caller, { ...s.args, ...payload }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`${s.fn} took over 10 minutes`)), STEP_TIMEOUT_MS)),
      ]);
      if (r.status >= 400) {
        ok = false;
        err = `${s.fn} -> ${r.status} ${typeof r.body === "string" ? r.body.slice(0, 300) : JSON.stringify(r.body).slice(0, 300)}`;
        log.warn(`workflow "${w.name}": ${err}`);
        break;
      }
    }
  } catch (e) {
    ok = false; err = (e as Error).message;
    log.error(`workflow "${w.name}" failed: ${err}`);
  } finally {
    running.delete(w.name);
  }
  if (w.trigger?.config?.trigger_type === "scheduled") {
    await sql`insert into workflow_state (name, last_run, last_ok, last_error) values (${w.name}, now(), ${ok}, ${err})
      on conflict (name) do update set last_run = now(), last_ok = ${ok}, last_error = ${err}`;
  }
}

// ---------------------------------------------------------------- scheduled

const UNIT_MS: Record<string, number> = { minutes: 60_000, hours: 3_600_000, days: 86_400_000, weeks: 604_800_000 };

export async function startScheduler() {
  if (!config.schedulerEnabled) { log.info("scheduler disabled (SCHEDULER_ENABLED=false)"); return; }
  for (const w of workflows) {
    const c = w.trigger?.config ?? {};
    if (c.trigger_type !== "scheduled") continue;
    const tz = c.timezone || "UTC";
    if (c.cron_expression) {
      new Cron(c.cron_expression, { timezone: tz, protect: true }, () => runWorkflow(w, {}));
      log.info(`scheduled "${w.name}": cron ${c.cron_expression} (${tz})`);
    } else if (c.schedule_mode === "interval" && c.interval_value && UNIT_MS[c.interval_unit]) {
      const every = c.interval_value * UNIT_MS[c.interval_unit];
      const [st] = await sql`select last_run from workflow_state where name = ${w.name}`;
      const anchor = c.interval_anchor ? Date.parse(c.interval_anchor.endsWith("Z") ? c.interval_anchor : c.interval_anchor + "Z") : Date.now();
      const last = st?.last_run ? new Date(st.last_run).getTime() : null;
      // Next run: one interval after the last run, else the next tick of the anchor grid.
      let next = last ? last + every : anchor + Math.ceil((Date.now() - anchor) / every) * every;
      if (next < Date.now()) next = Date.now() + 15_000;
      const tick = () => { runWorkflow(w, {}); };
      setTimeout(() => { tick(); setInterval(tick, every); }, next - Date.now());
      log.info(`scheduled "${w.name}": every ${c.interval_value} ${c.interval_unit}, next ${new Date(next).toISOString()}`);
    } else if (c.one_time_date) {
      const when = Date.parse(c.one_time_date.endsWith("Z") ? c.one_time_date : c.one_time_date + "Z");
      const [st] = await sql`select last_run from workflow_state where name = ${w.name}`;
      if (!st?.last_run && when > Date.now() - 86_400_000) {
        setTimeout(() => runWorkflow(w, {}), Math.max(0, when - Date.now()));
        log.info(`scheduled "${w.name}": once at ${new Date(when).toISOString()}`);
      }
    } else {
      log.warn(`workflow "${w.name}": schedule not understood (${JSON.stringify(c)})`);
    }
  }
}

// ---------------------------------------------------------------- entity triggers

/** The two jq-style conditions this app uses, evaluated in JS. Unknown ones run (and log). */
function conditionHolds(cond: string | null, trigger: any, w: Workflow): boolean {
  if (!cond) return true;
  const expr = cond.replace(/^\$\{\s*/, "").replace(/\s*\}$/, "").trim();
  let m = expr.match(/^\(?\s*\.trigger\.changed_fields\s*\|\s*index\("([^"]+)"\)\s*!=\s*null\s*\)?$/);
  if (m) return (trigger.changed_fields ?? []).includes(m[1]);
  m = expr.match(/^\(?\s*\.trigger\.data\.([A-Za-z0-9_]+)\s*!=\s*null/);
  if (m) {
    const v = trigger.data?.[m[1]];
    return v !== null && v !== undefined && v !== "" &&
      !(Array.isArray(v) && v.length === 0) && !(typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0);
  }
  log.warn(`workflow "${w.name}": condition not understood, running anyway: ${cond}`);
  return true;
}

export function startTriggers() {
  onChange((e: ChangeEvent) => {
    for (const w of workflows) {
      const c = w.trigger?.config ?? {};
      if (c.trigger_type !== "entity" || c.entity_name !== e.entity) continue;
      if (Array.isArray(c.events) && c.events.length && !c.events.includes(e.type)) continue;
      // Base44's legacy automation payload, which the functions read.
      const payload = {
        event: { type: e.type, entity_name: e.entity, entity_id: e.id },
        data: e.data,
        old_data: e.old_data ?? null,
        changed_fields: e.changed_fields ?? [],
      };
      if (!conditionHolds(w.trigger?.condition ?? null, payload, w)) continue;
      // Run as the person who made the change (none if a backend function made it).
      callerForUser(e.user?.id).then((as) => runWorkflow(w, payload, as ?? { user: null, service: true }));
    }
  });
  log.info(`entity triggers active for ${workflows.filter((w) => w.trigger?.config?.trigger_type === "entity").length} workflows`);
}

export async function workflowStatus() {
  const rows = await sql`select * from workflow_state order by name`;
  return workflows.map((w) => {
    const s = rows.find((r: any) => r.name === w.name);
    return { name: w.name, trigger: w.trigger?.config?.trigger_type, function: w.steps.map((s) => s.fn).join(", "),
      last_run: s?.last_run ?? null, last_ok: s?.last_ok ?? null, last_error: s?.last_error ?? null };
  });
}
