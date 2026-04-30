import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { to, message, ticket_id, note_id, client_id } = await req.json();

  if (!to || !to.trim()) {
    return Response.json({ success: false, error: "No recipient phone number provided." }, { status: 400 });
  }

  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_PHONE_NUMBER");

  if (!sid || !token || !from) {
    return Response.json({ success: false, error: "Twilio credentials not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER in Settings → Secrets." });
  }

  const creds = btoa(`${sid}:${token}`);
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { "Authorization": `Basic ${creds}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: message })
  });

  const data = await res.json();
  if (!res.ok) return Response.json({ success: false, error: data.message || "Twilio error" });

  // Auto-log to ClientCommsLog
  const logClientId = client_id || null;
  const doLog = async (cid) => {
    try {
      await base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: cid,
        channel: "SMS",
        direction: "Outbound",
        subject: `SMS to ${to}`,
        body: message || "",
        sent_at: new Date().toISOString(),
        related_entity_type: ticket_id ? "Ticket" : "None",
        related_entity_id: ticket_id || "",
        sent_by: user.full_name || user.email,
        source: "Auto - SMS",
      });
    } catch (e) {
      console.warn("Failed to log comms:", e.message);
    }
  };

  if (logClientId) {
    await doLog(logClientId);
  } else if (ticket_id) {
    try {
      const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: ticket_id });
      const cid = tickets[0]?.client_id;
      if (cid) await doLog(cid);
    } catch (e) {
      console.warn("Failed to resolve ticket client:", e.message);
    }
  }

  return Response.json({ success: true, sid: data.sid });
});