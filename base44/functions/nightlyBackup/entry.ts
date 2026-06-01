import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const ENTITIES = [
  'Client', 'ClientContact', 'ClientNote', 'ClientCommsLog', 'ClientCredit',
  'Ticket', 'TicketNote', 'TimeLog', 'ThirdPartyRepair',
  'Invoice', 'Quote', 'Contract', 'RecurringSchedule',
  'Asset', 'Product', 'ProductCategory', 'Vendor',
  'CRMTask', 'Appointment', 'CampaignTemplate', 'CampaignSend',
  'RMMAlert', 'RMMNode', 'RMMTemplate',
  'NetLockAlertRule', 'NetLockAlertFired',
  'AcronisClient', 'SecureCredential',
  'PartsOrder', 'PartsOrderLine',
  'SLAPolicy', 'StatusConfig', 'WorkflowTemplate', 'TicketTemplate',
  'WorkingHours', 'Holiday', 'EmailTemplate', 'SMSTemplate',
  'AppSetting', 'UserPermission', 'AuditLog',
  'Sale', 'Expense', 'IntakeForm',
  'DeviceManufacturer', 'DeviceModel',
  'ContractTemplate', 'ReportTemplate',
  'Notification', 'ChatMessage',
];

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  // Allow scheduled (no user) OR admin user
  try {
    const user = await base44.auth.me();
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
  } catch {
    // No auth = called by scheduler, allow
  }

  let body = {};
  try { body = await req.json(); } catch { body = {}; }

  const { entity_index } = body;

  // Single-entity mode: fetch one entity, upload it, return the file_uri
  // This allows the scheduler/UI to call this function once per entity in a loop
  if (entity_index !== undefined) {
    const entityName = ENTITIES[entity_index];
    if (!entityName) {
      return Response.json({ error: 'Invalid entity_index' }, { status: 400 });
    }
    try {
      const records = await base44.asServiceRole.entities[entityName].list('-created_date', 1000);
      const jsonStr = JSON.stringify({ entity: entityName, records, count: records.length });
      const file = new File([jsonStr], `${entityName}.json`, { type: 'application/json' });
      const uploadRes = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
      return Response.json({ success: true, entity: entityName, count: records.length, file_uri: uploadRes.file_uri });
    } catch (e) {
      return Response.json({ success: false, entity: entityName, error: e.message });
    }
  }

  // Full backup mode: process entities in small batches sequentially
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const summary = {};
  const errors = [];
  const entityFiles = {};

  // Process 5 entities at a time to balance memory vs time
  const BATCH_SIZE = 5;
  for (let i = 0; i < ENTITIES.length; i += BATCH_SIZE) {
    const batch = ENTITIES.slice(i, i + BATCH_SIZE);
    for (const entityName of batch) {
      try {
        const records = await base44.asServiceRole.entities[entityName].list('-created_date', 1000);
        summary[entityName] = records.length;

        // Upload immediately and let GC free the memory
        const jsonStr = JSON.stringify({ entity: entityName, records });
        const file = new File([jsonStr], `${entityName}.json`, { type: 'application/json' });
        const uploadRes = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
        entityFiles[entityName] = uploadRes.file_uri;
      } catch (e) {
        errors.push(`${entityName}: ${e.message}`);
        summary[entityName] = 0;
      }
    }
  }

  const totalRecords = Object.values(summary).reduce((a, b) => a + b, 0);

  // Upload manifest
  const manifest = {
    created_at: new Date().toISOString(),
    version: '2.0',
    timestamp,
    total_records: totalRecords,
    summary,
    errors,
    entity_files: entityFiles,
  };

  const manifestFile = new File([JSON.stringify(manifest)], 'manifest.json', { type: 'application/json' });
  const manifestUpload = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file: manifestFile });
  const fileUri = manifestUpload.file_uri;

  // Store backup metadata
  await base44.asServiceRole.entities.AppSetting.create({
    key: `backup_${timestamp}`,
    value: fileUri,
    category: 'backup',
  });

  // Keep only last 14 backups
  try {
    const allBackups = await base44.asServiceRole.entities.AppSetting.filter({ category: 'backup' });
    allBackups.sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
    for (const old of allBackups.slice(14)) {
      await base44.asServiceRole.entities.AppSetting.delete(old.id);
    }
  } catch (_) {}

  return Response.json({
    success: true,
    timestamp,
    file_uri: fileUri,
    total_records: totalRecords,
    summary,
    errors,
  });
});