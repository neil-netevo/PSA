import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const url = new URL(req.url);

  // Verify shared secret — this is a phone-system webhook, not a user endpoint
  const webhookSecret = Deno.env.get('INBOUND_WEBHOOK_SECRET');
  if (!webhookSecret) return Response.json({ error: 'Webhook secret not configured' }, { status: 403 });
  const provided = url.searchParams.get('secret') || '';
  if (provided !== webhookSecret) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const callerRaw = url.searchParams.get("cli") ||
                    url.searchParams.get("from") ||
                    url.searchParams.get("number") ||
                    url.searchParams.get("caller");

  if (callerRaw) {
    const from = callerRaw.replace(/\s+/g, "").replace(/-/g, "");
    await base44.asServiceRole.entities.AppSetting.create({
      key: `incoming_call_${Date.now()}`,
      value: JSON.stringify({ from, received_at: new Date().toISOString() }),
      category: "incoming_call",
    });
    console.log("CLI call stored from:", from);
  } else {
    console.log("CLI receive - no caller param. Query:", url.search);
  }

  // Return a self-closing HTML page — browser window opens then closes itself
  return new Response(`<!DOCTYPE html>
<html>
<head><title>CLI</title></head>
<body>
<script>window.close();</script>
</body>
</html>`, {
    headers: { "content-type": "text/html" }
  });
});