import { createClient } from "@base44/sdk";

export const base44 = createClient({
  appId: typeof import.meta !== "undefined" ? import.meta.env.VITE_BASE44_APP_ID : ""
});