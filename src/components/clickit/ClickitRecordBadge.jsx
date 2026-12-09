import { Lock, LockOpen } from "lucide-react";
import { useClickitLock, requestClickitUnlock } from "@/lib/clickitLock";

/**
 * Shows that a record belongs to ClickIT and is locked, with an "Unlock to edit" button.
 * Pass locked={false} to show only the company (e.g. an open ClickIT-era ticket).
 */
export default function ClickitRecordBadge({ locked = true, label = "ClickIT record", className = "" }) {
  const { unlocked } = useClickitLock();
  if (!locked) return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 border border-amber-300/60 ${className}`}>{label}</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${unlocked ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200 border-emerald-300/60" : "bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 border-amber-300/60"} ${className}`}>
      {unlocked ? <LockOpen className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
      {label} · {unlocked ? "unlocked" : "locked"}
      {!unlocked && <button type="button" onClick={() => requestClickitUnlock("unlock button").catch(() => {})} className="underline hover:no-underline">Unlock to edit</button>}
    </span>
  );
}
