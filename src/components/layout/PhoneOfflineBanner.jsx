import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { PhoneOff, X } from "lucide-react";

const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

/** A bar across the top while the business mobile isn't collecting texts (see phoneHealth). */
export default function PhoneOfflineBanner({ user }) {
  const [h, setH] = useState(null);
  const [hidden, setHidden] = useState("");
  const staff = ["admin", "manager", "technician", "billing", "sales"].includes(user?.role);
  useEffect(() => {
    if (!staff) return;
    let live = true;
    const load = () => base44.functions.invoke("phoneHealth", { action: "get" }).then((r) => { if (live) setH(r.data); }).catch(() => {});
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => { live = false; clearInterval(t); };
  }, [staff]);
  if (!h?.offline || hidden === h.since) return null;
  return (
    <div className="bg-amber-500/15 border-b border-amber-500/40 text-amber-900 dark:text-amber-200 px-4 py-1.5 text-sm flex items-center gap-2">
      <PhoneOff className="h-4 w-4 shrink-0" />
      <p className="flex-1 min-w-0">
        <span className="font-medium">Business mobile offline{h.since ? ` since ${fmt(h.since)}` : ""}.</span>{" "}
        {h.reason}. Texts to clients won't send, and incoming texts and call pop-ups won't arrive.{" "}
        {["admin", "manager"].includes(user?.role) && <a href="/settings?tab=cli" className="underline">Phone settings</a>}
      </p>
      <button onClick={() => setHidden(h.since)} title="Hide until it next goes offline"><X className="h-4 w-4" /></button>
    </div>
  );
}
