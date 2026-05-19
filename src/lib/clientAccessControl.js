/**
 * Check if a user can access a client based on their role and NetLock tenant permissions
 * @param {Object} user - Current authenticated user
 * @param {Object} userPermission - User's permission record (if exists)
 * @param {Object} client - Client record to check access for
 * @returns {boolean} Whether the user can access this client
 */
export function canAccessClient(user, userPermission, client) {
  if (!user || !client) return false;

  const role = userPermission?.role || user.role || 'Technician';

  // Super Admin, Admin, Manager, Technician can access all clients
  if (['Super Admin', 'Admin', 'Manager', 'Technician'].includes(role)) {
    return true;
  }

  // Billing, ReadOnly, EPOS can only access clients they have explicit tenant access to
  if (!client.netlock_tenant_id) {
    // No tenant assigned - these roles can't access
    return false;
  }

  const tenantIds = userPermission?.netlock_tenant_ids || [];
  return tenantIds.includes(client.netlock_tenant_id);
}

/**
 * Filter clients based on user access permissions
 * @param {Object} user - Current authenticated user
 * @param {Object} userPermission - User's permission record (if exists)
 * @param {Array} clients - Array of clients to filter
 * @returns {Array} Filtered clients the user can access
 */
export function filterAccessibleClients(user, userPermission, clients) {
  return clients.filter(client => canAccessClient(user, userPermission, client));
}