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

// Mail sent from one of our own addresses (the website contact form, or a customer email
// forwarded to the PSA by staff) is really from the customer whose address is inside it:
// the Reply-To header, then the "Reply-To:", "Email:" or "From:" lines of the form or the
// forwarded message. Returns that address, or '' when the sender is someone else or none is found.
const ADDR_RE = /[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
export function ownDomains(): string[] {
  const extra = (Deno.env.get('OWN_EMAIL_DOMAINS') || '').split(/[,\s]+/);
  return [...new Set([inboundAddress().split('@')[1], ...extra].map(d => (d || '').trim().toLowerCase()).filter(Boolean))];
}
export function customerAddressFor(senderEmail: string, headers: Record<string, unknown> = {}, body = ''): string {
  const own = ownDomains();
  const isOwn = (e: string) => own.some(d => e.endsWith('@' + d) || e.endsWith('.' + d));
  if (!senderEmail || !isOwn(senderEmail.toLowerCase())) return '';
  const firstOutside = (v: unknown) => (String(v ?? '').match(ADDR_RE) || []).map(x => x.toLowerCase()).find(e => !isOwn(e)) || '';
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const fromHeader = firstOutside(h['reply-to']);
  if (fromHeader) return fromHeader;
  // "Reply-To: …", "Email: …", "From: …" (also "E-mail", "Sender", Outlook's "Von"), on its own line
  // or, for an HTML-only email whose text has been flattened, anywhere.
  const LINE_RE = /(?:^|\n|\s)[*>\s]*(reply-to|e-?mail(?: address)?|from|sender|von)\s*:[ \t]*([^\n]{0,200})/gi;
  for (const m of String(body || '').matchAll(LINE_RE)) {
    const found = firstOutside(m[2].slice(0, 120));
    if (found) return found;
  }
  return '';
}
