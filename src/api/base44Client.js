import { createClient } from "@base44/sdk";
import { wrapEntities } from "@/lib/clickitLock";

// The API lives on the same origin as the app (our own server, see server/README.md).
const client = createClient({
  appId: import.meta.env.VITE_BASE44_APP_ID,
  serverUrl: window.location.origin,
  appBaseUrl: window.location.origin,
  analytics: { enabled: false },
});

// Saves to locked ClickIT records ask for the password and then retry (src/lib/clickitLock.js).
let entities = null;
export const base44 = new Proxy(client, {
  get(t, k) {
    if (k === "entities") {
      const raw = t.entities;
      if (!entities || entities.raw !== raw) entities = { raw, wrapped: wrapEntities(raw) };
      return entities.wrapped;
    }
    return t[k];
  },
});
