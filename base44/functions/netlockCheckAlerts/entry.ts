import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { checkAlertRules } from '../../shared/netlockPsa.ts';

// RMM → Alert Rules ("Run now") and the NetLock Alert Check workflow.
const env = (k: string) => (Deno.env.get(k) || '').trim();

async function sendEmail(to: string, subject: string, html: string) {
  const key = env('RESEND_API_KEY');
  if (!key) return;
  const addr = env('RESEND_FROM_EMAIL');
  const name = env('RESEND_FROM_NAME');
  const from = name && !addr.includes('<') ? `${name} <${addr}>` : addr;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: to.split(/[,;]\s*/).filter(Boolean), subject, html }),
  });
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return Response.json(await checkAlertRules(base44, sendEmail));
  } catch (e) {
    return Response.json({ success: false, error: (e as Error).message }, { status: 500 });
  }
});
