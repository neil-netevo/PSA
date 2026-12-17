import { Zip, ZipPassThrough } from 'npm:fflate@0.8.2';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor } from '../../shared/company.ts';
import { getSite, isConfigured as tdConfigured } from '../../shared/threatdownApi.ts';
import { apiGetAll } from '../../shared/netlockApi.ts';
import {
  approvePending, cmdLauncher, ensureClientTenant, THREATDOWN_MSI, usbLauncher, installerBase, linkProblem, linkUrls, netlockInstaller, netlockInstallerArgs, windowsInstallScript,
} from '../../shared/agentDeploy.ts';
import {
  APP_STORE, createMobileCode, DEVICE_LABEL, DEVICES, deviceFromUA, isMobile, linkDevices, macInstallerUrl, MOBILE_APP, PLAY_STORE, steps, type Device,
} from '../../shared/deviceInstall.ts';
import { qrSvg } from '../../shared/qr.ts';

// PUBLIC (no sign-in): the customer-facing end of "Deploy agents". Everything hangs off the
// unguessable token in ?t=, made by the staff function agentDeploy. See shared/agentDeploy.ts.
//
//   GET  ?t=…[&d=device]     landing page for the visitor's device (Windows, Mac, iPhone/iPad, Android, Chromebook)
//   GET  ?t=…&f=guide        printable instructions for every device the link covers, with a QR code
//   GET  ?t=…&f=mac          redirect to the client's ThreatDown Mac installer
//   POST ?t=…&f=mobilecode   a one-device ThreatDown Mobile Security activation code
//   GET  ?t=…&f=cmd          NetevoSetup.cmd (double-click → admin prompt → installs)
//   GET  ?t=…&f=ps1          the PowerShell installer (for `iex (irm …)` one-liners / RMM / Intune)
//   GET  ?t=…&f=netlock&arch=win-x64|win-arm64   NetLock installer zip, streamed from NetLock
//   POST ?t=…&f=report       progress from the installer script

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const text = (body: string, type: string, extra: Record<string, string> = {}) =>
  new Response(body, { headers: { 'content-type': type, 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...extra } });

// Every page carries the company logo (Settings → Company Details) so the customer can see it's genuinely from us.
let brand = '';
function setBrand(co: any) {
  const name = co.company_trading_name || co.company_name || 'Netevo';
  brand = co.company_logo_url
    ? `<div class="brand"><img src="${esc(co.company_logo_url)}" alt="${esc(name)}"></div>`
    : `<div class="brand"><span class="brandname">${esc(name)}</span></div>`;
}
function page(title: string, inner: string, status = 200) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>
:root{--bg:#f4f6fa;--card:#fff;--fg:#14171f;--mut:#5b6474;--acc:#1d4ed8;--accfg:#fff;--bd:#e3e7ee;--code:#f1f3f7}
@media (prefers-color-scheme:dark){:root{--bg:#0f1218;--card:#181c24;--fg:#e8ebf1;--mut:#9aa3b2;--acc:#5b8cff;--accfg:#0b0d12;--bd:#2a303b;--code:#11151c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px}
main{max-width:560px;margin:6vh auto;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:28px}
h1{font-size:22px;margin:0 0 4px}p{margin:8px 0;color:var(--mut)}.who{color:var(--fg);font-weight:600}
a.btn{display:block;text-align:center;background:var(--acc);color:var(--accfg);text-decoration:none;font-weight:600;padding:14px;border-radius:10px;margin:20px 0 8px;font-size:17px}
ol{padding-left:20px;color:var(--mut)}li{margin:6px 0}details{margin-top:18px;color:var(--mut);font-size:14px}
code{display:block;background:var(--code);border:1px solid var(--bd);border-radius:8px;padding:10px;font-size:12px;word-break:break-all;color:var(--fg);margin-top:8px}
.foot{font-size:13px;margin-top:22px}
.brand{display:flex;justify-content:center;margin:-8px -8px 22px;padding:14px;background:#fff;border-radius:12px;border:1px solid var(--bd)}
.brand img{max-height:56px;max-width:240px;object-fit:contain}.brandname{font-size:22px;font-weight:700;color:#14171f}
.verify{font-size:13px;color:var(--mut);border-top:1px solid var(--bd);margin-top:20px;padding-top:12px}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin:16px 0 4px}.tabs a{font-size:13px;padding:6px 10px;border:1px solid var(--bd);border-radius:999px;color:var(--mut);text-decoration:none}
.tabs a.on{background:var(--acc);border-color:var(--acc);color:var(--accfg);font-weight:600}
a.btn2,button.btn{display:block;width:100%;text-align:center;border:1px solid var(--acc);color:var(--acc);background:transparent;text-decoration:none;font-weight:600;padding:12px;border-radius:10px;margin:10px 0;font-size:16px;font:inherit;cursor:pointer}
button.btn{background:var(--acc);color:var(--accfg);padding:14px;margin:20px 0 8px;font-size:17px;font-weight:600}
.code{font:700 26px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:2px;text-align:center;background:var(--code);border:1px dashed var(--acc);border-radius:10px;padding:14px;margin:16px 0 4px;color:var(--fg);user-select:all}
.small{font-size:13px}.err{color:#b91c1c}
@media print{body{background:#fff;padding:0}main{border:0;margin:0;max-width:none}.noprint{display:none}.sec{break-inside:avoid}}</style></head><body><main>${brand}${inner}</main></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

Deno.serve(async (req) => {
  const b = createClientFromRequest(req);
  const db = b.asServiceRole.entities;
  // The link's NetLock installer. The client's tenant is checked first: if it was deleted in NetLock,
  // or the client was linked to a tenant ID that belongs to someone else on our server, the right
  // tenant is found or made and the link moved to it. A new tenant needs a minute or two for NetLock
  // to build its installer, so that attempt fails with a "try again shortly".
  const installerFor = async (dep: any, arch: 'win-x64' | 'win-arm64') => {
    const [client] = await db.Client.filter({ id: dep.client_id }).catch(() => []);
    if (!client) throw new Error('This link\'s client no longer exists.');
    const r = await ensureClientTenant(b, client, dep.service_id || undefined);
    if (String(r.tenant.id) !== String(dep.netlock_tenant_id)) {
      const upd = { netlock_tenant_id: String(r.tenant.id), netlock_location_id: r.location ? String(r.location.id) : '', netlock_location_name: r.location?.name || '' };
      console.warn(`[getAgentInstaller] link ${dep.id} moved from NetLock tenant ${dep.netlock_tenant_id} to ${r.tenant.id} (${client.company_name || client.id})`);
      await db.AgentDeployment.update(dep.id, upd);
      Object.assign(dep, upd);
    }
    try { return await netlockInstaller(Number(dep.netlock_tenant_id), Number(dep.netlock_location_id) || undefined, arch); }
    catch (e) {
      if (r.created) throw new Error('This client has just been set up in our NetLock, which takes a minute or two. Please run this again in 2 minutes.');
      throw e;
    }
  };
  const q = new URL(req.url).searchParams;
  const token = (q.get('t') || '').trim();
  const f = (q.get('f') || 'page').toLowerCase();

  const co = await companyFor(b).catch(() => ({ company_trading_name: 'Netevo', company_name: 'Netevo', company_phone: '', company_email: '' } as any));
  const companyName = co.company_trading_name || co.company_name || 'Netevo';
  setBrand(co);

  const [dep] = token.length >= 20 ? await db.AgentDeployment.filter({ token }).catch(() => []) : [];
  // The use limit is checked when an install starts; a running install may still fetch NetLock and report back.
  // Phone codes, Mac downloads and the printable sheet don't use up PC installs (codes have their own cap).
  const problem = linkProblem(dep, ['netlock', 'report', 'check', 'mac', 'mobilecode', 'guide'].includes(f));
  if (problem) {
    if (f === 'page' || f === 'guide' || f === 'mac') {
      return page('Link not available', `<h1>Link not available</h1><p>${esc(problem)}</p>
        <p>Please contact ${esc(companyName)}${co.company_phone ? ` on ${esc(co.company_phone)}` : ''} for a new one.</p>`, 410);
    }
    if (f === 'mobilecode') return Response.json({ error: problem }, { status: 410 });
    // A script piped into iex should print the reason rather than fail silently.
    const body = f === 'ps1' ? `Write-Host '${problem.replace(/'/g, "''")}' -ForegroundColor Red\n` : problem;
    return new Response(body, { status: f === 'ps1' ? 200 : 410, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }

  const base = installerBase(req);
  const urls = linkUrls(base, token);
  const u = (fx: string) => `${base}?t=${encodeURIComponent(token)}&f=${fx}`;
  const now = new Date().toISOString();

  try {
    const verify = `<p class="verify">Not sure this is genuine? Call ${esc(companyName)}${co.company_phone ? ` on <b>${esc(co.company_phone)}</b>` : ''} before running anything${co.website_url || co.company_website ? `, or check ${esc(String(co.company_website || co.website_url).replace(/^https?:\/\//, ''))}` : ''}.${co.company_email ? ` ${esc(co.company_email)}` : ''}</p>`;
    const contact = `${esc(companyName)}${co.company_phone ? ` on ${esc(co.company_phone)}` : ''}`;
    const ol = (d: Device) => `<ol>${steps(d, companyName).map((x) => `<li>${x}</li>`).join('')}</ol>`;

    if (f === 'page') {
      const avail = await linkDevices(dep);
      const can = (d: Device) => d === 'windows' ? avail.windows : d === 'mac' ? avail.mac : avail.mobile;
      const offered = DEVICES.filter(can);
      const asked = (q.get('d') || '').toLowerCase() as Device;
      const guess = deviceFromUA(req.headers.get('user-agent') || '');
      const dev: Device | '' = DEVICES.includes(asked) ? asked : guess;
      const what = [dep.include_netlock && 'remote support and monitoring', dep.include_threatdown && 'ThreatDown endpoint protection'].filter(Boolean).join(' and ');
      const intro = dep.netlock_transfer
        ? `<h1>Move this computer to ${esc(companyName)}</h1>
        <p>This switches the computer's support agent over to ${esc(companyName)}${dep.include_threatdown ? ' and adds ThreatDown endpoint protection' : ''} for <span class="who">${esc(dep.client_name)}</span>. Nothing else on the computer changes.</p>`
        : `<h1>Protect this ${dev && isMobile(dev) ? 'device' : 'computer'}</h1>
        <p>${esc(companyName)} will set up ${dev && dev !== 'windows' ? 'ThreatDown protection' : esc(what)} for <span class="who">${esc(dep.client_name)}</span>.</p>`;
      const tabs = offered.length > 1
        ? `<div class="tabs noprint">${offered.map((d) => `<a class="${d === dev ? 'on' : ''}" href="${esc(u('page').replace('&f=page', ''))}&d=${d}">${esc(DEVICE_LABEL[d])}</a>`).join('')}</div>` : '';
      let body = '';
      if (!dev) {
        body = offered.length > 1 ? `<p>Which device are you setting up? Choose it above.</p>` : `<p>This link sets up Windows PCs. Open it on the PC you want to protect.</p>`;
      } else if (!can(dev)) {
        body = dev === 'windows'
          ? `<p>This link doesn't set up Windows PCs.</p>`
          : isMobile(dev)
            ? `<p>Phones and tablets aren't covered by ${esc(dep.client_name)}'s protection plan yet. If you'd like them protected, contact ${contact}.</p>`
            : `<p>This link sets up Windows PCs only. For a Mac, contact ${contact}.</p>`;
        if (offered.includes('windows')) body += `<p class="small">Setting up a Windows PC? Open this same link on that PC.</p>`;
      } else if (dev === 'windows') {
        body = `<a class="btn" href="${esc(urls.cmd)}" download="${esc(companyName.replace(/[^A-Za-z0-9]+/g, ''))}Setup.cmd">Download installer</a>
        ${ol('windows')}
        <details><summary>For IT staff: PowerShell, Intune, GPO or RMM</summary>
          Run in an administrator PowerShell, or as a SYSTEM script:<code>${esc(urls.oneLiner)}</code></details>
        <p class="foot">Windows 10 and 11.</p>`;
      } else if (dev === 'mac') {
        body = `<a class="btn" href="${esc(u('mac'))}">Download for Mac</a>
        ${ol('mac')}
        <p class="foot">macOS 11 (Big Sur) or later. On a Mac this installs ThreatDown protection${dep.include_netlock ? `; remote support is set up separately, so ask ${esc(companyName)} if you need it` : ''}.</p>`;
      } else {
        const store = dev === 'ios'
          ? `<a class="btn2" href="${APP_STORE}">Get ${MOBILE_APP} on the App Store</a>`
          : `<a class="btn2" href="${PLAY_STORE}">Get ${MOBILE_APP} on Google Play</a>`;
        body = `<button class="btn" id="getcode" type="button">Get my activation code</button>
        <div id="codebox" hidden><div class="code" id="code"></div><p class="small" id="codenote"></p></div>
        <p class="err small" id="codeerr" hidden></p>
        ${store}
        ${ol(dev)}
        <p class="foot">Each code works on one ${dev === 'chromeos' ? 'Chromebook' : 'phone or tablet'}. Setting up another? Open this link on that one.</p>
        <script>
        (function(){
          var key='tdcode:${esc(token.slice(0, 12))}:${dev}', b=document.getElementById('getcode');
          function show(c){document.getElementById('code').textContent=c.code;
            document.getElementById('codenote').textContent='Enter this in the app. '+(c.expires_at?'It works until '+new Date(c.expires_at).toLocaleDateString('en-GB',{day:'numeric',month:'long'})+'.':'');
            document.getElementById('codebox').hidden=false;b.hidden=true;}
          try{var s=JSON.parse(localStorage.getItem(key)||'null');if(s&&s.code&&(!s.expires_at||Date.parse(s.expires_at)>Date.now()))show(s);}catch(e){}
          b.onclick=function(){b.disabled=true;b.textContent='Getting your code...';
            fetch(${JSON.stringify(u('mobilecode'))},{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({device:'${dev}'})})
              .then(function(r){return r.text().then(function(t){var j={};try{j=JSON.parse(t);}catch(e){j={error:t};}if(!r.ok||!j.code)throw new Error(j.error||'Something went wrong.');return j;});})
              .then(function(j){try{localStorage.setItem(key,JSON.stringify(j));}catch(e){}show(j);})
              .catch(function(e){var x=document.getElementById('codeerr');x.textContent=e.message+' '+${JSON.stringify(`Please contact ${companyName}${co.company_phone ? ` on ${co.company_phone}` : ''}.`).replace(/</g, '\\u003c')};x.hidden=false;b.disabled=false;b.textContent='Get my activation code';});};
        })();
        </script>`;
      }
      // iPads asking for the desktop site say they're a Mac.
      const ipadFix = !asked && dev === 'mac' && avail.mobile
        ? `<script>if(navigator.maxTouchPoints>1)location.replace(${JSON.stringify(u('page').replace('&f=page', '') + '&d=ios')});</script>` : '';
      return page(`${companyName} security setup`, `${ipadFix}
        ${intro}${tabs}${body}
        ${offered.length > 1 ? `<p class="small noprint"><a href="${esc(u('guide'))}">Printable instructions for all devices</a></p>` : ''}
        ${verify}`);
    }

    if (f === 'guide') {
      const avail = await linkDevices(dep);
      const offered = DEVICES.filter((d) => d === 'windows' ? avail.windows : d === 'mac' ? avail.mac : avail.mobile);
      let qr = '';
      try { qr = qrSvg(urls.page, 150); } catch (e) { console.warn('[getAgentInstaller] QR code', (e as Error).message); }
      const sec = (d: Device) => `<div class="sec"><h2 style="font-size:18px;margin:22px 0 4px">${esc(DEVICE_LABEL[d])}</h2>
        ${d === 'windows' ? '' : d === 'mac' ? '<p class="small">On the Mac, open the link and click <b>Download for Mac</b>, then:</p>' : `<p class="small">On the ${d === 'chromeos' ? 'Chromebook' : 'phone or tablet'}, open the link${qr ? ' (or scan the QR code with the camera)' : ''}, then:</p>`}
        ${d === 'windows' ? '<p class="small">On the PC, open the link and click <b>Download installer</b>, then:</p>' : ''}${ol(d)}</div>`;
      return page(`${companyName} – how to protect your devices`, `
        <h1>How to protect your devices</h1>
        <p>${esc(companyName)} protection for <span class="who">${esc(dep.client_name)}</span>. Open this link on each device you want to protect:</p>
        <div style="display:flex;gap:16px;align-items:center;margin:14px 0">${qr ? `<div style="background:#fff;padding:6px;border-radius:8px;flex:none;width:150px">${qr}</div>` : ''}
          <code style="flex:1;font-size:13px">${esc(urls.page)}</code></div>
        <p class="small">The link works until ${esc(new Date(dep.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}. Keep it private: it's only for ${esc(dep.client_name)}'s devices.</p>
        ${offered.map(sec).join('')}
        <p class="noprint" style="margin-top:20px"><a class="btn2" href="javascript:print()">Print</a></p>
        <p class="small">Need help? Contact ${contact}${co.company_email ? ` or ${esc(co.company_email)}` : ''}.</p>`);
    }

    if (f === 'mac') {
      const avail = await linkDevices(dep);
      if (!avail.mac) return page('Not available', `<h1>Not available</h1><p>This link doesn't set up Macs. Please contact ${contact}.</p>`, 404);
      const url = await macInstallerUrl(avail.nebulaAccountId);
      await db.AgentDeployment.update(dep.id, { mac_downloads: (dep.mac_downloads || 0) + 1, download_count: (dep.download_count || 0) + 1, last_used_at: now }).catch(() => {});
      return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    }

    if (f === 'mobilecode' && req.method === 'POST') {
      let r: any = {};
      try { r = await req.json(); } catch { /* empty */ }
      const device = (['ios', 'android', 'chromeos'].includes(r.device) ? r.device : 'ios') as Device;
      const avail = await linkDevices(dep);
      if (!avail.mobile) return Response.json({ error: 'Phones and tablets are not part of this protection plan.' }, { status: 403 });
      const issued = dep.mobile_codes || [];
      const cap = Number(dep.max_uses) > 0 ? Number(dep.max_uses) : 25;
      if (issued.length >= cap) return Response.json({ error: 'This link has made all the activation codes it can.' }, { status: 429 });
      const c = await createMobileCode(avail.nebulaAccountId);
      await db.AgentDeployment.update(dep.id, {
        mobile_codes: issued.concat([{ at: now, id: c.id, device, expires_at: c.expires_at }]).slice(-200), last_used_at: now,
      });
      if (dep.created_by_email) {
        await db.Notification.create({
          user_email: dep.created_by_email, type: 'rmm_alert', is_read: false, link: `/clients/${dep.client_id}`,
          title: `Mobile activation code issued: ${DEVICE_LABEL[device]} (${dep.client_name})`,
          message: `Someone opened the install link on a ${DEVICE_LABEL[device]} and got a ThreatDown Mobile Security code (${issued.length + 1} from this link). The device appears in ThreatDown once it's activated.`,
          entity_type: 'AgentDeployment', entity_id: dep.id,
        }).catch(() => {});
      }
      return Response.json({ code: c.code, expires_at: c.expires_at });
    }

    if (f === 'cmd') {
      await db.AgentDeployment.update(dep.id, { download_count: (dep.download_count || 0) + 1, last_used_at: now }).catch(() => {});
      const fname = `${companyName.replace(/[^A-Za-z0-9]+/g, '')}Setup.cmd`;
      return text(cmdLauncher(urls.ps1, companyName), 'application/octet-stream', { 'content-disposition': `attachment; filename="${fname}"` });
    }

    const buildPs1 = async () => {
      let tdToken: string | null = null;
      if (dep.include_threatdown && dep.threatdown_site_id && tdConfigured()) {
        const site = await getSite(dep.threatdown_site_id);
        tdToken = site?.raw?.nebula_account_token || null;
        if (!tdToken) throw new Error('ThreatDown did not return an install token for this client\'s site.');
      }
      return windowsInstallScript({
        clientName: dep.client_name || '', companyName,
        links: { ps1: urls.ps1, netlockX64: u('netlock&arch=win-x64'), netlockArm64: u('netlock&arch=win-arm64'), report: u('report'), check: u('check') },
        netlock: !!dep.include_netlock && !!dep.netlock_tenant_id,
        transfer: !!dep.netlock_transfer,
        threatdownToken: tdToken,
        netlockArgs: netlockInstallerArgs(),
        legacyIds: dep.legacy_tools || [],
        // Removal only with a recorded authorisation; otherwise it can only look.
        legacyMode: dep.legacy_mode === 'remove' && dep.legacy_authorised_at ? 'remove' : dep.legacy_mode === 'off' ? 'off' : (dep.legacy_tools?.length ? 'check' : 'off'),
      });
    };

    if (f === 'ps1') return text(await buildPs1(), 'text/plain; charset=utf-8');

    // USB package (staff only: made from the client page, never emailed): one zip with the installers
    // and a double-click launcher, streamed as it is built because the installers are large.
    if (f === 'usb') {
      if (dep.kind !== 'usb') return new Response('Not found', { status: 404 });
      const withArm = q.get('arm') === '1';
      const archs = withArm ? ['x64', 'arm64'] : ['x64'];
      const ps1 = (await buildPs1()).replace(/\r?\n/g, '\r\n');
      const folder = `${companyName} install - ${String(dep.client_name || 'client').replace(/[^A-Za-z0-9 &'-]+/g, '').trim().slice(0, 50)}`;
      const files: { name: string; url?: string; text?: string }[] = [
        { name: `Install ${companyName}.cmd`, text: usbLauncher(companyName) },
        { name: 'install.ps1', text: ps1 },
        { name: 'README.txt', text: [
          `${companyName} agent installer for ${dep.client_name}`, `Made ${now.slice(0, 16).replace('T', ' ')} by ${dep.created_by_email || 'staff'}.`, '',
          'To install: double-click "Install ' + companyName + '.cmd", click Yes, and wait for "All done".',
          'The computer needs an internet connection so the agents can register.', '',
          `New computers are approved automatically until ${String(dep.expires_at || '').slice(0, 10)}; after that they wait for approval.`,
          'Keep this stick safe: it can enrol computers for this client only. Delete the files when finished.', '',
        ].join('\r\n') },
      ];
      for (const a of archs) {
        if (dep.include_netlock && dep.netlock_tenant_id) {
          const inst = await installerFor(dep, a === 'arm64' ? 'win-arm64' : 'win-x64');
          files.push({ name: `netlock-${a}.zip`, url: inst.url });
        }
        if (dep.include_threatdown) files.push({ name: `threatdown-${a}.msi`, url: THREATDOWN_MSI[a] });
      }
      await db.AgentDeployment.update(dep.id, { download_count: (dep.download_count || 0) + 1, last_used_at: now }).catch(() => {});

      const ts = new TransformStream<Uint8Array, Uint8Array>();
      const writer = ts.writable.getWriter();
      const zip = new Zip((err: any, chunk: Uint8Array, final: boolean) => {
        if (err) { writer.abort(err).catch(() => {}); return; }
        writer.write(chunk).catch(() => {});
        if (final) writer.close().catch(() => {});
      });
      (async () => {
        try {
          for (const file of files) {
            const entry = new ZipPassThrough(`${folder}/${file.name}`);
            zip.add(entry);
            // Windows PowerShell 5.1 reads a .ps1 without a BOM as ANSI, which garbles any non-ASCII
            // character (accents in a client name) and can break the script, so the script gets a UTF-8 BOM.
            if (file.text != null) { entry.push(new TextEncoder().encode((file.name.endsWith('.ps1') ? '\uFEFF' : '') + file.text), true); continue; }
            const r = await fetch(file.url!);
            if (!r.ok || !r.body) throw new Error(`Download of ${file.name} failed (${r.status})`);
            const rd = r.body.getReader();
            for (;;) {
              await writer.ready;
              const { done, value } = await rd.read();
              if (done) { entry.push(new Uint8Array(0), true); break; }
              entry.push(value);
            }
          }
          zip.end();
        } catch (e) {
          console.error('[getAgentInstaller] usb', (e as Error).message);
          writer.abort(e).catch(() => {});
        }
      })();
      const fname = `${folder.replace(/[^A-Za-z0-9-]+/g, '_')}.zip`;
      return new Response(ts.readable, { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${fname}"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    }

    if (f === 'netlock') {
      if (!dep.include_netlock || !dep.netlock_tenant_id) return new Response('Not part of this link', { status: 404 });
      const arch = q.get('arch') === 'win-arm64' ? 'win-arm64' : 'win-x64';
      const inst = await installerFor(dep, arch);
      const r = await fetch(inst.url);
      if (!r.ok || !r.body) throw new Error(`NetLock download failed (${r.status})`);
      return new Response(r.body, { headers: {
        'content-type': 'application/zip', 'content-disposition': `attachment; filename="NetLock_RMM_Agent_Installer_${arch}.zip"`,
        'cache-control': 'no-store', ...(r.headers.get('content-length') ? { 'content-length': r.headers.get('content-length')! } : {}),
      } });
    }

    // Transfer links: is this PC already connected to our NetLock? (Same name, and same serial when
    // both sides know it, seen in the last 20 minutes.) Answers yes/no only.
    if (f === 'check' && req.method === 'POST') {
      if (!dep.netlock_transfer) return new Response('Not found', { status: 404 });
      let r: any = {};
      try { r = await req.json(); } catch { /* empty */ }
      const host = String(r.hostname || '').toLowerCase().split('.')[0].slice(0, 64);
      const serial = String(r.serial || '').trim().toLowerCase();
      if (!host) return Response.json({ on_ours: false });
      const devices = await apiGetAll('/v1/devices');
      const recent = (d: any) => d.online || (d.lastAccess && Date.now() - Date.parse(d.lastAccess) < 20 * 60_000);
      const match = devices.find((d: any) => String(d.deviceName || '').toLowerCase().split('.')[0] === host
        && (!serial || !d.serialNumber || String(d.serialNumber).trim().toLowerCase() === serial) && recent(d));
      return Response.json({ on_ours: !!match });
    }

    if (f === 'report' && req.method === 'POST') {
      let r: any = {};
      try { r = await req.json(); } catch { /* empty */ }
      const clip = (v: any, n = 120) => String(v ?? '').slice(0, n);
      const entry = {
        at: now, stage: clip(r.stage, 20), hostname: clip(r.hostname, 64), serial: clip(r.serial, 64), os: clip(r.os),
        arch: clip(r.arch, 10), user: clip(r.user, 64), netlock: clip(r.netlock, 30), threatdown: clip(r.threatdown, 30),
        errors: (Array.isArray(r.errors) ? r.errors : []).slice(0, 5).map((e: any) => clip(e, 300)),
        legacy: (Array.isArray(r.legacy) ? r.legacy : []).slice(0, 20).map((l: any) => ({
          id: clip(l?.id, 30), name: clip(l?.name, 80), kind: clip(l?.kind, 10), found: clip(l?.found, 200), action: clip(l?.action, 10), detail: clip(l?.detail, 300),
        })),
      };
      // One row per machine: the latest stage replaces the earlier one. The transfer worker only
      // sends what it knows (stage, NetLock result), so it keeps the rest of the row; and a
      // 'finished' report never hides a transfer result the worker sent after it.
      const prev = (dep.devices || []).find((d: any) => d.hostname && d.hostname === entry.hostname);
      const seen = !!prev;
      if (prev && entry.stage === 'transferred') {
        for (const k of ['serial', 'os', 'arch', 'user', 'threatdown'] as const) if (!entry[k]) (entry as any)[k] = prev[k] || '';
        if (!entry.legacy.length) entry.legacy = prev.legacy || [];
        if (prev.stage === 'finished') entry.stage = 'finished';
      }
      if (prev?.transfer_result && entry.netlock === 'transfer_pending') entry.netlock = prev.transfer_result;
      if (entry.stage === 'transferred' || entry.netlock === 'transferred') (entry as any).transfer_result = entry.netlock;
      else if (prev?.transfer_result) (entry as any).transfer_result = prev.transfer_result;
      const devices = (dep.devices || []).filter((d: any) => d.hostname !== entry.hostname).concat([entry]).slice(-200);
      const patch: any = { devices, last_used_at: now };
      // A use is a new computer: running it again on the same one (a retry) doesn't use up a place.
      if (entry.stage === 'started' && !seen) patch.use_count = (dep.use_count || 0) + 1;
      await db.AgentDeployment.update(dep.id, patch);

      // The transfer worker reports on its own (the script that started it may have been stopped,
      // e.g. when pushed from the old console). A failed move needs a person: the PC may have no agent.
      const fromWorker = r.stage === 'transferred';
      if (fromWorker && entry.netlock === 'failed' && dep.created_by_email) {
        await db.Notification.create({
          user_email: dep.created_by_email, type: 'rmm_alert', is_read: false, link: `/clients/${dep.client_id}`,
          title: `NetLock transfer failed: ${entry.hostname} (${dep.client_name})`,
          message: `${entry.errors.join('; ') || 'The new agent did not start.'} Check the PC: it may have neither NetLock agent now. Log: C:\\ProgramData\\Netevo NetLock Transfer\\transfer.log`,
          entity_type: 'AgentDeployment', entity_id: dep.id,
        }).catch(() => {});
      }
      if (fromWorker && entry.netlock === 'transferred' && dep.auto_approve !== false && dep.netlock_tenant_id && entry.hostname) {
        const tenantId = Number(dep.netlock_tenant_id);
        (async () => {
          for (let i = 0; i < 10; i++) {
            await new Promise((res) => setTimeout(res, 30_000));
            const ok = await approvePending(tenantId, [entry.hostname]).catch(() => []);
            if (ok.length) { console.log(`[getAgentInstaller] authorized moved PC ${entry.hostname} in NetLock tenant ${tenantId}`); return; }
          }
        })();
      }

      if (r.stage === 'finished') {
        const failed = entry.netlock === 'failed' || entry.threatdown === 'failed' || entry.legacy.some((l: any) => l.action === 'failed');
        if (dep.created_by_email) {
          await db.Notification.create({
            user_email: dep.created_by_email, type: 'rmm_alert', is_read: false, link: `/clients/${dep.client_id}`,
            title: `${failed ? 'Agent install problem' : entry.netlock === 'transferred' ? 'Moved to our NetLock' : 'Agents installed'}: ${entry.hostname} (${dep.client_name})`,
            message: `NetLock: ${entry.netlock} · ThreatDown: ${entry.threatdown}${entry.legacy.length ? ` · Old tools: ${entry.legacy.map((l: any) => `${l.name} ${l.action}`).join(', ')}` : ''}${entry.errors.length ? ` · ${entry.errors.join('; ')}` : ''}`,
            entity_type: 'AgentDeployment', entity_id: dep.id,
          }).catch(() => {});
        }
        // The new agent shows up in NetLock's "waiting for approval" list a little after install.
        if (dep.auto_approve !== false && dep.netlock_tenant_id && entry.netlock === 'installed' && entry.hostname) {
          const tenantId = Number(dep.netlock_tenant_id);
          (async () => {
            for (let i = 0; i < 10; i++) {
              await new Promise((res) => setTimeout(res, 30_000));
              const ok = await approvePending(tenantId, [entry.hostname]).catch(() => []);
              if (ok.length) { console.log(`[getAgentInstaller] authorized ${entry.hostname} in NetLock tenant ${tenantId}`); return; }
            }
          })();
        }
      }
      return Response.json({ ok: true });
    }

    return new Response('Not found', { status: 404 });
  } catch (e) {
    console.error('[getAgentInstaller]', f, (e as Error).message);
    const msg = `Sorry, the installer could not be prepared: ${(e as Error).message} Please contact ${companyName}.`;
    if (f === 'ps1') return text(`Write-Host '${msg.replace(/'/g, "''")}' -ForegroundColor Red\n`, 'text/plain; charset=utf-8');
    if (f === 'page' || f === 'guide' || f === 'mac') return page('Something went wrong', `<h1>Something went wrong</h1><p>${esc(msg)}</p>`, 503);
    if (f === 'mobilecode') return Response.json({ error: msg }, { status: 503 });
    // Not 502: Cloudflare replaces a 502's body with its own, hiding the reason from the installer.
    return new Response(msg, { status: 503 });
  }
});
