import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow scheduled (no-user) calls; block non-admin direct HTTP calls
    const authUser = await base44.auth.me().catch(() => null);
    if (authUser && authUser.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const url = Deno.env.get("NETLOCK_RMM_URL")?.replace(/\/$/, "");
    const user = Deno.env.get("NETLOCK_RMM_USERNAME");
    const pass = Deno.env.get("NETLOCK_RMM_PASSWORD");

    if (!url) return Response.json({ error: "NETLOCK_RMM_URL not set" }, { status: 500 });

    // Try fetching the root URL to see what we get
    const results = {};
    
    // Try root
    try {
      const res = await fetch(`${url}/`, { method: "GET" });
      results.root = { status: res.status, body: (await res.text()).slice(0, 500) };
    } catch (e) {
      results.root = { error: e.message };
    }

    // Try /api
    try {
      const res = await fetch(`${url}/api`, { method: "GET" });
      results.api = { status: res.status, body: (await res.text()).slice(0, 500) };
    } catch (e) {
      results.api = { error: e.message };
    }

    // Try /api/auth/login with credentials
    try {
      const res = await fetch(`${url}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: user, password: pass }),
      });
      results.authLogin = { status: res.status, body: (await res.text()).slice(0, 500) };
    } catch (e) {
      results.authLogin = { error: e.message };
    }

    // Try /api/login with credentials
    try {
      const res = await fetch(`${url}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: user, password: pass }),
      });
      results.login = { status: res.status, body: (await res.text()).slice(0, 500) };
    } catch (e) {
      results.login = { error: e.message };
    }

    // Try basic auth on /api/devices
    try {
      const res = await fetch(`${url}/api/devices`, {
        method: "GET",
        headers: { "Authorization": `Basic ${btoa(user + ":" + pass)}` },
      });
      results.devicesBasic = { status: res.status, body: (await res.text()).slice(0, 500) };
    } catch (e) {
      results.devicesBasic = { error: e.message };
    }

    return Response.json({ url, user: !!user, pass: !!pass, results });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
});