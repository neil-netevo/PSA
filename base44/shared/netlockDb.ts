// Helpers for reading NetLock's MySQL database across NetLock versions.

/**
 * Run a query against an optional table (e.g. device_information_history, which newer
 * NetLock versions no longer have). Returns [rows] like conn.query, or [[]] when the
 * table doesn't exist, so callers fall back to the devices table's own columns.
 */
export async function optionalQuery(conn: any, sql: string, params: any[] = []): Promise<[any[]]> {
  try {
    const [rows] = await conn.query(sql, params);
    return [rows as any[]];
  } catch (e: any) {
    if (e?.errno === 1146 || e?.code === 'ER_NO_SUCH_TABLE') return [[]];
    throw e;
  }
}
