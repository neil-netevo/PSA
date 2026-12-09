// ClickIT records are locked: the server refuses changes (HTTP 423, code "clickit_locked")
// until the person unlocks with their password, which lasts 15 minutes. Saves that hit the
// lock ask for the password (ClickitUnlockHost) and then go through on their own.
import { useEffect, useState } from "react";

let until = 0;                // ms; when the unlock ends
let pending = [];             // saves waiting for the password: { resolve, reject }
let asking = null;            // { reason } while the password box is open
const subs = new Set();
const emit = () => subs.forEach((f) => f());

const api = () => import("@/api/base44Client").then((m) => m.base44);

export function isClickitLockError(e) {
  const status = e?.status || e?.response?.status;
  const code = e?.data?.code || e?.response?.data?.code || e?.code;
  return status === 423 || code === "clickit_locked" || /ClickIT record, so it's locked/.test(String(e?.message || ""));
}

export function clickitUnlocked() { return until > Date.now(); }

export async function refreshClickitLock() {
  try {
    const b = await api();
    const r = await b.functions.invoke("clickitUnlock", { action: "status" });
    until = r.data?.unlocked_until ? Date.parse(r.data.unlocked_until) : 0;
  } catch { /* leave as is */ }
  emit();
}

/** Opens the password box; resolves once unlocked, rejects if the person cancels. */
export function requestClickitUnlock(reason = "") {
  if (clickitUnlocked()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    pending.push({ resolve, reject });
    if (!asking) asking = { reason };
    emit();
  });
}

export async function unlockClickit(password) {
  const b = await api();
  const r = await b.functions.invoke("clickitUnlock", { action: "unlock", password, reason: asking?.reason || "" });
  if (!r.data?.unlocked_until) throw new Error(r.data?.error || "Couldn't unlock");
  until = Date.parse(r.data.unlocked_until);
  const p = pending; pending = []; asking = null;
  p.forEach((x) => x.resolve());
  emit();
}

export function cancelClickitUnlock() {
  const p = pending; pending = []; asking = null;
  const err = new Error("ClickIT records are locked. Nothing was changed.");
  err.cancelled = true;
  p.forEach((x) => x.reject(err));
  emit();
}

export async function lockClickit() {
  until = 0; emit();
  try { const b = await api(); await b.functions.invoke("clickitUnlock", { action: "lock" }); } catch { /* ignore */ }
}

/** React: { unlocked, until, asking } kept up to date (ticks every 20 s while unlocked). */
export function useClickitLock() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    subs.add(f);
    const t = setInterval(() => { if (until && until <= Date.now()) { until = 0; } f(); }, 20000);
    return () => { subs.delete(f); clearInterval(t); };
  }, []);
  return { unlocked: clickitUnlocked(), until, asking };
}

const WRITES = new Set(["update", "delete", "bulkUpdate", "updateMany", "deleteMany"]);

/** Wraps base44.entities so a save that hits the lock asks for the password, then retries once. */
export function wrapEntities(raw) {
  const cache = new Map();
  return new Proxy(raw, {
    get(t, name) {
      const h = t[name];
      if (!h || typeof name !== "string" || typeof h !== "object") return h;
      if (cache.has(name) && cache.get(name).h === h) return cache.get(name).p;
      const p = new Proxy(h, {
        get(ht, m) {
          const f = ht[m];
          if (typeof f !== "function") return f;
          if (!WRITES.has(m)) return f.bind(ht);
          return async (...args) => {
            try { return await f.apply(ht, args); } catch (e) {
              if (!isClickitLockError(e)) throw e;
              await requestClickitUnlock(`${name} ${m}`);
              return await f.apply(ht, args);
            }
          };
        },
      });
      cache.set(name, { h, p });
      return p;
    },
  });
}
