// Phone / desktop notifications (Web Push) — see server/lib/push.ts.

const token = () => { try { return localStorage.getItem("base44_access_token") || localStorage.getItem("token") || ""; } catch { return ""; } };

async function api(path, body) {
  const r = await fetch(`/api/push/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(token() ? { authorization: `Bearer ${token()}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || data.error || `Server said ${r.status}`);
  return data;
}

const b64ToBytes = (b64) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;

/** What this browser can do: "ok", "needs-home-screen" (iPhone), "blocked", or "unsupported". */
export function pushSupport() {
  if (!window.isSecureContext) return "insecure";
  if (isIOS() && !isStandalone()) return "needs-home-screen";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return "ok";
}

export function deviceName() {
  const ua = navigator.userAgent;
  const os = /android/i.test(ua) ? "Android" : isIOS() ? "iPhone/iPad" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "Device";
  const br = /edg\//i.test(ua) ? "Edge" : /samsungbrowser/i.test(ua) ? "Samsung Internet" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Browser";
  return `${os} · ${br}${isStandalone() ? " (app)" : ""}`;
}

async function registration() {
  const reg = await navigator.serviceWorker.register("/push-sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  return reg;
}

/** This browser's current subscription, if it has one. */
export async function currentSubscription() {
  if (pushSupport() === "unsupported" || pushSupport() === "insecure") return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? await reg.pushManager.getSubscription() : null;
}

export async function enablePush(prefs) {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(perm === "denied" ? "Notifications are blocked for this site in the browser settings." : "Notifications weren't allowed.");
  const reg = await registration();
  const { publicKey } = await api("key");
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with different keys can't receive our pushes: replace it.
  const want = b64ToBytes(publicKey);
  const have = sub?.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
  if (sub && have && (have.length !== want.length || have.some((b, i) => b !== want[i]))) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  await api("subscribe", { subscription: sub.toJSON(), device: deviceName(), prefs });
  return sub;
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (sub) {
    await api("unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
}

export const removeDevice = (endpoint) => api("unsubscribe", { endpoint });
export const savePrefs = (endpoint, prefs) => api("prefs", { endpoint, prefs });
export const listDevices = () => api("devices");
export const sendTest = () => api("test", {});

/** Keep the worker registered (and the server's record fresh) on every visit once it's turned on. */
export async function refreshPush() {
  try {
    const sub = await currentSubscription();
    if (sub && Notification.permission === "granted") await registration();
  } catch { /* ignore */ }
}
