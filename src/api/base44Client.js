import { createClient } from "@base44/sdk";

// The API lives on the same origin as the app (our own server, see server/README.md).
export const base44 = createClient({
  appId: import.meta.env.VITE_BASE44_APP_ID,
  serverUrl: window.location.origin,
  appBaseUrl: window.location.origin,
  analytics: { enabled: false },
});
