// Minimal IPP client: send a PDF straight to a CUPS/IPP printer (Print-Job).
const enc = new TextEncoder();

type Attr = [number, string, string | number];

function ippRequest(op: number, groups: Array<[number, Attr[]]>): Uint8Array {
  const out: number[] = [];
  const u8 = (n: number) => out.push(n & 255);
  const u16 = (n: number) => { u8(n >> 8); u8(n); };
  const str = (s: string) => { const b = enc.encode(s); u16(b.length); out.push(...b); };
  u8(2); u8(0); u16(op); u16(0); u16(1); // version 2.0, operation, request-id 1
  for (const [tag, attrs] of groups) {
    u8(tag);
    for (const [vt, name, value] of attrs) {
      u8(vt); str(name);
      if (typeof value === 'number') { u16(4); u16(value >>> 16); u16(value); } else str(value);
    }
  }
  u8(0x03);
  return new Uint8Array(out);
}

// ipp://host:631/printers/X -> http://host:631/printers/X (ipps -> https)
export function ippHttpUrl(uri: string): string {
  // (URL won't switch ipp: to http: via .protocol, so rewrite the text)
  const m = uri.trim().match(/^(ipps?|https?):\/\/([^/]+)(\/.*)?$/i);
  if (!m) throw new Error('Printer address must look like ipp://host:631/printers/NAME');
  const scheme = m[1].toLowerCase();
  let host = m[2];
  if ((scheme === 'ipp' || scheme === 'ipps') && !/:\d+$/.test(host.replace(/^\[.*\]/, ''))) host += ':631';
  const http = scheme === 'ipps' || scheme === 'https' ? 'https' : 'http';
  return new URL(`${http}://${host}${m[3] || '/'}`).toString();
}

const STATUS: Record<number, string> = {
  0x0400: 'bad request', 0x0401: 'forbidden (printer not shared to this server?)', 0x0402: 'not authenticated',
  0x0406: 'printer not found', 0x040a: 'document format not supported', 0x0500: 'printer internal error',
  0x0506: 'printer not accepting jobs', 0x0507: 'printer busy',
};

export async function ippPrintPdf(printerUri: string, pdf: Uint8Array, opts: { jobName?: string; user?: string; media?: string; copies?: number } = {}) {
  const url = ippHttpUrl(printerUri);
  const job: Attr[] = [];
  if (opts.media) job.push([0x44, 'media', opts.media]);
  if ((opts.copies || 1) > 1) job.push([0x21, 'copies', Math.min(20, Math.floor(opts.copies!))]);
  const head = ippRequest(0x0002, [
    [0x01, [
      [0x47, 'attributes-charset', 'utf-8'],
      [0x48, 'attributes-natural-language', 'en'],
      [0x45, 'printer-uri', printerUri.trim()],
      [0x42, 'requesting-user-name', (opts.user || 'psa').slice(0, 60)],
      [0x42, 'job-name', (opts.jobName || 'PSA label').slice(0, 100)],
      [0x49, 'document-format', 'application/pdf'],
    ]],
    ...(job.length ? [[0x02, job] as [number, Attr[]]] : []),
  ]);
  const full = new Uint8Array(head.length + pdf.length);
  full.set(head); full.set(pdf, head.length);

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/ipp' }, body: full, signal: ctrl.signal });
  } catch (e) {
    throw new Error(`Can't reach the printer at ${url} (${(e as Error).name === 'AbortError' ? 'timed out' : (e as Error).message}). Is the PC on and the printer shared?`);
  } finally { clearTimeout(t); }
  const buf = new Uint8Array(await res.arrayBuffer());
  if (!res.ok || buf.length < 4) throw new Error(`Printer answered HTTP ${res.status}`);
  const status = (buf[2] << 8) | buf[3];
  if (status >= 0x0400) throw new Error(`Printer refused the job: ${STATUS[status] || '0x' + status.toString(16)}`);
  // job-id, if present
  let jobId: number | null = null;
  const name = enc.encode('job-id');
  for (let i = 8; i < buf.length - 12; i++) {
    if (buf[i] === 0x21 && buf[i + 1] === 0 && buf[i + 2] === 6 && name.every((b, k) => buf[i + 3 + k] === b)) {
      jobId = new DataView(buf.buffer).getInt32(i + 11); break;
    }
  }
  return { status, jobId };
}
