import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lock, LockOpen, Loader2 } from "lucide-react";
import { useClickitLock, unlockClickit, cancelClickitUnlock, lockClickit, refreshClickitLock } from "@/lib/clickitLock";

/** The password box for unlocking ClickIT records, and a "ClickIT unlocked" chip while unlocked. */
export default function ClickitUnlockHost() {
  const { unlocked, until, asking } = useClickitLock();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { refreshClickitLock(); }, []);
  useEffect(() => { if (asking) { setPw(""); setErr(""); } }, [asking]);

  const submit = async (e) => {
    e?.preventDefault();
    if (!pw) return;
    setBusy(true); setErr("");
    try { await unlockClickit(pw); setPw(""); } catch (x) { setErr(x?.data?.error || x?.response?.data?.error || x.message || "Wrong password"); }
    setBusy(false);
  };
  const mins = Math.max(1, Math.ceil((until - Date.now()) / 60000));

  return (
    <>
      <Dialog open={!!asking} onOpenChange={(o) => { if (!o && !busy) cancelClickitUnlock(); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Lock className="h-4 w-4 text-amber-600" />ClickIT record</DialogTitle>
            <DialogDescription>
              This was issued by ClickIT Group Ltd, so it's locked to keep the records correct. Type your PSA password to unlock ClickIT records for 15 minutes. Your change will then be saved, and it's recorded in the audit log.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-2">
            <Input type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Your password" />
            {err && <p className="text-sm text-red-600">{err}</p>}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={cancelClickitUnlock} disabled={busy}>Cancel</Button>
            <Button onClick={submit} disabled={busy || !pw}>{busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <LockOpen className="h-4 w-4 mr-1" />}Unlock and save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {unlocked && (
        <div className="print:hidden fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-full border border-amber-500/50 bg-amber-50 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 px-3 py-1.5 text-xs shadow">
          <LockOpen className="h-3.5 w-3.5" />ClickIT records unlocked · {mins} min left
          <button type="button" onClick={lockClickit} className="ml-1 underline hover:no-underline">Lock now</button>
        </div>
      )}
    </>
  );
}
