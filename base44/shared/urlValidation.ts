/**
 * SSRF protection: validate URLs before fetching them server-side.
 * Blocks private/localhost/metadata IPs; requires http/https scheme.
 */

export function isSafeFetchUrl(urlStr: string): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  let parsed: URL;
  try { parsed = new URL(urlStr); } catch { return false; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  // Block localhost variants
  if (['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(host)) return false;
  // Block cloud metadata endpoints
  if (host === '169.254.169.254' || host === '169.254.170.2') return false;
  // Block private IP ranges
  if (/^(10\.|192\.168\.|169\.254\.)/.test(host)) return false;
  if (/^172\.(1[6-9]|2[0-9]|3[01])\./.test(host)) return false;
  // Block IPv6 ULA / link-local
  if (/^(fe80:|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:)/i.test(host)) return false;
  // Block internal TLDs
  if (host.endsWith('.local') || host.endsWith('.internal')) return false;
  return true;
}

/** Escape HTML to prevent injection in server-built email bodies. */
export function escapeHtml(str: string): string {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}