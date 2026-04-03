import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

const NETLOCK_URL = Deno.env.get("NETLOCK_RMM_URL")?.replace(/\/$/, "");
const NETLOCK_USER = Deno.env.get("NETLOCK_RMM_USERNAME");
const NETLOCK_PASS = Deno.env.get("NETLOCK_RMM_PASSWORD");

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const results = {};

  // /login returned 400 — try different bodies/content-types
  const loginAttempts = [
    { ct: "application/json", body: JSON.stringify({ username: NETLOCK_USER, password: NETLOCK_PASS }) },
    { ct: "application/json", body: JSON.stringify({ UserName: NETLOCK_USER, Password: NETLOCK_PASS }) },
    { ct: "application/json", body: JSON.stringify({ userName: NETLOCK_USER, password: NETLOCK_PASS }) },
    { ct: "application/json", body: JSON.stringify({ email: NETLOCK_USER, password: NETLOCK_PASS }) },
    { ct: "application/x-www-form-urlencoded", body: `username=${encodeURIComponent(NETLOCK_USER)}&password=${encodeURIComponent(NETLOCK_PASS)}` },
    { ct: "application/x-www-form-urlencoded", body: `UserName=${encodeURIComponent(NETLOCK_USER)}&Password=${encodeURIComponent(NETLOCK_PASS)}` },
  ];

  for (const [i, attempt] of loginAttempts.entries()) {
    try {
      const res = await fetch(`${NETLOCK_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": attempt.ct },
        body: attempt.body,
      });
      const text = await res.text();
      results[`login_attempt_${i}`] = { status: res.status, ct: attempt.ct, body: text.slice(0, 500), headers: Object.fromEntries(res.headers.entries()) };
    } catch (e) {
      results[`login_attempt_${i}`] = { error: e.message };
    }
  }

  // Also check what JS files/API calls the frontend makes
  try {
    const homeRes = await fetch(`${NETLOCK_URL}/`, { method: "GET" });
    const homeText = await homeRes.text();
    // Extract script src references
    const scripts = [...homeText.matchAll(/src="([^"]+)"/g)].map(m => m[1]);
    results["home_scripts"] = scripts;
    results["home_status"] = homeRes.status;
  } catch (e) {
    results["home_error"] = e.message;
  }

  return Response.json({ server: NETLOCK_URL, username_used: NETLOCK_USER, results });
});