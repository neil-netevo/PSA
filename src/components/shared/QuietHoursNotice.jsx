import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Clock } from "lucide-react";

// One request a minute, however many forms on the page ask.
let cache = { at: 0, p: null };
const fetchQuiet = () => {
  if (!cache.p || Date.now() - cache.at > 55_000) cache = { at: Date.now(), p: base44.functions.invoke("quietHoursStatus", {}).then((r) => r?.data || null).catch(() => null) };
  return cache.p;
};

/** Are quiet hours on right now? Checks once a minute. { quiet, from, until, send_after } or null. */
export function useQuietHours() {
  const [qh, setQh] = useState(null);
  useEffect(() => {
    let live = true;
    const check = () => fetchQuiet().then((v) => live && setQh(v));
    check();
    const t = setInterval(check, 60_000);
    return () => { live = false; clearInterval(t); };
  }, []);
  return qh;
}

export const fmtHold = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

/** "Sent to …", or when it was held for quiet hours, when it will go. */
export const sentText = (r) => r?.queued ? `Quiet hours: held for ${(r.to || []).join(", ")}, will send ${fmtHold(r.send_after)}` : `Sent to ${(r?.sent || []).join(", ")}`;

/**
 * Amber box shown while quiet hours are on: says the message will be held until they end,
 * with a "Send now anyway" tick box. Renders nothing outside quiet hours.
 * Pass the sender `{ ...payload, ...(skip ? { _skip_quiet_hours: true } : {}) }` where skip = qh?.quiet && sendNow.
 */
export default function QuietHoursNotice({ qh, sendNow, onSendNow, what = "email" }) {
  if (!qh?.quiet) return null;
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-xs flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="flex items-center gap-1.5 font-medium"><Clock className="h-3.5 w-3.5" /> Quiet hours ({qh.from}–{qh.until})</span>
      <span className="flex-1 min-w-[12rem]">{sendNow ? `This ${what} will go now.` : `This ${what} will be held and sent ${fmtHold(qh.send_after)}.`}</span>
      <label className="flex items-center gap-1.5 cursor-pointer font-medium">
        <input type="checkbox" checked={!!sendNow} onChange={(e) => onSendNow(e.target.checked)} className="h-3.5 w-3.5 accent-amber-600" />
        Send now anyway
      </label>
    </div>
  );
}
