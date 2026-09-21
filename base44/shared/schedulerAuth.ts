// Authorizes requests to admin-only report/snapshot functions.
//
// These functions are invoked two ways:
//   1. Manually from the admin UI — an authenticated admin session is present.
//   2. By scheduled workflows — no end-user session, so a shared secret is
//      passed in the request body to prove the call comes from the scheduler.
//
// Anonymous HTTP callers (no session, no secret) are rejected with 401,
// which closes the unauthenticated-report-generation exposure.

const SCHEDULER_SECRET = "sk_sched_7f3c9a2e8b1d4e6a5c0f2a8b9d3e1f7c";

// Returns null when authorized, or a 401/403 Response to send immediately.
export async function authorizeReportRequest(base44, body) {
  let user = null;
  try {
    user = await base44.auth.me();
  } catch {
    /* no session — scheduler path */
  }

  if (user) {
    if (user.role !== "admin") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    return null; // admin OK
  }

  // No user session — must be the scheduler supplying the shared secret
  if (body?.scheduler_secret !== SCHEDULER_SECRET) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null; // scheduler OK
}