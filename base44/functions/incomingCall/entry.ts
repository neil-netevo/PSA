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
    await base44.asServiceRole.entities.CLIQueue.create({
      from,
      received_at: new Date().toISOString(),
    });

    // Try to match a client by phone number and log the call
    try {
      const allClients = await base44.asServiceRole.entities.Client.list();
      const normalizePhone = (p) => {
        if (!p) return "";
        let n = p.replace(/\D/g, "");
        if (n.startsWith("44") && n.length === 12) n = "0" + n.slice(2);
        return n;
      };
      const normFrom = normalizePhone(from);
      const matched = allClients.find(c =>
        [c.phone, c.mobile, c.home_phone, c.caller_id].some(f => f && normalizePhone(f) === normFrom)
      );
      if (matched) {
        await base44.asServiceRole.entities.ClientCommsLog.create({
          client_id: matched.id,
          channel: "Phone Call",
          direction: "Inbound",
          subject: `Inbound call from ${from}`,
          body: "",
          sent_at: new Date().toISOString(),
          contact_name: from,
          related_entity_type: "None",
          source: "Auto - Phone",
        });
      }
    } catch (e) {
      console.warn("Failed to log inbound call comms:", e.message);
    }

    return Response.json({ ok: true });
  }

  // --- Frontend poll for incoming calls ---
  if (action === "poll") {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const pending = await base44.asServiceRole.entities.CLIQueue.list();
    if (pending.length === 0) return Response.json({ calls: [] });

    // Delete immediately
    await Promise.all(pending.map(p => base44.asServiceRole.entities.CLIQueue.delete(p.id)));

    const calls = pending.map(p => ({
      from: p.from,
      received_at: p.received_at,
    }));

    return Response.json({ calls });
  }

  // --- Log outbound call ---
  if (action === "outbound") {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const { client_id, phone, contact_name } = body;
    if (!client_id || !phone) return Response.json({ error: "client_id and phone required" }, { status: 400 });

    await base44.asServiceRole.entities.ClientCommsLog.create({
      client_id,
      channel: "Phone Call",
      direction: "Outbound",
      subject: `Outbound call to ${phone}`,
      body: "",
      sent_at: new Date().toISOString(),
      sent_by: user.full_name || user.email,
      contact_name: contact_name || phone,
      related_entity_type: "None",
      source: "Auto - Phone",
    });

    return Response.json({ ok: true });
  }

  // --- Admin test call ---
  if (action === "simulate") {
    const user = await base44.auth.me();
    if (!user || user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });

    const from = body.from || "01234567890";
    await base44.asServiceRole.entities.CLIQueue.create({
      from,
      received_at: new Date().toISOString(),
    });

    return Response.json({ ok: true });
  }

  return Response.json({ error: "Invalid action" }, { status: 400 });
});