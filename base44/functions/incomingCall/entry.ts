import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const url = new URL(req.url);

  // Parse request body
  let body = {};
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    body = await req.json().catch(() => ({}));
  } else if (contentType.includes("application/x-www-form-urlencoded")) {
    const text = await req.text().catch(() => "");
    const params = new URLSearchParams(text);
    for (const [k, v] of params.entries()) body[k] = v;
  } else if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData().catch(() => null);
    if (formData) {
      for (const [k, v] of formData.entries()) body[k] = v;
    }
  }

  // Extract caller from body or query params
  const callerRaw = body.cli || body.from || body.number || url.searchParams.get("cli");
  const action = body.action || url.searchParams.get("action") || "incoming";

  // --- HiHi incoming call (POST with cli parameter) ---
  if (action === "incoming" || (!action && callerRaw)) {
    if (!callerRaw) return Response.json({ ok: true });

    const from = callerRaw.toString().replace(/\s+/g, "").replace(/-/g, "");
    await base44.asServiceRole.entities.AppSetting.create({
      key: `cli_queue_${Date.now()}`,
      value: JSON.stringify({ from, received_at: new Date().toISOString() }),
      category: "cli_queue",
    });

    return Response.json({ ok: true });
  }

  // --- Frontend poll for incoming calls ---
  if (action === "poll") {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const pending = await base44.asServiceRole.entities.AppSetting.filter({ category: "cli_queue" });
    if (pending.length === 0) return Response.json({ calls: [] });

    // Delete immediately
    await Promise.all(pending.map(p => base44.asServiceRole.entities.AppSetting.delete(p.id)));

    const calls = pending.map(p => {
      try { return JSON.parse(p.value); } catch { return null; }
    }).filter(Boolean);

    return Response.json({ calls });
  }

  // --- Admin test call ---
  if (action === "simulate") {
    const user = await base44.auth.me();
    if (!user || user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const from = body.from || "01234567890";
    await base44.asServiceRole.entities.AppSetting.create({
      key: `cli_queue_${Date.now()}`,
      value: JSON.stringify({ from, received_at: new Date().toISOString() }),
      category: "cli_queue",
    });

    return Response.json({ ok: true });
  }

  return Response.json({ error: "Invalid action" }, { status: 400 });
});