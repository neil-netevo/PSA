import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const ENTITIES = [
  'Client', 'ClientContact', 'ClientNote', 'ClientCommsLog', 'ClientCredit',
  'Ticket', 'TicketNote', 'TimeLog', 'ThirdPartyRepair',
  'Invoice', 'Quote', 'Contract', 'RecurringSchedule',
  'Asset', 'Product', 'ProductCategory', 'Vendor',
  'CRMTask', 'Appointment', 'Campaign', 'CampaignTemplate', 'CampaignSend',
  'RMMAlert', 'RMMNode', 'RMMTemplate',
  'NetLockAlertRule', 'NetLockAlertFired',
  'AcronisClient', 'SecureCredential',
  'PartsOrder', 'PartsOrderLine',
  'SLAPolicy', 'StatusConfig', 'WorkflowTemplate', 'TicketTemplate',
  'WorkingHours', 'Holiday', 'EmailTemplate', 'SMSTemplate',
  'AppSetting', 'UserPermission', 'AuditLog',
  'Sale', 'Expense', 'IntakeForm', 'Script', 'ScriptRun',
  'DeviceManufacturer', 'DeviceModel', 'DeviceMetricHistory',
  'ContractTemplate', 'ReportTemplate', 'CLIQueue',
  'Notification', 'ChatMessage',
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  // Allow scheduled (no user) OR admin user
  let isScheduled = false;
  try {
    const user = await base44.auth.me();
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
  } catch {
    // No auth = called by scheduler
    isScheduled = true;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backup = {
    created_at: new Date().toISOString(),
    version: '1.0',
    source: isScheduled ? 'scheduled' : 'manual',
    entities: {},
    summary: {},
  };

  const errors = [];

  for (const entityName of ENTITIES) {
    try {
      const records = await base44.asServiceRole.entities[entityName].list('-created_date', 10000);
      backup.entities[entityName] = records;
      backup.summary[entityName] = records.length;
      await sleep(100); // avoid rate limiting
    } catch (e) {
      errors.push(`${entityName}: ${e.message}`);
      backup.entities[entityName] = [];
      backup.summary[entityName] = 0;
    }
  }

  backup.errors = errors;
  backup.total_records = Object.values(backup.summary).reduce((a, b) => a + b, 0);

  const jsonStr = JSON.stringify(backup, null, 2);
  const blob = new TextEncoder().encode(jsonStr);

  // Upload to private storage
  const formData = new FormData();
  formData.append('file', new Blob([blob], { type: 'application/json' }), `backup-${timestamp}.json`);

  const uploadRes = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file: blob });
  const fileUri = uploadRes.file_uri;

  // Store backup metadata in AppSetting so we can list/download later
  const metaKey = `backup_${timestamp}`;
  await base44.asServiceRole.entities.AppSetting.create({
    key: metaKey,
    value: fileUri,
    category: 'backup',
  });

  // Keep only last 14 backups — clean up older ones
  try {
    const allBackupSettings = await base44.asServiceRole.entities.AppSetting.filter({ category: 'backup' });
    allBackupSettings.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    const toRemove = allBackupSettings.slice(14);
    for (const old of toRemove) {
      await base44.asServiceRole.entities.AppSetting.delete(old.id);
    }
  } catch (_) {}

  return Response.json({
    success: true,
    timestamp,
    file_uri: fileUri,
    total_records: backup.total_records,
    summary: backup.summary,
    errors,
  });
});