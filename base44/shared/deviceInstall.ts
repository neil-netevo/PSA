// Install links on devices other than Windows PCs: ThreatDown on a Mac (the site's own .pkg) and
// ThreatDown Mobile Security on iPhone/iPad, Android and Chromebook (the store app + a one-time
// activation code made for that device). Used by the public getAgentInstaller page and agentDeploy's email.
//
// What ThreatDown gives us (OneView API):
//   GET  /oneview/v1/accounts/{nebula_account_id}/installers  → mac_os.url (expires in 60s). The site's
//        token is in the .pkg's file name, which the browser keeps, so the file must not be renamed.
//   POST /oneview/v1/installation-token/{nebula_account_id}     → a Mobile Security activation code,
//        one device each, unused ones expire. Needs the write scope.
// NetLock is Windows-only here: a Mac or phone gets ThreatDown only.

import { getSite, isConfigured as tdConfigured, tdGet, tdPostWrite } from './threatdownApi.ts';
import { siteProducts } from './threatdownProducts.ts';

export type Device = 'windows' | 'mac' | 'ios' | 'android' | 'chromeos';
export const DEVICES: Device[] = ['windows', 'mac', 'ios', 'android', 'chromeos'];
export const DEVICE_LABEL: Record<Device, string> = {
  windows: 'Windows PC', mac: 'Mac', ios: 'iPhone or iPad', android: 'Android phone or tablet', chromeos: 'Chromebook',
};
export const isMobile = (d: Device) => d === 'ios' || d === 'android' || d === 'chromeos';

export const APP_STORE = 'https://apps.apple.com/app/id1635127079';
export const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.malwarebytes.android.ep';
export const MOBILE_APP = 'ThreatDown Mobile Security';

/** Best guess from the browser. iPads that ask for the desktop site look like a Mac: the page's script fixes that. */
export function deviceFromUA(ua: string): Device | '' {
  if (/CrOS/i.test(ua)) return 'chromeos';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Windows NT/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
  return '';
}

export type LinkDevices = { windows: boolean; mac: boolean; mobile: boolean; nebulaAccountId: string };

/**
 * Which devices this link can set up. Transfer, USB and single-PC (remote access) links stay Windows-only.
 * Phones only when the client's ThreatDown site has Mobile Security seats.
 */
export async function linkDevices(dep: any): Promise<LinkDevices> {
  const out: LinkDevices = { windows: !!(dep.include_netlock || dep.include_threatdown || dep.netlock_transfer), mac: false, mobile: false, nebulaAccountId: '' };
  if (!dep.include_threatdown || !dep.threatdown_site_id || !tdConfigured() || dep.netlock_transfer || dep.asset_id || dep.kind === 'usb') return out;
  const site = await getSite(dep.threatdown_site_id).catch(() => null);
  if (!site?.nebula_account_id) return out;
  out.nebulaAccountId = site.nebula_account_id;
  out.mac = true;
  const sp = await siteProducts(dep.threatdown_site_id).catch(() => null);
  out.mobile = !!sp?.have.includes('mobile');
  return out;
}

/** A fresh download URL for the site's Mac installer (valid for about a minute: redirect straight to it). */
export async function macInstallerUrl(nebulaAccountId: string): Promise<string> {
  const r: any = await tdGet(`/oneview/v1/accounts/${encodeURIComponent(nebulaAccountId)}/installers`);
  const url = r?.mac_os?.url || r?.mac_os?.link;
  if (!url) throw new Error('ThreatDown did not return a Mac installer for this client.');
  return url;
}

/** A new one-device Mobile Security activation code. */
export async function createMobileCode(nebulaAccountId: string): Promise<{ id: string; code: string; expires_at: string }> {
  const r: any = await tdPostWrite(`/oneview/v1/installation-token/${encodeURIComponent(nebulaAccountId)}`, {});
  const code = String(r?.token || '');
  if (!code) throw new Error('ThreatDown did not return an activation code.');
  return { id: String(r.id || ''), code, expires_at: String(r.expires_at || '') };
}

// ------------------------------------------------------------------ client instructions
// Plain steps, shared by the install page and the printable sheet. HTML-safe strings (no user data).

export function steps(d: Device, companyName: string): string[] {
  const co = companyName.replace(/[&<>"']/g, '');
  switch (d) {
    case 'windows': return [
      'Download the installer and open it. If Windows says it protected your PC, click <b>More info</b> then <b>Run anyway</b>.',
      'Click <b>Yes</b> when Windows asks for permission.',
      'Leave the window open until it says <b>All done</b> (a few minutes).',
    ];
    case 'mac': return [
      'Download the installer. <b>Don\'t rename the file</b>: its name links the Mac to your account.',
      'Open it from your Downloads folder and click <b>Continue</b> then <b>Install</b>. Enter your Mac password when asked.',
      'If your Mac says a <b>system extension was blocked</b> or asks to <b>filter network content</b>, click <b>Allow</b> (or open <b>System Settings → Privacy &amp; Security</b> and click <b>Allow</b> there).',
      'Open <b>System Settings → Privacy &amp; Security → Full Disk Access</b> and turn on every <b>ThreatDown</b> or <b>Malwarebytes</b> item. Your Mac may ask for your password.',
      `That's it. If you see a warning in the ThreatDown menu-bar icon, ${co} can talk you through it.`,
    ];
    case 'ios': return [
      'Tap <b>Get my activation code</b> on this page and keep the code handy.',
      `Install <b>${MOBILE_APP}</b> from the App Store (button below).`,
      'Open the app, accept the privacy policy and enter your activation code.',
      'Tap <b>Allow</b> for each thing it asks for (notifications, and adding a VPN configuration, which is how it blocks dangerous websites; it doesn\'t send your browsing anywhere).',
    ];
    case 'android': return [
      'Tap <b>Get my activation code</b> on this page and keep the code handy.',
      `Install <b>${MOBILE_APP}</b> from Google Play (button below).`,
      'Open the app, accept the privacy policy and enter your activation code.',
      'The app then lists the permissions it needs. Turn on each one, tapping <b>Allow</b> when Android asks.',
    ];
    case 'chromeos': return [
      'Tap <b>Get my activation code</b> on this page and keep the code handy.',
      `Install <b>${MOBILE_APP}</b> from Google Play on the Chromebook (button below).`,
      'Open the app, accept the privacy policy and enter your activation code.',
      'Turn on each permission the app asks for.',
    ];
  }
}
