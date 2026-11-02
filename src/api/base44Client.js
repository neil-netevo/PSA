import { createClient } from "@base44/sdk";

// Self-hosted build (VITE_SELF_HOSTED=true): the API lives on the same origin as the app.
const selfHosted = import.meta.env.VITE_SELF_HOSTED === "true";

export const base44 = selfHosted
  ? createClient({
      appId: import.meta.env.VITE_BASE44_APP_ID,
      serverUrl: window.location.origin,
      appBaseUrl: window.location.origin,
      analytics: { enabled: false },
    })
  : createClient({
      appId: import.meta.env.VITE_BASE44_APP_ID
    });
