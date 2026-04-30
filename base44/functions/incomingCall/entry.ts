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
    if (formData) for (const [k, v] of formData.entries()) body[k] = v;
  }

  const callerRaw = body.cli || body.from || body.number ||
    url.searchParams.get("cli") || url.searchParams.get("from") ||
    url.searchParams.get("number") || url.searchParams.get("caller");
  const action = body.action || url.searchParams.get("action") || "incoming";

  // --- Incoming call (from HiHi or simulate) ---
  if (action === "incoming" || action === "simulate") {
    if (action === "simulate") {
      const user = await base44.auth.me();
      if (!user || user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!callerRaw) return Response.json({ ok: true });

    const from = callerRaw.toString().replace(/\s+/g, "").replace(/-/g, "");
    console.log(`[incomingCall] action=${action} from=${from}`);

    await base44.asServiceRole.entities.CLIQueue.create({
      from,
      received_at: new Date().toISOString(),
    });

    return Response.json({ ok: true });
  }

  // --- Log outbound call (called from frontend when user clicks a tel: link) ---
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

  return Response.json({ error: "Invalid action" }, { status: 400 });
});