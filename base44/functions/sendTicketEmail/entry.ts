import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { to, subject, body, ticket_id } = await req.json();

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
  return Response.json({ success: true, id: data.id });
});