import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Helper: extract caller number from various payload formats
function extractCaller(body) {
  // Try common field names used by phone systems (HiHi, Twilio, etc.)
  return body.cli || body.CLI ||
         body.caller_id || body.callerid || body.CallerID ||
         body.from || body.From || body.FROM ||
         body.number || body.Number ||
         body.calling_number || body.callingNumber ||
         body.ani || body.ANI ||
         null;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const url = new URL(req.url);

  // --- HiHi GET request (browser popup with query params) ---
  // HiHi opens a browser window: ?cli=07770740994
  if (req.method === "GET") {
    const callerRaw = url.searchParams.get("cli") || url.searchParams.get("from") || url.searchParams.get("number");
    if (callerRaw) {
      const from = callerRaw.replace(/\s+/g, "").replace(/-/g, "");
      await base44.asServiceRole.entities.AppSetting.create({
        key: `incoming_call_${Date.now()}`,
        value: JSON.stringify({ from, received_at: new Date().toISOString() }),
        category: "incoming_call",
      });
      console.log("HiHi GET call stored from:", from);
    } else {
      console.log("HiHi GET call - no cli param. Query:", url.search);
    }
    // Return a blank page so the browser popup is clean
    return new Response("<html><body></body></html>", {
      headers: { "content-type": "text/html" }
    });
  }

  // Parse body — support both JSON and form-encoded (POST)
  let body = {};
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    body = await req.json().catch(() => ({}));
  } else if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const formData = await req.formData().catch(() => null);
    if (formData) {
      for (const [k, v] of formData.entries()) body[k] = v;
    }
  } else {
    const text = await req.text().catch(() => "");
    try {
      body = JSON.parse(text);
    } catch {
      const params = new URLSearchParams(text);
      for (const [k, v] of params.entries()) body[k] = v;
    }
  }

  const { action } = body;

  // --- HiHi / external phone system webhook ---
  // Called with no action field — just a raw call notification
  if (!action || action === "webhook") {
    const callerRaw = extractCaller(body);
    if (!callerRaw) {
      // Log unknown payload for debugging
      console.log("Incoming call webhook - no caller found. Body keys:", Object.keys(body).join(", "));
      return Response.json({ ok: true, debug: "no caller field detected", received: body });
    }

    const from = callerRaw.replace(/\s+/g, "").replace(/-/g, "");

    await base44.asServiceRole.entities.AppSetting.create({
      key: `incoming_call_${Date.now()}`,
      value: JSON.stringify({ from, received_at: new Date().toISOString() }),
      category: "incoming_call",
    });

    console.log("Incoming call stored from:", from);
    return Response.json({ ok: true });
  }

  // --- Frontend poll (requires auth) ---
  if (action === "poll") {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const pending = await base44.asServiceRole.entities.AppSetting.filter({ category: "incoming_call" });

    if (pending.length === 0) return Response.json({ calls: [] });

    // Delete immediately so they only show once
    await Promise.all(pending.map(p => base44.asServiceRole.entities.AppSetting.delete(p.id)));

    const calls = pending.map(p => {
      try { return JSON.parse(p.value); } catch { return null; }
    }).filter(Boolean);

    return Response.json({ calls });
  }

  // --- Admin: simulate a test call ---
  if (action === "simulate") {
    const user = await base44.auth.me();
    if (!user || user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const from = body.from || "01234567890";
    await base44.asServiceRole.entities.AppSetting.create({
      key: `incoming_call_${Date.now()}`,
      value: JSON.stringify({ from, received_at: new Date().toISOString() }),
      category: "incoming_call",
    });

    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
});