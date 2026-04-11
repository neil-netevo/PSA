import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { to, subject, body, ticket_id } = await req.json();

  const apiKey = Deno.env.get("SENDGRID_API_KEY");
  const fromEmail = Deno.env.get("SENDGRID_FROM_EMAIL");

  if (!apiKey || !fromEmail) {
    return Response.json({ success: false, error: "SendGrid credentials not configured. Add SENDGRID_API_KEY and SENDGRID_FROM_EMAIL in Settings → Secrets." });
  }

  const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: to }] }],
      from: { email: fromEmail },
      subject: subject || `Ticket Update`,
      content: [{ type: "text/plain", value: body }]
    })
  });

  if (!res.ok) {
    const err = await res.text();
    return Response.json({ success: false, error: err });
  }

  return Response.json({ success: true });
});