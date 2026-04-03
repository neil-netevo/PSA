import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { url } = await req.json();
    if (!url) {
      return Response.json({ error: 'URL is required' }, { status: 400 });
    }

    const response = await fetch(url);
    const html = await response.text();

    // Extract metadata from HTML
    const extracted = extractProductData(html, url);

    return Response.json({ success: true, data: extracted });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function extractProductData(html, url) {
  const data = {
    name: '',
    description: '',
    sell_price: 0,
    pdf: url,
  };

  // Extract title
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch) data.name = titleMatch[1].trim().split('|')[0].trim();

  // Extract from meta description
  const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
  if (descMatch) data.description = descMatch[1].trim();

  // Extract from og:title
  if (!data.name) {
    const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
    if (ogTitle) data.name = ogTitle[1].trim();
  }

  // Extract from og:description
  if (!data.description) {
    const ogDesc = html.match(/<meta\s+property="og:description"\s+content="([^"]+)"/i);
    if (ogDesc) data.description = ogDesc[1].trim();
  }

  // Try to extract price (common patterns)
  const priceMatch = html.match(/[£$€][\s]*(\d+(?:[.,]\d{2})?)/);
  if (priceMatch) {
    data.sell_price = parseFloat(priceMatch[1].replace(',', '.'));
  }

  return data;
}