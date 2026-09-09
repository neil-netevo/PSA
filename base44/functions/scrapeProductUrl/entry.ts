import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { isSafeFetchUrl } from '../../shared/urlValidation.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!['admin', 'manager'].includes(user.role)) {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { url, barcode, sku, name } = await req.json();
  if (url && !isSafeFetchUrl(url)) {
    return Response.json({ error: 'URL not allowed' }, { status: 400 });
  }

  const EXTRACT_SCHEMA = {
    type: "object",
    properties: {
      product_name: { type: "string" },
      description: { type: "string" },
      cost_price: { type: "number" },
      photo_url: { type: "string" },
      quantity: { type: "number" },
      condition: { type: "string" },
      seller: { type: "string" },
      delivery_date: { type: "string" },
      notes: { type: "string" }
    }
  };

  // --- Mode 1: URL provided — scrape that page directly ---
  if (url) {
    let html = '';
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xhtml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-GB,en;q=0.5',
      }
    });
    html = await response.text();

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `Extract product details from this webpage HTML. Return a JSON object with these fields:
- product_name: the product title/name
- description: a brief description (condition, specs, seller info if available)
- cost_price: the numeric price in GBP (just the number, no currency symbol). If multiple prices, use the main buy/order price.
- photo_url: the main product image URL (absolute URL)
- quantity: quantity if specified, otherwise 1
- condition: new/used/refurbished if available
- seller: seller name if available
- delivery_date: estimated delivery date if mentioned
- notes: any other relevant notes

HTML content (first 8000 chars):
${html.substring(0, 8000)}`,
      response_json_schema: EXTRACT_SCHEMA
    });

    return Response.json({ data: result });
  }

  // --- Mode 2: No URL — search by barcode, SKU or product name ---
  const searchTerm = barcode || sku || name;
  if (!searchTerm) {
    return Response.json({ error: 'Provide a URL, barcode, SKU or product name' }, { status: 400 });
  }

  // Use AI with internet search to find and extract product data
  const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt: `Search for this product and return structured details about it. 
Product identifier: "${searchTerm}" ${barcode ? "(this is a barcode/EAN)" : sku ? "(this is a SKU/part number)" : "(this is a product name)"}

Find the product from supplier/retailer websites (e.g. ebuyer.com, scan.co.uk, amazon.co.uk, insight.com, or manufacturer site) and return:
- product_name: the full product title/name
- description: a 2-3 sentence description with key specs
- cost_price: the numeric price in GBP (typical trade/buy price if available, otherwise retail)
- photo_url: a direct URL to the main product image
- condition: new/refurbished/used
- seller: the source website name
- notes: any relevant notes (e.g. EAN confirmed, typical lead time)`,
    add_context_from_internet: true,
    response_json_schema: EXTRACT_SCHEMA
  });

  return Response.json({ data: result });
});