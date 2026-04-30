import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { to, subject, body, ticket_id, client_id } = await req.json();

  if (!to || !to.trim()) {
    return Response.json({ success: false, error: "No recipient email address provided." }, { status: 400 });
  }

  const apiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");

  if (!apiKey || !fromEmail) {
    return Response.json({ success: false, error: "Resend credentials not configured. Add RESEND_API_KEY and RESEND_FROM_EMAIL in Settings → Secrets." });
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: fromEmail,
      to: [to],
      subject: subject || "Ticket Update",
      text: body
    })
  });

  if (!res.ok) {
    const err = await res.text();
    return Response.json({ success: false, error: err });
  }

  const data = await res.json();

  // Auto-log to ClientCommsLog if client_id provided
  if (client_id) {
    const resolvedClientId = client_id;
    // If ticket_id but no client_id, try to resolve from ticket
    try {
      await base44.asServiceRole.entities.ClientCommsLog.create({
        client_id: resolvedClientId,
        channel: "Email",
        direction: "Outbound",
        subject: subject || "Ticket Update",
        body: body || "",
        sent_at: new Date().toISOString(),
        related_entity_type: ticket_id ? "Ticket" : "None",
        related_entity_id: ticket_id || "",
        sent_by: user.full_name || user.email,
        source: "Auto - Email",
      });
    } catch (e) {
      console.warn("Failed to log comms:", e.message);
    }
  } else if (ticket_id) {
    // Resolve client_id from ticket
    try {
      const tickets = await base44.asServiceRole.entities.Ticket.filter({ id: ticket_id });
      const cid = tickets[0]?.client_id;
      if (cid) {
        await base44.asServiceRole.entities.ClientCommsLog.create({
          client_id: cid,
          channel: "Email",
          direction: "Outbound",
          subject: subject || "Ticket Update",
          body: body || "",
          sent_at: new Date().toISOString(),
          related_entity_type: "Ticket",
          related_entity_id: ticket_id,
          sent_by: user.full_name || user.email,
          source: "Auto - Email",
        });
      }
    } catch (e) {
      console.warn("Failed to log comms:", e.message);
    }
  }

  return Response.json({ success: true, id: data.id });
});