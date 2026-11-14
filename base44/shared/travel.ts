// Driving time to appointments, with traffic.
//
//   Where from:  the appointment's "Travelling from" — Auto (the previous on-site appointment that
//                day, otherwise Home), Home, Previous appointment, or another address.
//   How long:    a live-traffic route from TomTom (TOMTOM_API_KEY) or Google (GOOGLE_MAPS_API_KEY).
//                For a future trip it's the traffic expected at that time of day; on the day it's
//                re-checked against live traffic (see appointmentReminder).
//   Leave by:    start − drive − arrival buffer (Settings → Travel & Traffic).
//
// Settings are AppSetting records in category "travel": home_address, buffer_minutes,
// warn_minutes, watch ("true"/"false").

import { companyFor } from './company.ts';

export const TZ = 'Europe/London';
const ON_SITE = new Set(['Residential Site', 'Business Site']);

export type TravelSettings = { home: string; buffer: number; warn: number; watch: boolean; provider: 'tomtom' | 'google' | null };
export type Leg = { minutes: number; typical_minutes: number; delay_minutes: number; km: number };
export type Plan = {
  needed: boolean;
  origin_kind?: 'home' | 'previous' | 'custom';
  origin_label?: string;
  origin_address?: string;
  previous_id?: string;
  travel_minutes?: number;
  travel_delay_minutes?: number;
  travel_km?: number;
  leave_by?: string;
  conflict_minutes?: number;      // how many minutes short the gap after the previous appointment is
  error?: string;
};

const env = (k: string) => (Deno.env.get(k) || '').trim();
// Overridable for testing against a stand-in service.
const TOMTOM = () => env('TOMTOM_BASE_URL') || 'https://api.tomtom.com';
const POSTCODES = () => env('POSTCODES_BASE_URL') || 'https://api.postcodes.io';
export const hm = (d: Date | string) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
const ukDay = (d: Date | string) => new Date(d).toLocaleDateString('sv-SE', { timeZone: TZ });

export function provider(): TravelSettings['provider'] {
  return env('TOMTOM_API_KEY') ? 'tomtom' : env('GOOGLE_MAPS_API_KEY') ? 'google' : null;
}

export async function travelSettings(base44: any): Promise<TravelSettings> {
  const db = (base44.asServiceRole || base44).entities;
  const rows = await db.AppSetting.filter({ category: 'travel' }).catch(() => []);
  const get = (k: string) => rows.find((r: any) => r.key === k)?.value;
  let home = String(get('home_address') || '').trim();
  if (!home) {
    const co = await companyFor(base44).catch(() => null);
    home = co?.address_one_line || '';
  }
  const num = (v: any, d: number) => (Number.isFinite(Number(v)) && String(v) !== '' ? Number(v) : d);
  return { home, buffer: num(get('buffer_minutes'), 10), warn: num(get('warn_minutes'), 10), watch: get('watch') !== 'false', provider: provider() };
}

/** Does this appointment involve driving somewhere? */
export function needsTravel(a: any) {
  if (!a || ['Cancelled', 'Completed'].includes(a.status)) return false;
  if (!String(a.address || '').trim()) return false;
  return ON_SITE.has(a.appointment_type) || a.appointment_type === 'Private';
}

// ---------------------------------------------------------------- map services

const geoCache = new Map<string, { lat: number; lon: number } | null>();
const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;

async function geocode(q: string): Promise<{ lat: number; lon: number } | null> {
  const key = q.toLowerCase().replace(/\s+/g, ' ').trim();
  if (geoCache.has(key)) return geoCache.get(key)!;
  let out: { lat: number; lon: number } | null = null;
  // A UK postcode is the most reliable thing in an address: try it first (postcodes.io, no key).
  const pc = POSTCODE.exec(q);
  if (pc) {
    try {
      const r = await fetch(`${POSTCODES()}/postcodes/${encodeURIComponent(`${pc[1]}${pc[2]}`)}`, { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      if (j?.result?.latitude) out = { lat: j.result.latitude, lon: j.result.longitude };
    } catch { /* fall through */ }
  }
  if (!out && env('TOMTOM_API_KEY')) {
    const r = await fetch(`${TOMTOM()}/search/2/geocode/${encodeURIComponent(q.replace(/\n/g, ', '))}.json?key=${env('TOMTOM_API_KEY')}&countrySet=GB&limit=1`, { signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    const p = j?.results?.[0]?.position;
    if (p) out = { lat: p.lat, lon: p.lon };
  }
  geoCache.set(key, out);
  return out;
}

const isoOffset = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, '+00:00');

/** Drive from → to. `at` = departure time (now or future). */
export async function route(from: string, to: string, at: Date): Promise<Leg> {
  const p = provider();
  if (!p) throw new Error('No traffic service set up (add TOMTOM_API_KEY or GOOGLE_MAPS_API_KEY on the server)');
  const depart = at.getTime() < Date.now() + 60_000 ? null : at;

  if (p === 'tomtom') {
    const [a, b] = await Promise.all([geocode(from), geocode(to)]);
    if (!a) throw new Error(`Couldn't find the starting address: ${from.replace(/\n/g, ', ')}`);
    if (!b) throw new Error(`Couldn't find the address: ${to.replace(/\n/g, ', ')}`);
    const qs = new URLSearchParams({
      key: env('TOMTOM_API_KEY'), traffic: 'true', travelMode: 'car', routeType: 'fastest', computeTravelTimeFor: 'all',
      departAt: depart ? isoOffset(depart) : 'now',
    });
    const r = await fetch(`${TOMTOM()}/routing/1/calculateRoute/${a.lat},${a.lon}:${b.lat},${b.lon}/json?${qs}`, { signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    const s = j?.routes?.[0]?.summary;
    if (!r.ok || !s) throw new Error(`Traffic service: ${j?.error?.description || j?.detailedError?.message || r.status}`);
    const mins = Math.round(s.travelTimeInSeconds / 60);
    const free = Math.round((s.noTrafficTravelTimeInSeconds ?? s.travelTimeInSeconds) / 60);
    return { minutes: mins, typical_minutes: free, delay_minutes: Math.max(0, mins - free), km: Math.round(s.lengthInMeters / 100) / 10 };
  }

  // Google Routes API (takes addresses directly).
  const body: any = {
    origin: { address: from.replace(/\n/g, ', ') }, destination: { address: to.replace(/\n/g, ', ') },
    travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE_OPTIMAL', regionCode: 'gb',
  };
  if (depart) body.departureTime = depart.toISOString();
  const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': env('GOOGLE_MAPS_API_KEY'), 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  const rt = j?.routes?.[0];
  if (!r.ok || !rt) throw new Error(`Traffic service: ${j?.error?.message || (r.ok ? 'no route found' : r.status)}`);
  const mins = Math.round(parseInt(rt.duration) / 60);
  const free = Math.round(parseInt(rt.staticDuration || rt.duration) / 60);
  return { minutes: mins, typical_minutes: free, delay_minutes: Math.max(0, mins - free), km: Math.round((rt.distanceMeters || 0) / 100) / 10 };
}

// ---------------------------------------------------------------- planning

const sameDiary = (a: any, b: any) => !a.assigned_to || !b.assigned_to || String(a.assigned_to).toLowerCase() === String(b.assigned_to).toLowerCase();

/** The appointment you'll be coming from: the last one that day ending before this starts. */
export function previousAppointment(appt: any, all: any[]) {
  const start = new Date(appt.start_time).getTime();
  return all
    .filter((x) => x.id !== appt.id && !['Cancelled'].includes(x.status) && x.end_time && x.start_time
      && ukDay(x.start_time) === ukDay(appt.start_time) && new Date(x.end_time).getTime() <= start + 60_000 && sameDiary(x, appt))
    .sort((x, y) => new Date(y.end_time).getTime() - new Date(x.end_time).getTime())[0] || null;
}

function origin(appt: any, all: any[], s: TravelSettings) {
  const from = appt.travel_from || 'auto';
  if (from === 'custom' && String(appt.travel_from_address || '').trim()) {
    return { kind: 'custom' as const, label: String(appt.travel_from_address).split(/[\n,]/)[0], address: appt.travel_from_address, prev: null };
  }
  if (from !== 'home') {
    const prev = previousAppointment(appt, all);
    // Coming from a site visit: start there. After a remote job or private time with no
    // address you're at home. "Auto" only uses visits that end within 4 hours of this one.
    const gapH = prev ? (new Date(appt.start_time).getTime() - new Date(prev.end_time).getTime()) / 3600_000 : 99;
    if (prev && needsTravel(prev) && (from === 'previous' || gapH <= 4)) {
      return { kind: 'previous' as const, label: prev.title || 'previous appointment', address: prev.address, prev };
    }
    if (prev && from === 'auto' && gapH <= 4) return { kind: 'home' as const, label: 'Home', address: s.home, prev };
  }
  return { kind: 'home' as const, label: 'Home', address: s.home, prev: null };
}

/** Work out the drive for an appointment. `all` = other appointments (for "previous"). `live` = traffic now. */
export async function planTravel(appt: any, all: any[], s: TravelSettings, opts: { live?: boolean } = {}): Promise<Plan> {
  if (!needsTravel(appt)) return { needed: false };
  const o = origin(appt, all, s);
  const base: Plan = { needed: true, origin_kind: o.kind, origin_label: o.label, origin_address: o.address, previous_id: o.prev?.id };
  if (!o.address) return { ...base, error: 'Set your home address in Settings → Travel & Traffic' };
  if (o.address.trim().toLowerCase() === String(appt.address).trim().toLowerCase()) {
    return { ...base, travel_minutes: 0, travel_delay_minutes: 0, travel_km: 0, leave_by: new Date(appt.start_time).toISOString() };
  }
  try {
    const start = new Date(appt.start_time);
    let leg: Leg;
    if (opts.live) {
      leg = await route(o.address, appt.address, new Date());
    } else {
      // Traffic depends on when you leave: estimate, then re-ask for that departure time.
      const firstGuess = new Date(start.getTime() - (s.buffer + 30) * 60_000);
      leg = await route(o.address, appt.address, firstGuess);
      const depart = new Date(start.getTime() - (s.buffer + leg.minutes) * 60_000);
      if (Math.abs(depart.getTime() - firstGuess.getTime()) > 15 * 60_000 && depart.getTime() > Date.now()) {
        leg = await route(o.address, appt.address, depart);
      }
    }
    const leave = new Date(start.getTime() - (s.buffer + leg.minutes) * 60_000);
    const plan: Plan = { ...base, travel_minutes: leg.minutes, travel_delay_minutes: leg.delay_minutes, travel_km: leg.km, leave_by: leave.toISOString() };
    if (o.prev && o.kind === 'previous') {
      const short = Math.round((new Date(o.prev.end_time).getTime() - leave.getTime()) / 60_000);
      if (short > 0) plan.conflict_minutes = short;
    }
    return plan;
  } catch (e) {
    return { ...base, error: (e as Error).message };
  }
}

/** The fields saved on the Appointment for a plan. */
export function planFields(p: Plan, live = false) {
  if (!p.needed) return { travel_minutes: null, leave_by: null, travel_origin_label: null, travel_error: null };
  const f: any = {
    travel_origin_label: p.origin_label || null,
    travel_error: p.error || null,
  };
  // The planned clash (if any) stays as the baseline; live checks don't overwrite it.
  if (!live) Object.assign(f, { travel_conflict_minutes: p.conflict_minutes || 0, travel_checked_at: new Date().toISOString() });
  if (!p.error) {
    Object.assign(f, live
      ? { travel_live_minutes: p.travel_minutes, leave_by_live: p.leave_by, travel_delay_minutes: p.travel_delay_minutes }
      : { travel_minutes: p.travel_minutes, travel_delay_minutes: p.travel_delay_minutes, travel_km: p.travel_km, leave_by: p.leave_by, travel_live_minutes: null, leave_by_live: null });
  }
  return f;
}

/** What the plan depends on — if this changes, the drive must be worked out again. */
export const planKey = (a: any, prev: any) =>
  [a.address, a.start_time, a.appointment_type, a.travel_from || 'auto', a.travel_from_address || '', a.status, prev?.id || '', prev?.address || '', prev?.end_time || ''].join('|');

export function describe(p: Plan) {
  if (!p.needed) return '';
  if (p.error) return p.error;
  const delay = p.travel_delay_minutes ? ` (incl. ${p.travel_delay_minutes} min traffic)` : '';
  return `${p.travel_minutes} min drive from ${p.origin_label}${delay} — leave by ${hm(p.leave_by!)}`;
}
