import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { isSafeFetchUrl } from '../../shared/urlValidation.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['admin', 'manager', 'technician'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { url, current_why_needed } = await req.json();
    if (!url) return Response.json({ error: 'No URL provided' }, { status: 400 });
    if (!isSafeFetchUrl(url)) return Response.json({ error: 'URL not allowed' }, { status: 400 });

    const pageRes = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      }
    });

    if (!pageRes.ok) return Response.json({ error: `Failed to fetch page: ${pageRes.status}` }, { status: 400 });
    const html = await pageRes.text();

    // Extract image
    const candidates = [];
    const ogMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (ogMatch) candidates.push(ogMatch[1]);

    const twitterMatch = html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
    if (twitterMatch) candidates.push(twitterMatch[1]);

    let image_url = null;
    if (candidates.length > 0) {
      try { image_url = new URL(candidates[0], new URL(url).origin).href; } catch {}
    }

    // Extract specs via AI
    const cleanHtml = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .slice(0, 10000);

    let tech_specs = null;
    let why_needed = null;
    try {
      const aiResult = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: `Extract from this product page:
1. tech_specs: key technical specifications as pipe-separated list (e.g. "Intel i5 | 8GB RAM | 256GB SSD"). Only real specs, no pricing.
2. why_needed: Rewrite this explanation using ONLY specs found on the page: "${current_why_needed || ''}". Correct any wrong specs. Keep same tone.

Page text:
${cleanHtml}`,
        response_json_schema: {
          type: "object",
          properties: {
            tech_specs: { type: "string" },
            why_needed: { type: "string" }
          }
        }
      });
      tech_specs = aiResult?.tech_specs || null;
      why_needed = aiResult?.why_needed || null;
    } catch {}

    if (!image_url && !tech_specs) return Response.json({ error: 'No product data found on this page' }, { status: 404 });

    return Response.json({ image_url, tech_specs, why_needed });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});