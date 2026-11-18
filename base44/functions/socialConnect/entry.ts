// Connect Facebook Pages (admins). Flow: start → Facebook login → callback here → Page tokens saved encrypted.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { publicBase } from '../../shared/campaign.ts';
import { encrypt, FB_SCOPES, graph, makeState, metaConfigured, readState, redirectUri } from '../../shared/social.ts';

const back = (q: string) => new Response(null, { status: 302, headers: { location: `/campaigns?tab=social&${q}` } });

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const sr = base44.asServiceRole;
  const url = new URL(req.url);

  // ── Facebook sends the browser back here (GET, no session: trust the signed state) ──
  if (req.method === 'GET') {
    const st = await readState(url.searchParams.get('state') || '');
    if (!st) return back('social_error=' + encodeURIComponent('The connection link expired. Please try again.'));
    if (url.searchParams.get('error')) return back('social_error=' + encodeURIComponent(url.searchParams.get('error_description') || 'Facebook login was cancelled'));
    try {
      const id = Deno.env.get('META_APP_ID')!, secret = Deno.env.get('META_APP_SECRET')!;
      const short = await graph('oauth/access_token', { client_id: id, client_secret: secret, redirect_uri: redirectUri(), code: url.searchParams.get('code') || '' });
      const long = await graph('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: id, client_secret: secret, fb_exchange_token: short.access_token });
      const pages = await graph('me/accounts', { fields: 'id,name,access_token,tasks,picture{url},link', limit: '100', access_token: long.access_token });
      const existing = await sr.entities.SocialAccount.filter({ platform: 'facebook' });
      let n = 0;
      for (const p of pages.data || []) {
        if (!(p.tasks || []).includes('CREATE_CONTENT')) continue;
        const data = {
          platform: 'facebook', name: p.name, page_id: p.id, picture_url: p.picture?.data?.url || '', link: p.link || `https://www.facebook.com/${p.id}`,
          token_enc: await encrypt(p.access_token), status: 'connected', connected_by: st.e, connected_at: new Date().toISOString(), last_error: '',
        };
        const old = existing.find((a: any) => a.page_id === p.id);
        if (old) await sr.entities.SocialAccount.update(old.id, data); else await sr.entities.SocialAccount.create({ ...data, is_default: existing.length === 0 && n === 0 });
        n++;
      }
      return back(n ? `connected=${n}` : 'social_error=' + encodeURIComponent('No Facebook Pages found that you can post to. Check you are an admin of the Page and allowed it during login.'));
    } catch (e) {
      return back('social_error=' + encodeURIComponent((e as Error).message));
    }
  }

  const user = await base44.auth.me().catch(() => null);
  if (!user || !['admin', 'manager', 'sales'].includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));

  if (body.action === 'status') {
    const accounts = await sr.entities.SocialAccount.list('name', 50).catch(() => []);
    return Response.json({
      meta_configured: metaConfigured(), redirect_uri: redirectUri(), public_base: publicBase(), is_admin: user.role === 'admin',
      accounts: accounts.map(({ token_enc: _t, ...a }: any) => a),
    });
  }

  if (user.role !== 'admin') return Response.json({ error: 'Only admins can connect or remove social accounts' }, { status: 403 });

  if (body.action === 'start') {
    if (!metaConfigured()) return Response.json({ error: 'Add META_APP_ID and META_APP_SECRET to the server settings first' }, { status: 400 });
    const p = new URLSearchParams({ client_id: Deno.env.get('META_APP_ID')!, redirect_uri: redirectUri(), state: await makeState(user.email), scope: FB_SCOPES, response_type: 'code' });
    return Response.json({ url: `https://www.facebook.com/${Deno.env.get('META_GRAPH_VERSION') || 'v23.0'}/dialog/oauth?${p}` });
  }

  if (body.action === 'disconnect') {
    await sr.entities.SocialAccount.delete(body.account_id);
    return Response.json({ success: true });
  }

  if (body.action === 'set_default') {
    for (const a of await sr.entities.SocialAccount.filter({ platform: 'facebook' })) {
      await sr.entities.SocialAccount.update(a.id, { is_default: a.id === body.account_id });
    }
    return Response.json({ success: true });
  }

  return Response.json({ error: 'Invalid action' }, { status: 400 });
});
