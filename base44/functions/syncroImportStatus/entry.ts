import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  
  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  
  try {
    const checkpoint = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_checkpoint' });
    const lastSync = await base44.asServiceRole.entities.AppSetting.filter({ key: 'syncroImportPhoneNumbers_lastSync' });
    
    const currentIndex = checkpoint.length > 0 ? parseInt(checkpoint[0].value, 10) : 0;
    const lastSyncTime = lastSync.length > 0 ? lastSync[0].value : null;
    
    return Response.json({
      current_position: currentIndex,
      last_sync: lastSyncTime,
      message: currentIndex > 0 ? `Currently at record ${currentIndex}` : 'No active sync'
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});