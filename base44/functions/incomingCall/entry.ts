import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const url = new URL(req.url);

  // Parse body
  let body = {};
  const ct = req.headers.get("content-type") || "";
  try {
    if (ct.includes("application/json")) body = await req.json();
    else if (ct.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      for (const [k, v] of new URLSearchParams(text).entries()) body[k] = v;
    } else if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      for (const [k, v] of fd.entries()) body[k] = v;
    }
  } catch {}

  const action = body.action || url.searchParams.get("action") || "incoming";

  // ── Incoming call (from HiHi or simulate) ──────────────────────────────────
  if (action === "incoming" || action === "simulate") {
    const callerRaw = body.cli || body.from || body.number ||
      url.searchParams.get("cli") || url.searchParams.get("from") ||
      url.searchParams.get("number") || url.searchParams.get("caller");

    if (!callerRaw) return Response.json({ ok: true });

    const from = String(callerRaw).replace(/[\s\-]/g, "");
    console.log(`[incomingCall] from=${from} action=${action}`);

    // Deduplicate: skip if same number was logged in the last 15 seconds
    // Use a filter by 'from' to narrow down quickly
    const recent = await base44.asServiceRole.entities.CLIQueue.filter({ from });
    const cutoff = Date.now() - 15_000;
    const duplicate = recent.find(r => new Date(r.received_at || r.created_date).getTime() > cutoff);
    if (duplicate) {
      console.log(`[incomingCall] Duplicate suppressed for ${from}`);
      return new Response(
        `<!DOCTYPE html><html><head><title>Incoming Call</title><style>body{font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f0f4f8;color:#555;font-size:1rem;}</style></head><body><p>Call logged. Going back...</p><script>setTimeout(function(){window.close();setTimeout(function(){history.back();},200);},1500);<\/script></body></html>`,
        { headers: { "Content-Type": "text/html" } }
      );
    }

    // Use service role — no auth needed (called by HiHi without session)
    await base44.asServiceRole.entities.CLIQueue.create({
      from,
      received_at: new Date().toISOString(),
    });

    console.log(`[incomingCall] CLIQueue record created for ${from}`);

    return new Response(
      `<!DOCTYPE html><html><head><title>Incoming Call</title><style>body{font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f0f4f8;color:#555;font-size:1rem;}</style></head><body><p>Call logged. Going back...</p><script>setTimeout(function(){window.close();setTimeout(function(){history.back();},200);},1500);<\/script></body></html>`,
      { headers: { "Content-Type": "text/html" } }
    );
  }

  // ── Outbound call log (from frontend) ─────────────────────────────────────
  if (action === "outbound") {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const { client_id, phone, contact_name } = body;
    if (!client_id || !phone) return Response.json({ error: "Missing params" }, { status: 400 });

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