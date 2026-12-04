// Microsoft update briefs: spots new Windows and Microsoft 365 Apps updates from Microsoft's own
// release pages, has Claude list every change in plain English with how to undo it, and finds which
// managed devices (NetLock) have the update, so it can be removed from one device if a client wants.
//
// Sources (public, no sign-in):
//   Windows 11 / 10 release history tables on learn.microsoft.com (KB, type B/D/OOB, date, build)
//   The KB article itself on support.microsoft.com (the full change list)
//   Office release feed (clients.config.office.net) and the channel release notes on learn.microsoft.com
//   MSRC security update guide (CVE counts for Patch Tuesday)
import { apiGetAll } from './netlockApi.ts';

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; NetevoPSA/1.0; +https://portal.netevo.co.uk)' };
const WIN_PAGES = [
  { family: 'Windows 11', url: 'https://learn.microsoft.com/en-us/windows/release-health/windows11-release-information' },
  { family: 'Windows 10', url: 'https://learn.microsoft.com/en-us/windows/release-health/release-information' },
];
const OFFICE_FEED = 'https://clients.config.office.net/releases/v1.0/OfficeReleases';
// Office channels: the feed's channelId → the release notes page.
export const OFFICE_CHANNELS: Record<string, { name: string; notes: string }> = {
  Current: { name: 'Current Channel', notes: 'https://learn.microsoft.com/en-us/officeupdates/current-channel' },
  MonthlyEnterprise: { name: 'Monthly Enterprise Channel', notes: 'https://learn.microsoft.com/en-us/officeupdates/monthly-enterprise-channel' },
  SemiAnnual: { name: 'Semi-Annual Enterprise Channel', notes: 'https://learn.microsoft.com/en-us/officeupdates/semi-annual-enterprise-channel' },
};
const DAY = 86_400_000;

export type MsSettings = {
  enabled: boolean;
  auto_post: boolean;              // make a draft client post for the updates below
  post_types: string[];            // B (Patch Tuesday), OOB (urgent fix), D (optional preview), feature (new Office version)
  office_channels: string[];
  only_our_versions: boolean;      // Windows: only versions running on NetLock devices
};
export const DEFAULT_MS_SETTINGS: MsSettings = { enabled: true, auto_post: true, post_types: ['B', 'OOB', 'feature', 'service'], office_channels: ['Current'], only_our_versions: true };

export async function loadMsSettings(sr: any): Promise<MsSettings> {
  const [row] = await sr.entities.AppSetting.filter({ category: 'ms_updates', key: 'config' }).catch(() => []);
  let v: any = {};
  try { v = row?.value ? JSON.parse(row.value) : {}; } catch { /* default */ }
  return { ...DEFAULT_MS_SETTINGS, ...v };
}
export async function saveMsSettings(sr: any, s: Partial<MsSettings>) {
  const cur = await loadMsSettings(sr);
  const next: MsSettings = {
    enabled: s.enabled ?? cur.enabled, auto_post: s.auto_post ?? cur.auto_post,
    post_types: Array.isArray(s.post_types) ? s.post_types.filter((t) => ['B', 'D', 'OOB', 'feature', 'fixes', 'service'].includes(t)) : cur.post_types,
    office_channels: Array.isArray(s.office_channels) ? s.office_channels.filter((c) => OFFICE_CHANNELS[c]) : cur.office_channels,
    only_our_versions: s.only_our_versions ?? cur.only_our_versions,
  };
  const [row] = await sr.entities.AppSetting.filter({ category: 'ms_updates', key: 'config' }).catch(() => []);
  if (row) await sr.entities.AppSetting.update(row.id, { value: JSON.stringify(next) });
  else await sr.entities.AppSetting.create({ category: 'ms_updates', key: 'config', value: JSON.stringify(next) });
  return next;
}

async function getText(url: string, accept = 'text/html') {
  const r = await fetch(url, { headers: { ...UA, accept }, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname}: ${r.status}`);
  return await r.text();
}

/** Readable text from a Microsoft page: the article only, headings and list items on their own lines. */
export function htmlToText(h: string) {
  const main = h.match(/<article[\s\S]*?<\/article>/i)?.[0] || h.match(/<main[\s\S]*?<\/main>/i)?.[0] || h;
  return main.replace(/<(script|style|nav|footer)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(h[1-6]|li|p|tr|br|div)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&#8217;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

export type Release = {
  key: string; kind: 'windows' | 'm365' | 'm365svc'; title: string; product: string; versions: string[]; builds: string[];
  update_type: string; month?: string; release_date: string; kb?: string; url: string;
  channel?: string; release_version?: string; previous_build?: string;
};

/** Every Windows 11 and 10 update in Microsoft's release history tables, one per KB. */
export async function windowsReleases(sinceDays = 60): Promise<Release[]> {
  const since = new Date(Date.now() - sinceDays * DAY).toISOString().slice(0, 10);
  const byKb = new Map<string, Release>();
  for (const pg of WIN_PAGES) {
    const html = await getText(pg.url);
    // Each "<strong>Version 26H2 (OS build 26300)</strong>" is followed (after notes) by its historyTable_N.
    const heads = [...html.matchAll(/<strong>\s*Version\s+([^<(]+?)\s*(?:\(RTM\)\s*)?\(OS build (\d+)\)\s*<\/strong>/gi)];
    const sections = heads.map((h, k) => {
      const chunk = html.slice(h.index!, heads[k + 1]?.index ?? html.length);
      return [h[0], h[1], h[2], chunk.match(/<table[^>]*id="historyTable_\d+"[^>]*>([\s\S]*?)<\/table>/i)?.[1] || ''];
    }).filter((x) => x[3]);
    for (const m of sections) {
      const version = `${pg.family} ${m[1].trim()}`;
      for (const row of m[3].matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
        const tds = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => x[1]);
        if (tds.length < 5) continue;
        const txt = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        const [servicing, type, date, build] = tds.slice(0, 4).map(txt);
        const kb = txt(tds[4]).match(/KB\d{6,8}/)?.[0];
        const url = tds[4].match(/href="([^"]+)"/)?.[1] || (kb ? `https://support.microsoft.com/help/${kb.slice(2)}` : '');
        if (!kb || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < since) continue;
        if (/LTS/i.test(servicing) && !/General/i.test(servicing)) continue;   // LTSC-only rows: not our clients
        const t = type.match(/\b(B|D|OOB)\b/)?.[1] || (/hotpatch/i.test(type) ? 'hotpatch' : type || 'update');
        const r = byKb.get(kb) || {
          key: `win:${kb}`, kind: 'windows' as const, kb, url, update_type: t, month: type.match(/\d{4}-\d{2}/)?.[0], release_date: date,
          product: pg.family, versions: [], builds: [], title: '',
        };
        if (!r.versions.includes(version)) r.versions.push(version);
        if (!r.builds.includes(build)) r.builds.push(build);
        if (!r.product.includes(pg.family)) r.product += ` and ${pg.family}`;
        byKb.set(kb, r);
      }
    }
  }
  const label: Record<string, string> = { B: 'security update', D: 'optional preview update', OOB: 'urgent (out-of-band) fix', hotpatch: 'hotpatch' };
  for (const r of byKb.values()) {
    const vers = r.versions.map((v) => v.replace(/^Windows 1[01] /, '')).join(', ');
    r.title = `${r.month || r.release_date.slice(0, 7)} ${r.product} ${label[r.update_type] || 'update'} ${r.kb} (${vers})`;
  }
  return [...byKb.values()].sort((a, b) => b.release_date.localeCompare(a.release_date));
}

/** New Microsoft 365 Apps (Office) builds on the chosen channels. */
export async function officeReleases(channels: string[], sinceDays = 60): Promise<Release[]> {
  const since = Date.now() - sinceDays * DAY;
  const feed = JSON.parse(await getText(OFFICE_FEED, 'application/json'));
  const out: Release[] = [];
  for (const ch of feed) {
    const info = OFFICE_CHANNELS[ch.channelId];
    if (!info || !channels.includes(ch.channelId)) continue;
    const vs = (ch.officeVersions || []).filter((v: any) => v.buildVersion && v.availabilityDate);
    vs.forEach((v: any, i: number) => {
      if (Date.parse(v.availabilityDate) < since) return;
      const prev = vs[i + 1];
      // The feed lists only the last few builds, so a new version is only certain when the build before it is an older version
      // (otherwise the release notes decide, in sourceText).
      const firstOfVersion = !!prev && prev.releaseVersion !== v.releaseVersion;
      out.push({
        key: `m365:${ch.channelId}:${v.buildVersion}`, kind: 'm365', channel: ch.channelId, release_version: v.releaseVersion,
        title: `Microsoft 365 Apps ${info.name} version ${v.releaseVersion} (build ${v.buildVersion})${firstOfVersion ? ' — new version' : ''}`,
        product: 'Microsoft 365 Apps (Word, Excel, Outlook, PowerPoint, Teams add-ins)', versions: [`${info.name} ${v.releaseVersion}`],
        builds: [v.buildVersion], update_type: firstOfVersion ? 'feature' : 'fixes', release_date: v.availabilityDate.slice(0, 10),
        url: info.notes, previous_build: prev?.buildVersion ? `16.0.${prev.buildVersion}` : undefined,
      });
    });
  }
  return out;
}

/** The Windows versions running on our managed devices, e.g. "Windows 11 26H2". */
export async function fleetVersions(): Promise<{ versions: Set<string>; devices: any[] }> {
  const devices = (await apiGetAll('/v1/devices', undefined, 3000).catch(() => [])).filter((d: any) => String(d.platform).toLowerCase() === 'windows');
  const versions = new Set<string>();
  for (const d of devices) {
    const os = String(d.operatingSystem || '');
    const fam = os.match(/Windows (1[01])/)?.[1];
    const ver = os.match(/\((\d{2}H\d|\d{4})\)/)?.[1];
    if (fam && ver) versions.add(`Windows ${fam} ${ver}`);
  }
  return { versions, devices };
}

/** Which managed devices have this KB installed, or waiting to install. */
export async function devicesForKb(kb: string, devices: any[], clients: any[]) {
  const byTenant = new Map(clients.filter((c) => c.netlock_tenant_id).map((c) => [String(c.netlock_tenant_id), c]));
  const installed: any[] = [], waiting: any[] = [];
  const queue = [...devices];
  const worker = async () => {
    for (let d = queue.shift(); d; d = queue.shift()) {
      try {
        const [inst, avail] = await Promise.all([
          apiGetAll(`/v1/devices/${d.id}/updates?status=installed`, undefined, 1000),
          apiGetAll(`/v1/devices/${d.id}/updates?status=available`, undefined, 1000),
        ]);
        const c = byTenant.get(String(d.tenantId));
        const row = (u: any) => ({
          device_id: d.id, device_name: d.deviceName, online: !!d.online, os: d.operatingSystem || '',
          client_id: c?.id || null, client_name: c ? (c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ')) : (d.tenantName || ''),
          update_id: u.updateId, update_source: u.updateSource || '', installed_at: u.installedDate || null, name: u.name || '',
        });
        const i = inst.find((u: any) => u.updateId === kb); if (i) installed.push(row(i));
        const a = avail.find((u: any) => u.updateId === kb); if (a) waiting.push(row(a));
      } catch { /* device unreachable: skip */ }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const sort = (a: any, b: any) => (a.client_name || '').localeCompare(b.client_name || '') || a.device_name.localeCompare(b.device_name);
  return { installed: installed.sort(sort), waiting: waiting.sort(sort), checked: devices.length, checked_at: new Date().toISOString() };
}

/** Patch Tuesday in numbers, from Microsoft's security update guide. */
export async function msrcSummary(month: string, scope: 'windows' | 'office' = 'windows') {
  const [y, m] = month.split('-').map(Number);
  const id = `${y}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`;
  try {
    const doc = JSON.parse(await getText(`https://api.msrc.microsoft.com/cvrf/v3.0/cvrf/${id}`, 'application/json'));
    // Only Microsoft's own fixes for this product (the guide also carries Linux, Chrome and other vendors' CVEs).
    const note = (v: any, type: number) => (v.Notes || []).find((n: any) => n.Type === type)?.Value || '';
    const want = scope === 'windows' ? /Windows/ : /Office|Word|Excel|Outlook|PowerPoint|Access|Visio|Project|OneNote/;
    const vulns = (doc.Vulnerability || []).filter((v: any) => note(v, 8) === 'Microsoft' && want.test(note(v, 7)));
    let critical = 0, exploited = 0, disclosed = 0;
    const notable: string[] = [];
    for (const v of vulns) {
      const threats = v.Threats || [];
      const sev = threats.find((t: any) => t.Type === 3)?.Description?.Value || '';
      const ex = threats.find((t: any) => t.Type === 1 && /Exploited:Yes/i.test(t.Description?.Value || ''));
      const pd = threats.find((t: any) => t.Type === 1 && /Publicly Disclosed:Yes/i.test(t.Description?.Value || ''));
      if (/critical/i.test(sev)) critical++;
      if (ex) exploited++;
      if (pd) disclosed++;
      if ((ex || pd || /critical/i.test(sev)) && notable.length < 15) notable.push(`${v.CVE}: ${v.Title?.Value || ''}${ex ? ' (being exploited)' : ''}${pd ? ' (publicly disclosed)' : ''}${/critical/i.test(sev) ? ' [Critical]' : ''}`);
    }
    return { month: id, scope, total: vulns.length, critical, exploited, disclosed, notable, url: `https://msrc.microsoft.com/update-guide/releaseNote/${id}` };
  } catch { return null; }
}

/** The source text Claude works from: the KB article, or this build's section of the Office release notes. */
export async function sourceText(r: Release): Promise<string> {
  if (r.kind === 'windows') return htmlToText(await getText(r.url)).slice(0, 40_000);
  const html = await getText(r.url);
  // The build before this one on the channel, to roll back to (the feed may not go back far enough).
  if (!r.previous_build) {
    const builds = [...new Set([...html.matchAll(/Build (\d{5}\.\d{5})/g)].map((m) => m[1]))];
    const i = builds.indexOf(r.builds[0]);
    if (i >= 0 && builds[i + 1]) r.previous_build = `16.0.${builds[i + 1]}`;
  }
  // Sections: <h2 id="version-2611-november-23">…  Version 2611 (Build 20625.20142) …
  const parts = html.split(/(?=<h2 id=")/);
  const build = r.builds[0];
  const mine = parts.find((p) => p.includes(build));
  // A new version: include every build of it (the first one carries the feature list).
  const all = r.update_type === 'feature' ? parts.filter((p) => new RegExp(`Version ${r.release_version}\\b`).test(p.slice(0, 400))) : [];
  // The first build of a version carries its "Feature updates".
  if (r.update_type === 'fixes' && mine && /Feature updates/i.test(mine)) r.update_type = 'feature';
  const text = [mine, ...all.filter((p) => p !== mine)].filter(Boolean).map((p) => htmlToText(p!)).join('\n\n');
  return text.slice(0, 40_000) || '(Microsoft has not published release notes for this build yet.)';
}

// ── The brief ─────────────────────────────────────────────────────────────
const UNDO = {
  type: 'object',
  properties: {
    possible: { type: 'string', enum: ['setting', 'remove_update', 'not_possible', 'not_needed'], description: 'setting = can be switched off or back in Settings/Office options/policy; remove_update = only by removing the whole update; not_possible = cannot be undone; not_needed = a fix or security change nobody would want undone' },
    client_steps: { type: 'string', description: 'Plain steps a non-technical person can follow to switch it off or back (e.g. "Settings > Personalisation > Taskbar > turn off X"). Empty if not_possible or not_needed.' },
    tech_steps: { type: 'string', description: 'For our technicians: Group Policy / Intune / registry / Office policy to turn it off for a whole business, if one exists. Empty if none.' },
    command: { type: 'string', description: 'Optional PowerShell a technician could run to switch it off, ONLY if you are confident it is correct and documented. Otherwise empty.' },
  },
  required: ['possible', 'client_steps', 'tech_steps'],
};
export const BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'Plain-English headline, under 90 characters, e.g. "November Windows 11 update: new Start menu search and 30 security fixes"' },
    summary_client: { type: 'string', description: '2-3 friendly sentences for clients: what this update is and whether they will notice anything' },
    summary_tech: { type: 'string', description: '3-5 sentences for our technicians: what matters, risks, what to watch for' },
    importance: { type: 'string', enum: ['high', 'medium', 'low'] },
    install_advice: { type: 'string', description: 'Our advice: install now / let it install as normal / wait a week / optional, and why, in one or two sentences' },
    changes: {
      type: 'array',
      description: 'EVERY change in the source, in the order given. Do not skip or merge separate items. Group only exact duplicates.',
      items: {
        type: 'object',
        properties: {
          area: { type: 'string', description: 'The part of Windows/Office, e.g. "Start menu", "File Explorer", "Outlook"' },
          title: { type: 'string', description: 'Short name of the change' },
          kind: { type: 'string', enum: ['new_feature', 'change', 'fix', 'security', 'removed', 'known_issue'] },
          what_changed: { type: 'string', description: 'What changed in plain words, 1-2 sentences, no jargon' },
          who_notices: { type: 'string', enum: ['everyone', 'some', 'admins', 'hardly_anyone'], description: 'Who will see a difference' },
          gradual: { type: 'boolean', description: 'True if Microsoft is rolling it out gradually (may not appear yet)' },
          mc_id: { type: 'string', description: 'Message Center ID (MC123456), for Microsoft 365 service posts only' },
          for_clients: { type: 'boolean', description: 'Service posts only: would ordinary staff at a small business notice it or need to act?' },
          action_by: { type: 'string', description: 'Service posts only: action required by (YYYY-MM-DD), or empty' },
          undo: UNDO,
        },
        required: ['area', 'title', 'kind', 'what_changed', 'who_notices', 'undo'],
      },
    },
    known_issues: {
      type: 'array',
      items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' }, workaround: { type: 'string' } }, required: ['title', 'detail'] },
    },
    sources: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' } }, required: ['title', 'url'] } },
  },
  required: ['headline', 'summary_client', 'summary_tech', 'importance', 'install_advice', 'changes', 'known_issues'],
};

export function briefPrompt(r: Release, text: string, sec: any, company: string) {
  return `You are writing an update brief for ${company}, a UK IT support company, about this Microsoft update:

${r.title}
Released: ${r.release_date}. Applies to: ${r.versions.join(', ')}. Build(s): ${r.builds.join(', ')}.
Microsoft's page: ${r.url}
${r.update_type === 'D' ? 'This is an OPTIONAL preview update: it only installs if someone chooses it, and its changes arrive in next month\'s security update.\n' : ''}${r.update_type === 'OOB' ? 'This is an out-of-band (urgent) update released outside the normal schedule.\n' : ''}${sec ? `Security in this month's Patch Tuesday (Microsoft security update guide ${sec.url}): ${sec.total} ${sec.scope === 'office' ? 'Office' : 'Windows'} vulnerabilities fixed, ${sec.critical} critical, ${sec.exploited} already being exploited, ${sec.disclosed} publicly disclosed. Notable:\n${sec.notable.join('\n')}\n` : ''}
The brief is read by our technicians and turned into a post for our clients (small businesses and home users, not IT people), so they understand what changed and can ask for anything they don't like to be changed back.

Microsoft's own description of the update (the source to work from):
"""
${text}
"""

Rules:
- List EVERY change in the source, one item each, in order. Include new features, changes, fixes, security fixes (summarise security fixes as one "security" item unless one is notable), removals and known issues. Don't invent changes that are not in the source.
- Plain UK English for what_changed and client_steps. Be accurate and calm; no hype or scare stories.
- For each change say honestly whether it can be undone: by a setting (give the exact steps), only by removing the whole update, not at all, or there's no reason to (fixes, security).
- Check undo steps (setting names, Group Policy names, registry values) on the web against Microsoft's documentation. If you're not sure of a command, leave command empty.
- Removing a security update leaves the computer exposed, so for security updates say so and suggest switching off the feature instead where that's possible.`;
}

/** The fixed ways to undo the whole update, which don't depend on the AI. */
export function undoWhole(r: Release) {
  if (r.kind === 'windows') {
    const kbn = (r.kb || '').replace(/^KB/, '');
    return {
      client: `Most changes can be switched off one at a time (see each change). If you'd rather not have this update at all, call us and we'll remove it for you and stop it coming straight back. You can also do it yourself: Settings > Windows Update > Update history > Uninstall updates, then choose ${r.kb}. Then use "Pause updates" so it doesn't reinstall at once.${r.update_type === 'B' || r.update_type === 'OOB' ? ' This update contains security fixes, so removing it leaves the computer less safe until the next update.' : ''}`,
      tech: `NetLock: remove it from a device below (admin), or decline ${r.kb} in the patch policy so it isn't reinstalled. By hand: Settings > Windows Update > Update history > Uninstall updates. Because Microsoft ships the servicing stack and the cumulative update together, "wusa /uninstall /kb:${kbn}" usually fails; use DISM instead (commands below), then restart.`,
      commands: [
        { label: `Remove it with DISM (finds the ${r.kb} package by its build number, then restart)`, language: 'powershell', command: `$rev='${(r.builds[0] || '').split('.')[1] || ''}'; $p = dism /online /get-packages /format:table | Select-String "RollupFix.*~~\\d+\\.$rev\\." | ForEach-Object { ($_.ToString() -split '\\|')[0].Trim() } | Select-Object -First 1; if ($p) { "Removing $p"; dism /online /remove-package /packagename:$p /norestart /quiet; "Done: restart to finish" } else { "This update isn't installed (no package for build revision $rev)" }` },
        { label: 'Pause Windows Update for 7 days', language: 'powershell', command: `$d=(Get-Date).AddDays(7).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ"); $k='HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings'; Set-ItemProperty $k PauseUpdatesExpiryTime $d; Set-ItemProperty $k PauseFeatureUpdatesEndTime $d; Set-ItemProperty $k PauseQualityUpdatesEndTime $d` },
      ],
    };
  }
  if (r.kind === 'm365svc') {
    return {
      client: 'Most of these changes can be switched off for your whole organisation by your Microsoft 365 administrator, and some you can turn off yourself in the app. If you’d like any of them switched off, call us and we’ll do it for you.',
      tech: 'Each change says where to switch it off (admin centre path or PowerShell). Microsoft can’t roll a service change back, so “can’t be undone” really means that: plan for it, and tell the client before the date.',
      commands: [],
    };
  }
  const c2r = `& "$env:CommonProgramFiles\\Microsoft Shared\\ClickToRun\\OfficeC2RClient.exe"`;
  return {
    client: 'Most new Office features can be switched off in the app (see each change). If a change is causing problems, call us and we can put Office back to the previous version on your computer and hold updates for a while.',
    tech: `Roll Office back to the previous build${r.previous_build ? ` (${r.previous_build})` : ''} and pause Office updates, then remove the pause once Microsoft has fixed the problem. Closing Office apps is forced, so warn the user first.`,
    commands: [
      ...(r.previous_build ? [{ label: `Roll back to ${r.previous_build}`, language: 'powershell', command: `${c2r} /update user updatetoversion=${r.previous_build} forceappshutdown=true displaylevel=false`, rollback: true }] : []),
      { label: 'Pause Office updates', language: 'powershell', command: `New-Item 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\office\\16.0\\common\\officeupdate' -Force | Out-Null; Set-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\office\\16.0\\common\\officeupdate' enableautomaticupdates 0 -Type DWord` },
      { label: 'Resume Office updates', language: 'powershell', command: `Remove-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\office\\16.0\\common\\officeupdate' enableautomaticupdates -ErrorAction SilentlyContinue` },
    ],
  };
}

const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const KIND_LABEL: Record<string, string> = { new_feature: 'New', change: 'Changed', fix: 'Fixed', security: 'Security', removed: 'Removed', known_issue: 'Known issue' };

/** The client article: every change in plain words with how to change it back. */
export function articleHtml(u: any, phone: string, company: string) {
  const b = u.brief || {};
  // Service digests: only what ordinary staff will notice (the brief keeps the admin-only items).
  const changes = (b.changes || []).filter((c: any) => c.kind !== 'known_issue' && (u.kind !== 'm365svc' || c.for_clients !== false));
  const order = ['new_feature', 'change', 'removed', 'fix', 'security'];
  const undo = (c: any) => {
    const p = c.undo?.possible;
    if (p === 'setting' && !c.undo?.client_steps && u.kind === 'm365svc') return `<br><em>Don't like it?</em> It can be switched off for your organisation in Microsoft 365. Call us and we'll do it for you.`;
    if (p === 'setting' && c.undo.client_steps) return `<br><em>Don't like it?</em> ${esc(c.undo.client_steps)}`;
    if (p === 'remove_update') return u.kind === 'm365svc' ? `<br><em>Don't like it?</em> Your Microsoft 365 administrator can switch it off for everyone. Call us and we'll do it for you.` : `<br><em>Don't like it?</em> This can only be undone by removing the whole update. Call us and we'll do it for you.`;
    if (p === 'not_possible') return `<br><em>Can it be undone?</em> Not on its own, but tell us if it's causing you a problem.`;
    return '';
  };
  let h = `<p>${esc(b.summary_client)}</p><p><strong>Our advice:</strong> ${esc(b.install_advice)}</p>`;
  for (const k of order) {
    const list = changes.filter((c: any) => c.kind === k);
    if (!list.length) continue;
    h += `<h2>${{ new_feature: 'What’s new', change: 'What’s changed', removed: 'What’s been removed', fix: 'What’s been fixed', security: 'Security' }[k]}</h2><ul>`;
    for (const c of list) h += `<li><strong>${esc(c.area)}: ${esc(c.title)}.</strong> ${esc(c.what_changed)}${c.action_by ? ` <em>(From ${esc(c.action_by)}.)</em>` : ''}${c.gradual ? ' <em>(Microsoft is rolling this out gradually, so you may not see it yet.)</em>' : ''}${undo(c)}</li>`;
    h += '</ul>';
  }
  const issues = [...(b.known_issues || []), ...(b.changes || []).filter((c: any) => c.kind === 'known_issue').map((c: any) => ({ title: c.title, detail: c.what_changed, workaround: c.undo?.client_steps }))];
  if (issues.length) {
    h += '<h2>Known problems</h2><ul>';
    for (const i of issues) h += `<li><strong>${esc(i.title)}.</strong> ${esc(i.detail)}${i.workaround ? ` <em>What to do:</em> ${esc(i.workaround)}` : ''}</li>`;
    h += '</ul>';
  }
  h += `<h2>Want something changed back?</h2><p>${esc(u.undo?.client || '')}</p><p>If anything in this update isn't working for you, call ${esc(company)}${phone ? ` on ${esc(phone)}` : ''} and we'll sort it out. For computers we look after, we can switch a change off or remove the update remotely.</p>`;
  return h;
}

/** Short plain-text version of the change list, for the email/social writer. */
export function changeDigest(u: any) {
  return (u.brief?.changes || []).filter((c: any) => u.kind !== 'm365svc' || c.for_clients !== false).map((c: any) => `- [${KIND_LABEL[c.kind] || c.kind}] ${c.area}: ${c.title} — ${c.what_changed}${c.undo?.possible === 'setting' ? ` (can be switched off: ${c.undo.client_steps})` : ''}`).join('\n').slice(0, 6000);
}
