import { Lock, Unlock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Reusable vault unlock bar + inline re-auth form.
 * Driven by the useVaultUnlock hook's state.
 */
export default function VaultUnlockBar({
  unlocked,
  showUnlockForm,
  setShowUnlockForm,
  passwordInput,
  setPasswordInput,
  unlock,
  cancelUnlock,
  unlocking,
  unlockError,
}) {
  if (unlocked) return null;

  if (!showUnlockForm) {
    return (
      <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-2">
        <Lock className="h-4 w-4 text-amber-600 flex-shrink-0" />
        <p className="text-xs text-amber-700 dark:text-amber-400 flex-1">Vault is locked. Re-authenticate to reveal passwords.</p>
        <Button size="sm" variant="outline" onClick={() => setShowUnlockForm(true)} className="h-7 text-xs border-amber-300 text-amber-700 dark:text-amber-400">
          <Unlock className="h-3 w-3 mr-1" /> Unlock
        </Button>
      </div>
    );
  }

  return (
    <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-lg p-3 space-y-2">
      <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Re-authenticate to unlock vault</p>
      <Input
        type="password"
        value={passwordInput}
        onChange={e => setPasswordInput(e.target.value)}
        onKeyDown={e => e.key === "Enter" && unlock()}
        placeholder="Enter your password"
        className="h-8 text-sm"
        autoFocus
      />
      {unlockError && <p className="text-xs text-red-500">{unlockError}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={unlock} disabled={unlocking || !passwordInput} className="h-7 text-xs">
          {unlocking ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Unlock className="h-3 w-3 mr-1" />}
          {unlocking ? "Verifying..." : "Unlock"}
        </Button>
        <Button size="sm" variant="outline" onClick={cancelUnlock} className="h-7 text-xs">Cancel</Button>
      </div>
      <p className="text-[10px] text-muted-foreground">Vault auto-locks after 15 minutes. Reveals are audit-logged.</p>
    </div>
  );
}