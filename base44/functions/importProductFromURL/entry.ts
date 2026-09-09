import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import { isSafeFetchUrl } from '../../shared/urlValidation.ts';

Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') {
      return Response.json({ error: 'POST required' }, { status: 405 });
    }

    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!['admin', 'manager'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const { url } = body;
    if (!url || typeof url !== 'string') {
      return Response.json({ error: 'URL is required' }, { status: 400 });
    }
    if (!isSafeFetchUrl(url)) {
      return Response.json({ error: 'URL not allowed' }, { status: 400 });
    }

    let response;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
    } catch (err) {
      return Response.json({ error: 'Failed to fetch URL', details: err.message }, { status: 400 });
    }

    if (!response.ok) {
      return Response.json({ error: `HTTP ${response.status}` }, { status: 400 });
    }

    const html = await response.text();
    const extracted = extractProductData(html, url);

    return Response.json({ success: true, data: extracted });
  } catch (error) {
    console.error('Import error:', error);
    return Response.json({ error: error.message || 'Unknown error' }, { status: 500 });
  }
});

function extractProductData(html, url) {
  try {
    const data = {
      name: '',
      description: '',
      sell_price: 0,
      pdf: url,
    };

    // Extract title
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch) {
      data.name = titleMatch[1].trim().split('|')[0].trim().substring(0, 200);
    }

    // Extract from meta description
    const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
    if (descMatch) {
      data.description = descMatch[1].trim().substring(0, 500);
    }

    // Extract from og:title
    if (!data.name) {
      const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
      if (ogTitle) data.name = ogTitle[1].trim().substring(0, 200);
    }

    // Extract from og:description
    if (!data.description) {
      const ogDesc = html.match(/<meta\s+property="og:description"\s+content="([^"]+)"/i);
      if (ogDesc) data.description = ogDesc[1].trim().substring(0, 500);
    }

    // Try to extract price
    const priceMatch = html.match(/[£$€][\s]*(\d+(?:[.,]\d{2})?)/);
    if (priceMatch) {
      const priceStr = priceMatch[1].replace(',', '.');
      data.sell_price = parseFloat(priceStr) || 0;
    }

    return data;
  } catch (err) {
    console.error('Extract error:', err);
    return { name: '', description: '', sell_price: 0, pdf: url };
  }
}