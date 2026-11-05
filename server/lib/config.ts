// All runtime configuration comes from environment variables (.env on the server).
const env = (k: string, d = "") => (Deno.env.get(k) ?? d).trim();

const ROOT = new URL("../../", import.meta.url).pathname.replace(/\/$/, "");

// A .env saved with Windows line endings leaves a hidden "\r" on every value, which breaks
// API keys in request headers. Strip it (and stray spaces) from all settings.
for (const [k, v] of Object.entries(Deno.env.toObject())) {
  const clean = v.replace(/[\r\n]+$/g, "").trim();
  if (clean !== v) Deno.env.set(k, clean);
}

export const config = {
  port: Number(env("PORT", "3000")),
  databaseUrl: env("DATABASE_URL", "postgres://psa:psa@db:5432/psa"),
  // Signs login tokens. Changing it logs everyone out.
  jwtSecret: env("SESSION_SECRET"),
  // Must match VITE_BASE44_APP_ID used when the front end was built.
  appId: env("APP_ID", "clickit-support"),
  appUrl: env("APP_URL", "http://localhost:3000").replace(/\/$/, ""),
  appName: env("APP_NAME", "Netevo PSA"),
  dataDir: env("DATA_DIR", `${ROOT}/data`),
  distDir: env("DIST_DIR", `${ROOT}/dist`),
  base44Dir: env("BASE44_DIR", `${ROOT}/base44`),
  functionsDir: env("FUNCTIONS_BUILD_DIR", `${ROOT}/.build/functions`),
  schedulerEnabled: env("SCHEDULER_ENABLED", "true") !== "false",
  // Base44 returns dates as naive UTC with microseconds, e.g. 2026-04-08T02:35:00.331000
  dateFormat: env("DATE_FORMAT", "naive") as "naive" | "iso",
  tokenDays: Number(env("TOKEN_DAYS", "7")),
  resendApiKey: env("RESEND_API_KEY"),
  resendFrom: env("RESEND_FROM_EMAIL"),
  anthropicApiKey: env("ANTHROPIC_API_KEY"),
  openaiApiKey: env("OPENAI_API_KEY"),
  llmModel: env("LLM_MODEL", "claude-sonnet-5-5"),
  adminEmail: env("ADMIN_EMAIL"),
  adminPassword: env("ADMIN_PASSWORD"),
  logLevel: env("LOG_LEVEL", "info"),
};

if (!config.jwtSecret || config.jwtSecret.length < 32) {
  console.error("SESSION_SECRET must be set to at least 32 characters (see .env).");
  Deno.exit(1);
}

export const log = {
  info: (...a: unknown[]) => console.log(new Date().toISOString(), "INFO", ...a),
  warn: (...a: unknown[]) => console.warn(new Date().toISOString(), "WARN", ...a),
  error: (...a: unknown[]) => console.error(new Date().toISOString(), "ERROR", ...a),
  debug: (...a: unknown[]) => {
    if (config.logLevel === "debug") console.log(new Date().toISOString(), "DEBUG", ...a);
  },
};

// Backend functions build "Name <${RESEND_FROM_EMAIL}>" themselves, so they need the bare address.
{
  const f = Deno.env.get("RESEND_FROM_EMAIL") ?? "";
  const m = f.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (m) {
    Deno.env.set("RESEND_FROM_EMAIL", m[2].trim());
    if (m[1] && !Deno.env.get("RESEND_FROM_NAME")) Deno.env.set("RESEND_FROM_NAME", m[1].replace(/"/g, ""));
  }
}

// Some functions read these to build links back to the app.
if (!Deno.env.get("BASE44_APP_ID")) Deno.env.set("BASE44_APP_ID", config.appId);
if (!Deno.env.get("APP_URL")) Deno.env.set("APP_URL", config.appUrl);
