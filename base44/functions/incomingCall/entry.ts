import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// This endpoint is polled by the frontend to get any pending incoming calls
// AND can be used as a Twilio webhook to receive calls
// Store pending calls in app settings temporarily

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const body = await req.json().catch(() => ({}));
  const { action } = body;

  // Called by Twilio webhook when a call comes in (no auth required - validated by shared secret)
  if (action === "twilio_webhook") {
    const { From, secret } = body;
    const expectedSecret = Deno.env.get("CLI_WEBHOOK_SECRET") || "cli_secret_123";
    if (secret !== expectedSecret) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!From) return Response.json({ ok: true });

    // Normalize the number - strip spaces, dashes, handle +44 vs 0
    const raw = From.replace(/\s+/g, "").replace(/-/g, "");

    // Store the incoming call in AppSettings with a short TTL key
    await base44.asServiceRole.entities.AppSetting.create({
      key: `incoming_call_${Date.now()}`,
      value: JSON.stringify({ from: raw, received_at: new Date().toISOString() }),
      category: "incoming_call",
    });

    return Response.json({ ok: true });
  }

  // Called by frontend to poll for pending calls (requires auth)
  if (action === "poll") {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    // Get all pending incoming calls
    const pending = await base44.asServiceRole.entities.AppSetting.filter({ category: "incoming_call" });

    if (pending.length === 0) return Response.json({ calls: [] });

    // Delete them immediately so they only show once
    await Promise.all(pending.map(p => base44.asServiceRole.entities.AppSetting.delete(p.id)));

    const calls = pending.map(p => {
      try { return JSON.parse(p.value); } catch { return null; }
    }).filter(Boolean);

    return Response.json({ calls });
  }

  // Called by frontend to simulate a test call (admin only)
  if (action === "simulate") {
    const user = await base44.auth.me();
    if (!user || user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const { from } = body;
    await base44.asServiceRole.entities.AppSetting.create({
      key: `incoming_call_${Date.now()}`,
      value: JSON.stringify({ from: from || "01234567890", received_at: new Date().toISOString() }),
      category: "incoming_call",
    });

    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
});