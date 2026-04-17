import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, body, from_name = 'ClickIT Services', pdf_url } = await req.json();
    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL');
    const apiKey = Deno.env.get('RESEND_API_KEY');

    const emailPayload = {
      from: `${from_name} <${fromEmail}>`,
      to,
      subject,
      text: body,
    };

    // Add attachment if PDF URL provided
    if (pdf_url) {
      const pdfResponse = await fetch(pdf_url);
      const pdfBuffer = await pdfResponse.arrayBuffer();
      const pdfBytes = new Uint8Array(pdfBuffer);
      let base64Pdf = '';
      for (let i = 0; i < pdfBytes.length; i++) {
        base64Pdf += String.fromCharCode(pdfBytes[i]);
      }
      base64Pdf = btoa(base64Pdf);
      emailPayload.attachments = [{
        filename: 'invoice.pdf',
        content: base64Pdf,
      }];
    }

    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const data = await result.json();
    if (!result.ok) {
      return Response.json({ error: data.message || 'Failed to send email' }, { status: 500 });
    }

    return Response.json({ success: true, id: data.id });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});