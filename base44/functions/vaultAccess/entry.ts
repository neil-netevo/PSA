import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { secrets, waitUntil } from 'base44:runtime';

const enc = new TextEncoder();
const dec = new TextDecoder();

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

function bytesToB64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getKey() {
  const keyHex = secrets.get("VAULT_ENCRYPTION_KEY");
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("VAULT_ENCRYPTION_KEY not configured (needs 64-char hex)");
  }
  return crypto.subtle.importKey("raw", hexToBytes(keyHex), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function getHmacKey() {
  const keyHex = secrets.get("VAULT_ENCRYPTION_KEY");
  if (!keyHex || keyHex.length !== 64) {
    throw new Error("VAULT_ENCRYPTION_KEY not configured (needs 64-char hex)");
  }
  return crypto.subtle.importKey("raw", hexToBytes(keyHex), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function encryptPlaintext(plaintext) {
  if (!plaintext) return "";
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext));
  const combined = new Uint8Array(12 + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), 12);
  return bytesToB64(combined);
}

async function decryptCiphertext(ciphertext) {
  if (!ciphertext) return "";
  // Backwards compat: legacy plaintext values (not base64 / not valid AES-GCM) return as-is
  const key = await getKey();
  let combined;
  try {
    combined = b64ToBytes(ciphertext);
  } catch (_) {
    return ciphertext; // not base64 -> legacy plaintext
  }
  if (combined.length < 13) return ciphertext; // too short to be valid
  const iv = combined.slice(0, 12);
  const cipher = combined.slice(12);
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
    return dec.decode(plain);
  } catch (_) {
    // Not a valid ciphertext (legacy plaintext) — return original
    return ciphertext;
  }
}

// Short-lived signed capability token proving the user re-authenticated (unlocked).
// Format: base64(payload).base64(HMAC-SHA256(payload))  where payload = "userId|email|expiresAt"
const TOKEN_TTL_MS = 15 * 60 * 1000;

async function makeCapabilityToken(user) {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = `${user.id}|${user.email}|${exp}`;
  const key = await getHmacKey();
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  return `${btoa(payload)}.${bytesToB64(sig)}`;
}

async function verifyCapabilityToken(token, user) {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot < 0) return false;
  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  let payload;
  try {
    payload = atob(payloadB64);
  } catch (_) {
    return false;
  }
  const key = await getHmacKey();
  const expectedSig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  let sig;
  try {
    sig = b64ToBytes(sigB64);
  } catch (_) {
    return false;
  }
  if (sig.length !== expectedSig.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig[i] ^ expectedSig[i];
  if (diff !== 0) return false;
  const parts = payload.split("|");
  if (parts.length !== 3) return false;
  const [uid, email, expStr] = parts;
  const exp = parseInt(expStr, 10);
  if (!exp || exp < Date.now()) return false;
  if (uid !== user.id || email !== user.email) return false;
  return true;
}

// In-memory rate limiter for unlock attempts (persists across requests on the same isolate)
const unlockAttempts = new Map<string, number[]>();
const MAX_UNLOCK_ATTEMPTS = 5;
const UNLOCK_WINDOW_MS = 5 * 60 * 1000;

function checkUnlockRateLimit(key: string): boolean {
  const now = Date.now();
  const arr = (unlockAttempts.get(key) || []).filter((t) => now - t < UNLOCK_WINDOW_MS);
  if (arr.length >= MAX_UNLOCK_ATTEMPTS) {
    unlockAttempts.set(key, arr);
    return false;
  }
  arr.push(now);
  unlockAttempts.set(key, arr);
  return true;
}

const VAULT_ROLES = new Set(["admin", "technician"]);
const CRED_WRITE_ROLES = new Set(["admin", "manager", "technician"]);

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const action = body.action;

    // UNLOCK: re-authenticate staff with email + password (admin or technician).
    // Requires an existing session (re-auth) and is rate-limited to prevent brute force.
    if (action === "unlock") {
      const sessionUser = await base44.auth.me();
      if (!sessionUser) return Response.json({ verified: false, error: "Unauthorized" }, { status: 401 });

      const { email, password } = body;
      if (!email || !password) {
        return Response.json({ verified: false, error: "Missing credentials" }, { status: 400 });
      }
      // Re-authenticate self only — prevents trying other accounts' passwords via this endpoint
      if (email !== sessionUser.email) {
        return Response.json({ verified: false, error: "Re-authenticate your own account" }, { status: 403 });
      }
      if (!checkUnlockRateLimit(email)) {
        return Response.json({ verified: false, error: "Too many attempts. Try again later." }, { status: 429 });
      }
      try {
        const result = await base44.auth.loginViaEmailPassword(email, password);
        const role = result?.user?.role;
        if (!VAULT_ROLES.has(role)) {
          return Response.json({ verified: false, error: "Staff access required" }, { status: 403 });
        }
        const token = await makeCapabilityToken(result.user);
        return Response.json({ verified: true, email: result.user.email, role, token });
      } catch (_) {
        return Response.json({ verified: false, error: "Invalid credentials" }, { status: 401 });
      }
    }

    // All other actions require an authenticated session
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    if (action === "encrypt") {
      if (!CRED_WRITE_ROLES.has(user.role)) {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
      const ciphertext = await encryptPlaintext(body.plaintext || "");
      return Response.json({ ciphertext });
    }

    if (action === "decrypt") {
      if (!VAULT_ROLES.has(user.role)) {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
      if (!(await verifyCapabilityToken(body.vault_token, user))) {
        return Response.json({ error: "Vault locked — re-authenticate to reveal" }, { status: 401 });
      }
      // Decrypt only a stored credential the caller can read (entity rls applies via the
      // user's own client) — never caller-supplied ciphertext, so this can't be used to
      // decrypt values lifted from elsewhere.
      const cred = await loadReadableCredential(base44, body.credentialId);
      if (!cred) return Response.json({ error: "Credential not found" }, { status: 404 });
      const plaintext = await decryptCiphertext(cred.encrypted_password || "");
      // Audit log every reveal
      waitUntilAudit(base44, user, cred.id, cred.name, "reveal");
      return Response.json({ plaintext });
    }

    if (action === "copy") {
      if (!VAULT_ROLES.has(user.role)) {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
      if (!(await verifyCapabilityToken(body.vault_token, user))) {
        return Response.json({ error: "Vault locked — re-authenticate to copy" }, { status: 401 });
      }
      // Audit log a copy (frontend already has plaintext if unlocked)
      const cred = await loadReadableCredential(base44, body.credentialId);
      if (!cred) return Response.json({ error: "Credential not found" }, { status: 404 });
      waitUntilAudit(base44, user, cred.id, cred.name, "copy");
      return Response.json({ ok: true });
    }

    if (action === "migrate") {
      if (user.role !== "admin") {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
      const creds = await base44.asServiceRole.entities.SecureCredential.list("-created_date", 10000);
      let migrated = 0;
      let skipped = 0;
      for (const c of creds) {
        const val = c.encrypted_password;
        if (!val) { skipped++; continue; }
        const attempted = await decryptCiphertext(val);
        if (attempted === val) {
          // Plaintext (not a valid ciphertext) — encrypt it
          const ct = await encryptPlaintext(val);
          await base44.asServiceRole.entities.SecureCredential.update(c.id, { encrypted_password: ct });
          migrated++;
        } else {
          skipped++;
        }
      }
      return Response.json({ migrated, skipped, total: creds.length });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("vaultAccess error:", error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

async function loadReadableCredential(base44, id) {
  if (!id || typeof id !== "string") return null;
  try {
    return await base44.entities.SecureCredential.get(id);
  } catch (_) {
    return null;
  }
}

function waitUntilAudit(base44, user, credentialId, credentialName, verb) {
  waitUntil(base44.asServiceRole.entities.AuditLog.create({
    entity_type: "SecureCredential",
    entity_id: credentialId || "unknown",
    action: "view",
    changed_by: user.email,
    changed_at: new Date().toISOString(),
    summary: `${verb === "reveal" ? "Revealed" : "Copied"} credential "${credentialName || ""}"`
  }).catch(e => console.error("audit log failed:", e)));
}