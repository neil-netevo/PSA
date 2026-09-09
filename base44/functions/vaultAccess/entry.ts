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
  const combined = b64ToBytes(ciphertext);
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

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const action = body.action;

    // UNLOCK: re-authenticate staff with email + password (admin or technician)
    if (action === "unlock") {
      const { email, password } = body;
      if (!email || !password) {
        return Response.json({ verified: false, error: "Missing credentials" }, { status: 400 });
      }
      const appId = Deno.env.get("BASE44_APP_ID");
      const authRes = await fetch(`https://api.base44.com/api/apps/${appId}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!authRes.ok) {
        return Response.json({ verified: false, error: "Invalid credentials" }, { status: 401 });
      }
      const data = await authRes.json();
      const role = data?.user?.role;
      if (role !== "admin" && role !== "technician") {
        return Response.json({ verified: false, error: "Staff access required" }, { status: 403 });
      }
      return Response.json({ verified: true, email: data.user.email, role });
    }

    // All other actions require an authenticated session
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    if (action === "encrypt") {
      const ciphertext = await encryptPlaintext(body.plaintext || "");
      return Response.json({ ciphertext });
    }

    if (action === "decrypt") {
      const plaintext = await decryptCiphertext(body.ciphertext || "");
      // Audit log every reveal
      waitUntilAudit(base44, user, body.credentialId, body.credentialName, "reveal");
      return Response.json({ plaintext });
    }

    if (action === "copy") {
      // Audit log a copy (no decryption needed — frontend already has plaintext if unlocked)
      waitUntilAudit(base44, user, body.credentialId, body.credentialName, "copy");
      return Response.json({ ok: true });
    }

    return Response.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    console.error("vaultAccess error:", error);
    return Response.json({ error: error.message }, { status: 500 });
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