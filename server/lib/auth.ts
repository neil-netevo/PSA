import { jwtVerify, SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { config, log } from "./config.ts";
import { sql } from "./db.ts";
import { fmtDate, HttpError, newId, randomToken } from "./util.ts";
import type { Principal } from "./rls.ts";

const key = new TextEncoder().encode(config.jwtSecret);

export type Caller = {
  user: Principal;          // the signed-in user, if any
  service: boolean;         // service role (backend functions' asServiceRole)
  token?: string;           // the user's bearer token, passed on to functions
};

export async function signUserToken(u: { id: string; token_version: number }): Promise<string> {
  return await new SignJWT({ typ: "user", tv: u.token_version })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(u.id)
    .setIssuedAt()
    .setExpirationTime(`${config.tokenDays}d`)
    .sign(key);
}

/** Short-lived token handed to a backend function for asServiceRole calls. */
export async function signServiceToken(onBehalfOf?: string): Promise<string> {
  return await new SignJWT({ typ: "service", obo: onBehalfOf ?? null })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30m")
    .sign(key);
}

export function userToPublic(row: any): Record<string, unknown> {
  if (!row) return row;
  return {
    ...(row.data ?? {}),
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    disabled: row.disabled,
    created_date: fmtDate(row.created_date),
    updated_date: fmtDate(row.updated_date),
    last_login: fmtDate(row.last_login),
    _app_role: row.role,
    is_verified: true,
  };
}

const userCache = new Map<string, { at: number; row: any }>();
export function forgetUser(id: string) { userCache.delete(id); }

async function loadUser(id: string): Promise<any | null> {
  const c = userCache.get(id);
  if (c && Date.now() - c.at < 5000) return c.row;
  const [row] = await sql`select * from users where id = ${id}`;
  userCache.set(id, { at: Date.now(), row: row ?? null });
  return row ?? null;
}

async function verify(token: string): Promise<{ user: any | null; service: boolean; obo?: string | null }> {
  try {
    const { payload } = await jwtVerify(token, key);
    if (payload.typ === "service") return { user: null, service: true, obo: payload.obo as string | null };
    if (payload.typ === "user" && payload.sub) {
      const row = await loadUser(payload.sub);
      if (!row || row.disabled || row.token_version !== payload.tv) return { user: null, service: false };
      return { user: row, service: false };
    }
  } catch { /* invalid or expired */ }
  return { user: null, service: false };
}

const bearer = (h: string | null) => (h && h.startsWith("Bearer ") ? h.slice(7).trim() : null);

/** Work out who is calling from the Authorization / on-behalf-of headers. */
export async function getCaller(req: Request): Promise<Caller> {
  const tok = bearer(req.headers.get("authorization"));
  if (!tok) return { user: null, service: false };
  const v = await verify(tok);
  if (v.service) {
    // asServiceRole client: may carry the original user in "on-behalf-of".
    const obo = bearer(req.headers.get("on-behalf-of"));
    let user: any = null;
    if (obo) user = (await verify(obo)).user;
    return { user: user ? userToPublic(user) as Principal : null, service: true, token: obo ?? undefined };
  }
  if (v.user) return { user: userToPublic(v.user) as Principal, service: false, token: tok };
  return { user: null, service: false };
}

export function requireUser(c: Caller): asserts c is Caller & { user: NonNullable<Principal> } {
  if (!c.user) throw new HttpError(401, "Authentication required", "auth_required");
}

export async function hashPassword(pw: string): Promise<string> {
  if (!pw || pw.length < 10) throw new HttpError(400, "Password must be at least 10 characters");
  return await bcrypt.hash(pw, 12);
}

export async function login(email: string, password: string, ip: string) {
  email = String(email ?? "").trim().toLowerCase();
  const [{ n }] = await sql`select count(*)::int as n from login_attempts
    where email = ${email} and ok = false and at > now() - interval '15 minutes'`;
  if (n >= 8) throw new HttpError(429, "Too many failed attempts. Try again in 15 minutes.");
  const [row] = await sql`select * from users where lower(email) = ${email}`;
  const ok = !!row && !row.disabled && !!row.password_hash && await bcrypt.compare(String(password ?? ""), row.password_hash);
  await sql`insert into login_attempts (email, ip, ok) values (${email}, ${ip}, ${ok})`;
  if (!ok) {
    log.warn(`failed login for ${email} from ${ip}`);
    throw new HttpError(401, "Invalid email or password", "invalid_credentials");
  }
  await sql`update users set last_login = now() where id = ${row.id}`;
  return { access_token: await signUserToken(row as any), user: userToPublic(row) };
}

export async function createUser(email: string, role: string, opts: { full_name?: string; password?: string; data?: any } = {}) {
  email = email.trim().toLowerCase();
  const [existing] = await sql`select * from users where lower(email) = ${email}`;
  if (existing) return existing;
  const hash = opts.password ? await hashPassword(opts.password) : null;
  const [row] = await sql`insert into users (id, email, full_name, role, password_hash, data)
    values (${newId()}, ${email}, ${opts.full_name ?? email.split("@")[0]}, ${role}, ${hash}, ${sql.json(opts.data ?? {})})
    returning *`;
  return row;
}

export async function setPassword(userId: string, pw: string) {
  const hash = await hashPassword(pw);
  await sql`update users set password_hash = ${hash}, token_version = token_version + 1, updated_date = now() where id = ${userId}`;
  forgetUser(userId);
}

export async function makePasswordToken(userId: string, purpose: "reset" | "invite"): Promise<string> {
  const token = randomToken(24);
  const hours = purpose === "invite" ? 24 * 7 : 2;
  await sql`insert into password_tokens (token, user_id, purpose, expires_at)
    values (${token}, ${userId}, ${purpose}, now() + make_interval(hours => ${hours}))`;
  return token;
}

export async function usePasswordToken(token: string, newPassword: string) {
  const [t] = await sql`select * from password_tokens where token = ${token} and not used and expires_at > now()`;
  if (!t) throw new HttpError(400, "This link has expired or has already been used.");
  await setPassword(t.user_id, newPassword);
  await sql`update password_tokens set used = true where token = ${token}`;
}

export async function changePassword(userId: string, current: string, next: string) {
  const [row] = await sql`select * from users where id = ${userId}`;
  if (!row?.password_hash || !(await bcrypt.compare(String(current ?? ""), row.password_hash))) {
    throw new HttpError(400, "Current password is incorrect");
  }
  await setPassword(userId, next);
  return { access_token: await signUserToken({ id: userId, token_version: row.token_version + 1 }) };
}

/** Create the first admin from ADMIN_EMAIL / ADMIN_PASSWORD if there are no admins yet. */
export async function bootstrapAdmin() {
  const [{ n }] = await sql`select count(*)::int as n from users where role = 'admin' and not disabled`;
  if (n > 0) return;
  if (!config.adminEmail || !config.adminPassword) {
    log.warn("No admin user exists. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env, or run: deno task create-admin <email>");
    return;
  }
  const row = await createUser(config.adminEmail, "admin", { password: config.adminPassword });
  await sql`update users set role = 'admin' where id = ${row.id}`;
  log.info(`created admin user ${config.adminEmail}. Remove ADMIN_PASSWORD from .env now.`);
}

/** A caller acting as a given user (used for workflow runs). */
export async function callerForUser(userId: string | null | undefined): Promise<Caller | null> {
  if (!userId) return null;
  const [row] = await sql`select * from users where id = ${userId} and not disabled`;
  if (!row) return null;
  return { user: userToPublic(row) as Principal, service: false, token: await signUserToken(row as any) };
}

/** Base44 runs scheduled automations as the app owner: WORKFLOW_RUN_AS, else the first admin. */
export async function ownerCaller(): Promise<Caller> {
  const email = (Deno.env.get("WORKFLOW_RUN_AS") ?? "").trim().toLowerCase();
  const [row] = email
    ? await sql`select id from users where lower(email) = ${email} and not disabled`
    : await sql`select id from users where role = 'admin' and not disabled order by created_date limit 1`;
  return (await callerForUser(row?.id)) ?? { user: null, service: true };
}
