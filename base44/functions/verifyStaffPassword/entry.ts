import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

/**
 * Verifies that the provided email + password match a valid staff (admin) account.
 * Used to gate destructive operations like booking data deletion.
 */
Deno.serve(async (req) => {
  try {
    const { email, password } = await req.json();
    if (!email || !password) {
      return Response.json({ verified: false, error: 'Missing credentials' }, { status: 400 });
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