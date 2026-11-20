// News feeds the PSA server reads for the morning IT briefing, so the overnight routine
// gets real articles even when its own sandbox can't open news sites.

export const NEWS_FEEDS: { name: string; cat: string; url: string }[] = [
  { name: 'NCSC', cat: 'security', url: 'https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml' },
  { name: 'BleepingComputer', cat: 'security', url: 'https://www.bleepingcomputer.com/feed/' },
  { name: 'Microsoft Security Blog', cat: 'security', url: 'https://www.microsoft.com/en-us/security/blog/feed/' },
  { name: 'SecurityWeek', cat: 'security', url: 'https://www.securityweek.com/feed/' },
  { name: 'Help Net Security', cat: 'security', url: 'https://www.helpnetsecurity.com/feed/' },
  { name: 'Krebs on Security', cat: 'security', url: 'https://krebsonsecurity.com/feed/' },
  { name: 'MSSP Alert', cat: 'msp', url: 'https://www.msspalert.com/feed' },
  { name: 'The Register', cat: 'uk_it', url: 'https://www.theregister.com/headlines.atom' },
  { name: 'Computer Weekly', cat: 'uk_it', url: 'https://www.computerweekly.com/rss/All-Computer-Weekly-content.xml' },
  { name: 'ITPro', cat: 'uk_it', url: 'https://www.itpro.com/feeds/all' },
  { name: 'UKTN', cat: 'business', url: 'https://www.uktech.news/feed' },
  { name: 'BBC Technology', cat: 'general', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
  { name: 'The Verge', cat: 'new_tech', url: 'https://www.theverge.com/rss/index.xml' },
  { name: 'TechCrunch', cat: 'business', url: 'https://techcrunch.com/feed/' },
  { name: 'Ars Technica', cat: 'new_tech', url: 'https://feeds.arstechnica.com/arstechnica/technology-lab' },
  { name: 'TechRadar', cat: 'new_tech', url: 'https://www.techradar.com/rss' },
  { name: 'ZDNET', cat: 'new_tech', url: 'https://www.zdnet.com/news/rss.xml' },
  { name: 'Microsoft 365 / Copilot Blog', cat: 'vendor', url: 'https://www.microsoft.com/en-us/microsoft-365/blog/feed/' },
  { name: 'Google Workspace Updates', cat: 'vendor', url: 'https://workspaceupdates.googleblog.com/feeds/posts/default' },
  { name: 'Xero Blog', cat: 'vendor', url: 'https://blog.xero.com/feed/' },
];
const KEV_URL = 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';
const UA = 'Mozilla/5.0 (compatible; NetevoPSA-Briefing/1.0)';

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', pound: '£' };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isNaN(n) ? m : String.fromCodePoint(n); }
  return ENT[e.toLowerCase()] ?? m;
});
const text = (s: string) => decode(decode(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (block: string, names: string[]) => {
  for (const n of names) { const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i')); if (m) return m[1]; }
  return '';
};

function parseFeed(xml: string, feed: { name: string; cat: string }) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map((b) => {
    let link = text(tag(b, ['link']));
    if (!link) { const m = b.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i) || b.match(/<link[^>]*href=["']([^"']+)/i); link = m ? decode(m[1]) : ''; }
    const when = new Date(text(tag(b, ['pubDate', 'published', 'updated', 'dc:date'])));
    return {
      source: feed.name, cat: feed.cat,
      title: text(tag(b, ['title'])).slice(0, 250),
      link,
      published: isNaN(when.getTime()) ? null : when.toISOString(),
      summary: text(tag(b, ['description', 'summary', 'content:encoded', 'content'])).slice(0, 400),
    };
  }).filter((i) => i.title && /^https?:\/\//.test(i.link));
}

async function get(url: string) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml, */*' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r;
}

/** Articles published since `since` from every feed, plus CISA's newly added actively exploited vulnerabilities. */
export async function collectNews(since: string, perFeed = 25) {
  const from = new Date(since).getTime();
  const errors: string[] = [];
  const lists = await Promise.all(NEWS_FEEDS.map(async (f) => {
    try {
      const items = parseFeed(await (await get(f.url)).text(), f);
      return items.filter((i) => !i.published || new Date(i.published).getTime() >= from).slice(0, perFeed);
    } catch (e) { errors.push(`${f.name}: ${(e as Error).message}`); return []; }
  }));
  let kev: any[] = [];
  try {
    const j = await (await get(KEV_URL)).json();
    const fromDay = new Date(from).toISOString().slice(0, 10);
    kev = (j.vulnerabilities || []).filter((v: any) => String(v.dateAdded) >= fromDay).map((v: any) => ({
      cve: v.cveID, vendor: v.vendorProject, product: v.product, name: v.vulnerabilityName, added: v.dateAdded, due: v.dueDate,
      ransomware: v.knownRansomwareCampaignUse, action: String(v.requiredAction || '').slice(0, 200),
      link: `https://nvd.nist.gov/vuln/detail/${v.cveID}`,
    }));
  } catch (e) { errors.push(`CISA KEV: ${(e as Error).message}`); }
  const articles = lists.flat().sort((a, b) => String(b.published).localeCompare(String(a.published)));
  return { articles, cisa_kev_added: kev, feeds_checked: NEWS_FEEDS.length, feed_errors: errors };
}
