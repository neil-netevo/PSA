import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { url } = await req.json();
  if (!url) return Response.json({ error: 'URL is required' }, { status: 400 });

  // Fetch the page HTML
  let html = '';
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xhtml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-GB,en;q=0.5',
      }
    });
    html = await response.text();
  } catch (e) {
    return Response.json({ error: 'Failed to fetch URL: ' + e.message }, { status: 500 });
  }

  // Use AI to extract product details from the HTML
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
    response_json_schema: {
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
    }
  });

  return Response.json({ data: result });
});