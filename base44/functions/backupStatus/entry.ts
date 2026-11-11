import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { backupProblem, readBackupStatus, readRestoreTest } from '../../shared/backupStatus.ts';

// Settings → Backups: the last nightly server backup to the NAS.
Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Only an admin can see this' }, { status: 403 });
  const [status, restore] = await Promise.all([readBackupStatus(), readRestoreTest()]);
  return Response.json({ status, restore, problem: backupProblem(status), self_hosted: !!Deno.env.get('DATA_DIR') });
});
