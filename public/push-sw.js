// Netevo PSA — notifications only. This worker never caches or serves pages (no fetch handler),
// so it can't hold on to an old version of the app.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: "Netevo PSA", body: event.data && event.data.text() }; }
  const actions = (d.actions || []).slice(0, 2).map((a) => ({ action: a.action, title: a.title }));
  event.waitUntil(self.registration.showNotification(d.title || "Netevo PSA", {
    body: d.body || "",
    icon: "/icon-192.png",
    badge: "/favicon-32.png",
    tag: d.tag,
    renotify: !!d.tag,
    requireInteraction: !!d.requireInteraction,
    vibrate: d.kind === "calls" ? [300, 150, 300, 150, 300] : [200],
    actions,
    data: { url: d.url || "/", actions: d.actions || [], act: d.act || null },
  }));
});

async function openUrl(url) {
  const target = new URL(url, self.location.origin).href;
  const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const w of wins) {
    if (new URL(w.url).origin !== self.location.origin) continue;
    try {
      await w.focus();
      if ("navigate" in w) { await w.navigate(target); return; }
    } catch { /* fall through and open a new window */ }
  }
  await self.clients.openWindow(target);
}

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const data = n.data || {};
  n.close();
  if (event.action === "read") {
    event.waitUntil(fetch("/api/push/action", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ t: data.act, action: "read" }), credentials: "include",
    }).catch(() => {}));
    return;
  }
  const a = (data.actions || []).find((x) => x.action === event.action);
  event.waitUntil(openUrl((a && a.url) || data.url || "/"));
});
