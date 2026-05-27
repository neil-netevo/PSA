import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Split into two groups so we can call in smaller batches if needed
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

  // Check if this is a partial request (for chunked mode)
  let body = {};
  try { body = await req.json(); } catch { body = {}; }

  const { chunk } = body; // chunk = index into ENTITIES array, or undefined for full run

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const summary = {};
  const errors = [];
  const entities = {};

  // If chunk mode: only process a slice of entities
  const CHUNK_SIZE = 10;
  const entitiesToProcess = chunk !== undefined
    ? ENTITIES.slice(chunk * CHUNK_SIZE, (chunk + 1) * CHUNK_SIZE)
    : ENTITIES;

  for (const entityName of entitiesToProcess) {
    try {
      // Fetch up to 5000 records per entity
      const records = await base44.asServiceRole.entities[entityName].list('-created_date', 5000);
      entities[entityName] = records;
      summary[entityName] = records.length;
    } catch (e) {
      errors.push(`${entityName}: ${e.message}`);
      entities[entityName] = [];
      summary[entityName] = 0;
    }
  }

  const totalRecords = Object.values(summary).reduce((a, b) => a + b, 0);

  // If chunk mode: just return the data, don't upload
  if (chunk !== undefined) {
    return Response.json({ success: true, entities, summary, errors, totalRecords });
  }

  // Full mode: assemble and upload
  const backup = {
    created_at: new Date().toISOString(),
    version: '1.0',
    source: 'manual',
    entities,
    summary,
    errors,
    total_records: totalRecords,
  };

  const jsonStr = JSON.stringify(backup);
  const blob = new TextEncoder().encode(jsonStr);

  const uploadRes = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file: blob });
  const fileUri = uploadRes.file_uri;

  // Store backup metadata
  const metaKey = `backup_${timestamp}`;
  await base44.asServiceRole.entities.AppSetting.create({
    key: metaKey,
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