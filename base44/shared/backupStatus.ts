// The result of the last server backup (deploy/psa-backup.sh writes it into the uploads folder).
// { ok, at, message, size_mb, name } — or null if no backup has ever reported.
export type BackupStatus = { ok: boolean; at: string; message: string; size_mb?: number; name?: string; age_hours?: number; nas?: string; keep?: any; stored?: any } | null;

async function readJson(name: string) {
  const dir = Deno.env.get('DATA_DIR');
  if (!dir) return null;
  try {
    const s = JSON.parse(await Deno.readTextFile(`${dir}/uploads/${name}`));
    return { ...s, age_hours: Math.round((Date.now() - new Date(s.at).getTime()) / 36e5 * 10) / 10 };
  } catch {
    return null;
  }
}

export const readBackupStatus = (): Promise<BackupStatus> => readJson('.backup-status.json');
/** Result of the last `psa-restore-test` (deploy/psa-restore-test.sh). */
export const readRestoreTest = () => readJson('.restore-test-status.json');

/** A problem worth showing, or null when the last backup succeeded within 36 hours. */
export function backupProblem(s: BackupStatus): { severity: 'critical' | 'high'; title: string; detail: string } | null {
  if (!s) return { severity: 'high', title: 'No server backup recorded', detail: 'Set up psa-backup to the NAS (Settings → Backups)' };
  if (!s.ok) return { severity: 'critical', title: 'Last server backup failed', detail: `${s.message} — ${new Date(s.at).toLocaleString('en-GB', { timeZone: 'Europe/London' })}` };
  if ((s.age_hours ?? 0) > 36) return { severity: 'high', title: `No server backup for ${Math.round((s.age_hours ?? 0) / 24)} day(s)`, detail: `last good backup ${new Date(s.at).toLocaleString('en-GB', { timeZone: 'Europe/London' })}` };
  return null;
}
