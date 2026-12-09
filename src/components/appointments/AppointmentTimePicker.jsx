import { useEffect, useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronLeft, ChevronRight, Clock, Loader2, Keyboard, CalendarDays } from "lucide-react";

// Bookable window shown as slots: 30-minute slots from 10:00, the last one ending at 14:00.
export const SLOT_FROM = 10 * 60;
export const SLOT_TO = 14 * 60;
export const SLOT_STEP = 30;
// Other times still offered (smaller, outside the highlighted window).
export const DAY_FROM = 8 * 60;
export const DAY_TO = 18 * 60;
const DURATIONS = [[30, "30 min"], [60, "1 hr"], [90, "1½ hr"], [120, "2 hr"], [180, "3 hr"]];
const DOW = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const pad = (n) => String(n).padStart(2, "0");
// "YYYY-MM-DDTHH:mm" in local time (what the form keeps)
export const toLocalStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const atMinutes = (day, mins) => { const d = new Date(day); d.setHours(0, 0, 0, 0); d.setMinutes(mins); return d; };
const minsOf = (d) => d.getHours() * 60 + d.getMinutes();
const label = (mins) => `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;
const sameDay = (a, b) => a && b && dayKey(a) === dayKey(b);

/**
 * Date + time chooser for appointments: month calendar, 30-minute slots 10:00–14:00 that show
 * what is already booked for the engineer, a duration, and a clock face for any other time
 * (pick the hour, then the half hour).
 */
export default function AppointmentTimePicker({ start, end, onChange, assignedTo, excludeId }) {
  const startD = start ? new Date(start) : null;
  const endD = end ? new Date(end) : null;
  const duration = startD && endD && endD > startD ? Math.round((endD - startD) / 60000) : 60;

  const [month, setMonth] = useState(() => { const d = startD || new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [appts, setAppts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("slots"); // slots | clock | type
  const [clockFor, setClockFor] = useState("start");

  // Load everything booked in the visible month (plus a day either side for time zones).
  useEffect(() => {
    const from = new Date(month); from.setDate(from.getDate() - 7);
    const to = new Date(month.getFullYear(), month.getMonth() + 1, 8);
    setLoading(true);
    base44.entities.Appointment.filter({
      start_time: { $gte: from.toISOString(), $lt: to.toISOString() },
      status: { $nin: ["Cancelled"] },
    }, "start_time", 1000)
      .then(r => setAppts(r || [])).catch(() => setAppts([]))
      .finally(() => setLoading(false));
  }, [month.getTime()]);

  // Only the chosen engineer's diary counts; with nobody chosen, every booking counts.
  const busy = useMemo(() => appts
    .filter(a => a.id !== excludeId && a.start_time && a.end_time)
    .filter(a => !assignedTo || (a.assigned_to || "").toLowerCase() === assignedTo.toLowerCase())
    .map(a => ({ s: new Date(a.start_time), e: new Date(a.end_time), title: a.title, who: a.assigned_to })),
  [appts, assignedTo, excludeId]);

  const clashes = (s, e) => busy.filter(b => b.s < e && b.e > s);

  const setTimes = (s, mins = duration) => onChange(toLocalStr(s), toLocalStr(new Date(s.getTime() + mins * 60000)));
  const pickDay = (day) => {
    const keep = startD ? minsOf(startD) : SLOT_FROM;
    setTimes(atMinutes(day, keep));
  };

  // ---- month grid -----------------------------------------------------------
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const firstCell = new Date(month); firstCell.setDate(1 - ((month.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(firstCell); d.setDate(firstCell.getDate() + i); return d; });
  const slotStarts = [];
  for (let m = SLOT_FROM; m < SLOT_TO; m += SLOT_STEP) slotStarts.push(m);
  const freeCount = (day) => slotStarts.filter(m => {
    const s = atMinutes(day, m);
    return clashes(s, new Date(s.getTime() + SLOT_STEP * 60000)).length === 0;
  }).length;

  const day = startD || today;

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Calendar */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              className="p-1 rounded hover:bg-muted text-muted-foreground"><ChevronLeft className="h-4 w-4" /></button>
            <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
              {loading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </span>
            <button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              className="p-1 rounded hover:bg-muted text-muted-foreground"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {DOW.map(d => <div key={d} className="text-[10px] font-medium text-muted-foreground py-1">{d}</div>)}
            {cells.map(d => {
              const inMonth = d.getMonth() === month.getMonth();
              const past = d < today && !sameDay(d, startD);
              const sel = sameDay(d, startD);
              const weekend = d.getDay() === 0 || d.getDay() === 6;
              const free = !past && inMonth ? freeCount(d) : null;
              return (
                <button key={d.toISOString()} type="button" disabled={past} onClick={() => pickDay(d)}
                  title={free != null ? `${free} of ${slotStarts.length} slots free` : undefined}
                  className={`relative h-9 rounded-md text-xs flex flex-col items-center justify-center transition-colors
                    ${sel ? "bg-blue-600 text-white font-semibold" : past ? "text-muted-foreground/40 cursor-not-allowed" : "hover:bg-muted text-foreground"}
                    ${!inMonth && !sel ? "opacity-40" : ""} ${weekend && !sel && !past ? "text-muted-foreground" : ""}
                    ${sameDay(d, today) && !sel ? "ring-1 ring-blue-400" : ""}`}>
                  {d.getDate()}
                  {free != null && (
                    <span className={`absolute bottom-0.5 h-1 w-1 rounded-full ${sel ? "bg-white" : free === 0 ? "bg-red-500" : free < slotStarts.length ? "bg-amber-500" : "bg-green-500"}`} />
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex gap-3 mt-2 text-[10px] text-muted-foreground justify-center"><span>10–2:</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-green-500" />All free</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />Some free</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-red-500" />Full</span>
          </div>
        </div>

        {/* Slots / clock / typed */}
        <div className="min-w-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-foreground">
              {day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
            </span>
            <div className="flex rounded-md border border-border overflow-hidden text-[11px]">
              {[["slots", CalendarDays, "Slots"], ["clock", Clock, "Clock"], ["type", Keyboard, "Type"]].map(([k, Icon, l]) => (
                <button key={k} type="button" onClick={() => { setMode(k); setClockFor("start"); }}
                  className={`px-2 py-1 flex items-center gap-1 ${mode === k ? "bg-blue-600 text-white" : "bg-background text-muted-foreground hover:text-foreground"}`}>
                  <Icon className="h-3 w-3" />{l}
                </button>
              ))}
            </div>
          </div>

          {mode === "slots" && (() => {
            const slotBtn = (m, main) => {
              const s = atMinutes(day, m);
              const e = new Date(s.getTime() + duration * 60000);
              const hit = clashes(s, e);
              const slotHit = clashes(s, new Date(s.getTime() + SLOT_STEP * 60000));
              const sel = startD && minsOf(startD) === m;
              const gone = s < new Date();
              const blocked = slotHit.length > 0 || gone;
              return (
                <button key={m} type="button" disabled={blocked} onClick={() => setTimes(s)}
                  title={slotHit.length ? `Booked: ${slotHit.map(b => `${b.title}${b.who && !assignedTo ? ` (${b.who})` : ""}`).join(", ")}`
                    : hit.length ? `Free, but ${duration} min runs into ${hit[0].title}` : gone ? "Already passed" : main ? "Free" : "Free (outside the main 10:00–14:00 hours)"}
                  className={`rounded-md border tabular-nums transition-colors ${main ? "py-2 text-sm font-semibold" : "py-1 text-xs"}
                    ${sel ? "bg-blue-600 border-blue-600 text-white"
                      : blocked ? "bg-muted/60 border-border text-muted-foreground/50 line-through cursor-not-allowed"
                      : hit.length ? "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-200"
                      : main ? "bg-background border-green-400 text-foreground hover:bg-green-50 dark:border-green-600 dark:hover:bg-green-900/30"
                      : "bg-background border-dashed border-border text-muted-foreground hover:text-foreground hover:bg-muted"}`}>
                  {label(m)}{main && <span className="text-[10px] font-normal opacity-70"> – {label(m + SLOT_STEP)}</span>}
                </button>
              );
            };
            const range = (from, to) => { const r = []; for (let m = from; m < to; m += SLOT_STEP) r.push(m); return r; };
            return (
              <div className="space-y-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Earlier</p>
                  <div className="grid grid-cols-4 gap-1">{range(DAY_FROM, SLOT_FROM).map(m => slotBtn(m, false))}</div>
                </div>
                <div className="rounded-lg border-2 border-green-400 dark:border-green-600 bg-green-50/60 dark:bg-green-950/30 p-2">
                  <p className="text-[11px] font-semibold text-green-800 dark:text-green-300 mb-1.5">★ Main booking hours 10:00 – 14:00</p>
                  <div className="grid grid-cols-2 gap-1.5">{slotStarts.map(m => slotBtn(m, true))}</div>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Later</p>
                  <div className="grid grid-cols-4 gap-1">{range(SLOT_TO, DAY_TO).map(m => slotBtn(m, false))}</div>
                </div>
              </div>
            );
          })()}

          {mode === "clock" && (
            <div>
              <div className="flex justify-center gap-1 mb-1 text-[11px]">
                {[["start", "Start"], ["end", "End"]].map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setClockFor(k)}
                    className={`px-2.5 py-0.5 rounded-full border ${clockFor === k ? "bg-blue-600 border-blue-600 text-white" : "border-border text-muted-foreground"}`}>
                    {l} {k === "start" ? (startD ? label(minsOf(startD)) : "") : (endD ? label(minsOf(endD)) : "")}
                  </button>
                ))}
              </div>
              <ClockFace key={clockFor + dayKey(day)}
                value={clockFor === "start" ? (startD ? minsOf(startD) : SLOT_FROM) : (endD ? minsOf(endD) : SLOT_FROM + 60)}
                busyAt={(mins) => { const s = atMinutes(day, mins); return clashes(s, new Date(s.getTime() + SLOT_STEP * 60000)); }}
                onPick={(mins) => {
                  if (clockFor === "start") { setTimes(atMinutes(day, mins)); setClockFor("end"); }
                  else {
                    let e = atMinutes(day, mins);
                    const s = startD || atMinutes(day, SLOT_FROM);
                    if (e <= s) e = new Date(s.getTime() + SLOT_STEP * 60000);
                    onChange(toLocalStr(s), toLocalStr(e));
                  }
                }} />
            </div>
          )}

          {mode === "type" && (
            <div className="space-y-2">
              <label className="text-[11px] text-muted-foreground block">Start
                <input type="datetime-local" value={start || ""} onChange={e => {
                  if (!e.target.value) return;
                  const s = new Date(e.target.value);
                  onChange(e.target.value, toLocalStr(new Date(s.getTime() + duration * 60000)));
                }} className="mt-0.5 w-full rounded-md bg-background border border-input text-foreground text-sm px-2 py-1.5" />
              </label>
              <label className="text-[11px] text-muted-foreground block">End
                <input type="datetime-local" value={end || ""} onChange={e => e.target.value && onChange(start, e.target.value)}
                  className="mt-0.5 w-full rounded-md bg-background border border-input text-foreground text-sm px-2 py-1.5" />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Duration + summary */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border">
        <span className="text-xs text-muted-foreground mr-1">Length</span>
        {DURATIONS.map(([m, l]) => (
          <button key={m} type="button" onClick={() => startD && setTimes(startD, m)}
            className={`px-2.5 py-1 rounded-full border text-xs ${duration === m ? "bg-blue-600 border-blue-600 text-white" : "bg-background border-border text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>
      {startD && endD && (
        <p className="text-sm text-foreground">
          <strong>{startD.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</strong>,{" "}
          {label(minsOf(startD))} – {label(minsOf(endD))}
          {clashes(startD, endD).length > 0 && (
            <span className="block text-xs text-red-600 font-medium mt-0.5">
              Overlaps {clashes(startD, endD).map(b => `${b.title} (${label(minsOf(b.s))}–${label(minsOf(b.e))})`).join(", ")}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/** Clock face: tap the hour, then the half of the dial for :00–:30 or :30–:00. */
function ClockFace({ value, onPick, busyAt }) {
  const [hour, setHour] = useState(null); // 0–23 once chosen
  const [pm, setPm] = useState(value >= 12 * 60);
  const [pmTouched, setPmTouched] = useState(false);
  const size = 210, c = size / 2, r = 80;
  const curH = Math.floor(value / 60), curM = value % 60;

  const inWindow = (h24) => h24 * 60 >= SLOT_FROM && h24 * 60 < SLOT_TO;
  const to24 = (h12, isPm) => (h12 % 12) + (isPm ? 12 : 0);
  const pos = (i, rad) => { const a = (i / 12) * 2 * Math.PI - Math.PI / 2; return [c + rad * Math.cos(a), c + rad * Math.sin(a)]; };

  // Step 1: hours
  if (hour == null) {
    return (
      <div className="flex flex-col items-center">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="select-none">
          <circle cx={c} cy={c} r={c - 4} className="fill-background stroke-border" strokeWidth="1.5" />
          {Array.from({ length: 12 }, (_, i) => {
            const h12 = i === 0 ? 12 : i;
            const h24 = to24(h12, pm);
            const [x, y] = pos(i, r);
            const sel = h24 === curH;
            const win = inWindow(h24);
            return (
              <g key={i} className="cursor-pointer" onClick={() => {
                // Working-day guess: 7–11 morning, 12–6 afternoon. AM/PM can still be flipped first.
                const usePm = pmTouched ? pm : (h12 === 12 || h12 <= 6);
                setPm(usePm); setHour(to24(h12, usePm));
              }}>
                <circle cx={x} cy={y} r="16"
                  className={sel ? "fill-blue-600" : win ? "fill-green-100 dark:fill-green-900/50 hover:fill-green-200" : "fill-transparent hover:fill-muted"} />
                <text x={x} y={y} textAnchor="middle" dominantBaseline="central"
                  className={`text-sm font-semibold ${sel ? "fill-white" : win ? "fill-green-800 dark:fill-green-200" : "fill-foreground"}`}>{h12}</text>
              </g>
            );
          })}
          <circle cx={c} cy={c} r="3" className="fill-blue-600" />
          <text x={c} y={c + 22} textAnchor="middle" className="fill-muted-foreground text-[10px]">pick the hour</text>
        </svg>
        <div className="flex gap-1 text-xs mt-1">
          {[[false, "AM"], [true, "PM"]].map(([v, l]) => (
            <button key={l} type="button" onClick={() => { setPm(v); setPmTouched(true); }}
              className={`px-3 py-0.5 rounded-full border ${pm === v ? "bg-blue-600 border-blue-600 text-white" : "border-border text-muted-foreground"}`}>{l}</button>
          ))}
        </div>
        <p className="text-[10px] text-muted-foreground mt-1">Green hours are the 10:00–14:00 booking window</p>
      </div>
    );
  }

  // Step 2: the two 30-minute halves of that hour
  const halves = [0, 30].map(m => ({ m, mins: hour * 60 + m, hit: busyAt(hour * 60 + m) }));
  const arc = (fromMin) => {
    // half of the dial: :00–:30 is the right half, :30–:00 the left
    const R = c - 8;
    const a0 = (fromMin / 60) * 2 * Math.PI - Math.PI / 2, a1 = ((fromMin + 30) / 60) * 2 * Math.PI - Math.PI / 2;
    return `M ${c} ${c} L ${c + R * Math.cos(a0)} ${c + R * Math.sin(a0)} A ${R} ${R} 0 0 1 ${c + R * Math.cos(a1)} ${c + R * Math.sin(a1)} Z`;
  };
  const hourAngle = ((hour % 12) / 12) * 2 * Math.PI - Math.PI / 2;

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="select-none">
        <circle cx={c} cy={c} r={c - 4} className="fill-background stroke-border" strokeWidth="1.5" />
        {halves.map(({ m, mins, hit }) => {
          const sel = curH === hour && curM === m;
          const busyHalf = hit.length > 0;
          const [lx, ly] = [c + (m === 0 ? 1 : -1) * (c / 2.1), c];
          return (
            <g key={m} className="cursor-pointer" onClick={() => onPick(mins)}>
              <title>{busyHalf ? `Booked: ${hit.map(b => b.title).join(", ")}` : `${label(mins)} – ${label(mins + 30)}`}</title>
              <path d={arc(m)} strokeWidth="2"
                className={`stroke-background ${sel ? "fill-blue-600" : busyHalf ? "fill-red-100 hover:fill-red-200 dark:fill-red-900/40" : "fill-green-100 hover:fill-green-200 dark:fill-green-900/40 dark:hover:fill-green-800/60"}`} />
              <text x={lx} y={ly - 6} textAnchor="middle" dominantBaseline="central"
                className={`text-base font-bold tabular-nums ${sel ? "fill-white" : "fill-foreground"}`}>{label(mins)}</text>
              <text x={lx} y={ly + 12} textAnchor="middle" dominantBaseline="central"
                className={`text-[10px] ${sel ? "fill-white" : busyHalf ? "fill-red-700 dark:fill-red-300" : "fill-muted-foreground"}`}>
                {busyHalf ? "booked" : `to ${label(mins + 30)}`}
              </text>
            </g>
          );
        })}
        {/* hour hand */}
        <line x1={c} y1={c} x2={c + 38 * Math.cos(hourAngle)} y2={c + 38 * Math.sin(hourAngle)} className="stroke-foreground/40" strokeWidth="3" strokeLinecap="round" />
        <circle cx={c} cy={c} r="4" className="fill-foreground/60" />
      </svg>
      <button type="button" onClick={() => setHour(null)} className="text-xs text-blue-600 hover:underline mt-1">
        ← change hour ({label(hour * 60)})
      </button>
    </div>
  );
}
