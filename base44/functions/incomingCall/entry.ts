import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function closeHtml() {
  return `<!DOCTYPE html><html><head><title>Incoming Call</title></head><body>
<script>window.close();setTimeout(function(){history.back();},300);<\/script>
</body></html>`;
}

function callHtml(from) {
  return `<!DOCTYPE html><html><head><title>Incoming Call</title>
<style>body{font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f0f4f8;color:#555;font-size:1rem;}</style>
</head><body><p>Call logged from ${from}. You can close this window.</p>
<script>
(function(){
  var key = 'cli_lock_' + '${from}';
  var now = Date.now();
  var last = parseInt(localStorage.getItem(key) || '0', 10);
  if (now - last < 10000) {
    // Duplicate tab — redirect away
    setTimeout(function(){ window.location.href = 'about:blank'; }, 500);
    return;
  }
  localStorage.setItem(key, String(now));
  // Try to close, fall back to blank if it fails (browser security)
  setTimeout(function(){ 
    try { window.close(); } catch(e) {}
    setTimeout(function(){ window.location.href = 'about:blank'; }, 200);
  }, 1500);
})();
<\/script>
</body></html>`;
}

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

    // Create CLIQueue record — CLIPopup component will handle UI display
    const received_at = new Date().toISOString();
    await base44.asServiceRole.entities.CLIQueue.create({ from, received_at });
    console.log(`[incomingCall] CLIQueue record created for ${from}`);

    // Log to ClientCommsLog server-side using service role (no auth dependency)
    try {
      function normalizePhone(num) {
        let n = String(num).replace(/\D/g, "");
        if (n.startsWith("44") && n.length >= 12) n = "0" + n.slice(2);
        return n;
      }
      const normFrom = normalizePhone(from);
      const clients = await base44.asServiceRole.entities.Client.list('company_name', 2000);
      const matched = clients.find(c =>
        [c.phone, c.mobile, c.home_phone, c.caller_id].some(f => f && normalizePhone(f) === normFrom)
      );
      if (matched) {
        await base44.asServiceRole.entities.ClientCommsLog.create({
          client_id: matched.id,
          channel: "Phone Call",
          direction: "Inbound",
          subject: `Inbound call from ${from}`,
          body: `Inbound call received from ${from}`,
          sent_at: received_at,
          contact_name: matched.company_name,
          source: "Auto - Phone",
        });
      } else {
        await base44.asServiceRole.entities.ClientCommsLog.create({
          channel: "Phone Call",
          direction: "Inbound",
          subject: `Inbound call from unknown number: ${from}`,
          body: `Inbound call received from unrecognised number ${from}. No matching client found.`,
          sent_at: received_at,
          contact_name: "Unknown Caller",
          source: "Auto - Phone",
        });
      }
    } catch (e) {
      console.error("[incomingCall] ClientCommsLog error:", e.message);
    }

    return Response.json({ ok: true });
  }

  // ── Outbound call log (from frontend) ─────────────────────────────────────
  if (action === "outbound") {
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const { client_id, phone, contact_name } = body;
    if (!client_id || !phone) return Response.json({ error: "Missing params" }, { status: 400 });

    // Log the outbound call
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

    // Suppress any CLI popup for this number — acknowledge pending CLIQueue entries
    // (phone systems sometimes fire an incoming webhook for outbound dials too)
    try {
      const normalised = String(phone).replace(/[\s\-]/g, "");
      const pending = await base44.asServiceRole.entities.CLIQueue.filter({ status: "pending" });
      const matches = pending.filter(q => String(q.from).replace(/[\s\-]/g, "") === normalised);
      await Promise.all(matches.map(q =>
        base44.asServiceRole.entities.CLIQueue.update(q.id, { status: "acknowledged" })
      ));
    } catch (_) {}

    return Response.json({ ok: true });
  }

  // Twilio sends status callbacks (CallStatus=completed, etc.) — just acknowledge them
  if (body.CallStatus || body.CallSid || url.searchParams.get("CallSid")) {
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Invalid action" }, { status: 400 });
});