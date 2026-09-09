import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Simple in-memory rate limiter (persists across requests on the same isolate)
const attempts = new Map<string, number[]>(); // email -> [timestamps]
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 5 * 60 * 1000; // 5 minutes

function checkRateLimit(email: string): boolean {
  const now = Date.now();
  const arr = (attempts.get(email) || []).filter(t => now - t < WINDOW_MS);
  if (arr.length >= MAX_ATTEMPTS) {
    attempts.set(email, arr);
    return false;
  }
  arr.push(now);
  attempts.set(email, arr);
  return true;
}

/**
 * Verifies that the provided email + password match a valid staff (admin) account.
 * Requires an existing authenticated session (re-authentication step).
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const sessionUser = await base44.auth.me();
    if (!sessionUser) {
      return Response.json({ verified: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { email, password } = await req.json();
    if (!email || !password) {
      return Response.json({ verified: false, error: 'Missing credentials' }, { status: 400 });
    }

    if (!checkRateLimit(email)) {
      return Response.json({ verified: false, error: 'Too many attempts. Try again later.' }, { status: 429 });
    }

    // Attempt to authenticate the user with the provided credentials
    const appId = Deno.env.get('BASE44_APP_ID');
    const authRes = await fetch(`https://api.base44.com/api/apps/${appId}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    if (!authRes.ok) {
      return Response.json({ verified: false, error: 'Invalid credentials' }, { status: 401 });
    }

    const data = await authRes.json();
    // Must be an admin/staff user
    if (data?.user?.role !== 'admin') {
      return Response.json({ verified: false, error: 'Staff access required' }, { status: 403 });
    }

    return Response.json({ verified: true });
  } catch (error) {
    return Response.json({ verified: false, error: error.message }, { status: 500 });
  }
});