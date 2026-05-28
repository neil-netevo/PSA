import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { url } = await req.json();
    if (!url || !url.includes('pcpartpicker.com')) {
      return Response.json({ error: 'Please provide a valid PCPartPicker URL' }, { status: 400 });
    }

    // Fetch the page HTML
    const pageRes = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36' }
    });
    const html = await pageRes.text();

    // Use LLM to extract structured data from HTML
    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `You are extracting PC parts list data from PCPartPicker HTML. 
      
Extract ALL parts from the parts table in this HTML. For each part, extract:
- component: the category (e.g. CPU, GPU, Motherboard, Memory, Storage, Case, Power Supply, Monitor, etc.)
- name: the full product name
- price: the numeric price in GBP or USD (whichever is shown, as a number, no currency symbol). If no price is shown, use 0.
- vendor: the retailer/merchant name shown in the "Where" column or availability column (e.g. Amazon, Overclockers, Scan, etc.)
- quantity: the quantity (default 1 if not shown)

Return ONLY parts that have an actual product selected (skip rows that say "Choose A CPU" etc.). 

HTML:
${html.substring(0, 40000)}`,
      response_json_schema: {
        type: "object",
        properties: {
          parts: {
            type: "array",
            items: {
              type: "object",
              properties: {
                component: { type: "string" },
                name: { type: "string" },
                price: { type: "number" },
                vendor: { type: "string" },
                quantity: { type: "number" }
              }
            }
          },
          total: { type: "number" },
          currency: { type: "string" }
        }
      }
    });

    return Response.json({ parts: result.parts || [], total: result.total || 0, currency: result.currency || "GBP" });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});