import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const apiKey = Deno.env.get('SYNCRO_API_KEY');
    const subdomain = Deno.env.get('SYNCRO_SUBDOMAIN');
    const base = `https://${subdomain}.syncromsp.com/api/v1`;
    const headers = { 'Authorization': apiKey, 'Content-Type': 'application/json' };

    console.log('apiKey set:', !!apiKey, 'subdomain:', subdomain);

    let body = {};
    try { body = await req.json(); } catch(e) {}
    const syncroTicketId = body.syncro_ticket_id || 101840820;

    // Try with api_key as query param (Syncro sometimes needs this)
    const r = await fetch(`${base}/tickets/${syncroTicketId}?api_key=${apiKey}`, { 
      headers: { 'Content-Type': 'application/json' }
    });
    const ticketText = await r.text();
    console.log('ticket status:', r.status, 'first 200 chars:', ticketText.slice(0, 200));

    const r2 = await fetch(`${base}/tickets/${syncroTicketId}/ticket_comments?api_key=${apiKey}`, { 
      headers: { 'Content-Type': 'application/json' }
    });
    const commentsText = await r2.text();
    console.log('comments status:', r2.status, 'first 200 chars:', commentsText.slice(0, 200));

    const ticketObj = ticketText.startsWith('{') ? JSON.parse(ticketText) : null;
    const t = ticketObj?.ticket;
    
    return Response.json({ 
      ticket_all_keys: t ? Object.keys(t) : null,
      comments_inline: t?.comments?.slice(0, 3),
      ticket_comments_inline: t?.ticket_comments?.slice(0, 3),
      comments_2: t?.ticket_comment?.slice(0, 3),
    });
  } catch(e) {
    return Response.json({ error: e.message, stack: e.stack }, { status: 500 });
  }
});