import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Fetch all users and their permissions
    const [allUsers, permissions] = await Promise.all([
      base44.asServiceRole.entities.User.list(),
      base44.asServiceRole.entities.UserPermission.list(),
    ]);

    // Fetch all clients with NetLock tenants
    const clients = await base44.asServiceRole.entities.Client.list();
    const clientsWithTenant = clients.filter(c => c.netlock_tenant_id);

    let syncedCount = 0;

    // For each user, ensure they have access to all clients if they are Admin/Manager/Technician
    for (const appUser of allUsers) {
      const perm = permissions.find(p => p.user_email === appUser.email);
      const role = perm?.role || appUser.role || 'Technician';

      // Admin, Manager, Technician can see all tenants
      if (['Admin', 'Manager', 'Technician'].includes(role)) {
        // Grant access to all NetLock tenant IDs
        const tenantIds = clientsWithTenant.map(c => c.netlock_tenant_id).filter(Boolean);
        
        if (tenantIds.length > 0) {
          const updatedPerms = {
            ...perm,
            user_email: appUser.email,
            role,
            netlock_tenant_ids: tenantIds,
          };

          if (perm?.id) {
            await base44.asServiceRole.entities.UserPermission.update(perm.id, updatedPerms);
          } else {
            await base44.asServiceRole.entities.UserPermission.create(updatedPerms);
          }
          syncedCount++;
        }
      }
    }

    return Response.json({
      success: true,
      message: `Synced tenant permissions for ${syncedCount} users`,
      clientsWithTenant: clientsWithTenant.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});