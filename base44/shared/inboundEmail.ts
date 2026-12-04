// The address clients email (and reply to) to reach the PSA. Mail to it is forwarded
// to Resend's receiving address, and Resend posts it to receiveInboundEmail.
export function inboundAddress(): string {
  return (Deno.env.get('INBOUND_EMAIL_ADDRESS') || 'psa@netevo.co.uk').trim();
}

// Out-of-office replies, bounces and other machine mail: never open a ticket or reply.
export function isAutomatedEmail(from: string, subject: string, headers: Record<string, string> = {}): boolean {
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), String(v ?? '').toLowerCase()]));
  if (h['auto-submitted'] && h['auto-submitted'] !== 'no') return true;
  if (h['x-autoreply'] || h['x-autorespond'] || h['x-auto-response-suppress']?.includes('all')) return true;
  if (['bulk', 'junk', 'list', 'auto_reply'].includes(h['precedence'] || '')) return true;
  if (/\b(mailer-daemon|postmaster|no-?reply|do-?not-?reply)\b/i.test(from)) return true;
  return /^(auto(matic)?[ -]?reply|out of (the )?office|undeliverable|undelivered mail|delivery status notification|mail delivery (failed|subsystem)|returned mail)/i.test(String(subject || '').trim());
}
