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

    // Use LLM with web search to extract parts from the live page
    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      model: "gemini_3_flash",
      add_context_from_internet: true,
      prompt: `Visit this PCPartPicker build/list URL and extract all the selected PC parts from it: ${url}

For each part that has an actual product selected (skip placeholder rows like "Choose A CPU"), extract:
- component: the category (e.g. CPU, GPU, Motherboard, Memory, Storage, Case, Power Supply, Monitor, etc.)
- name: the full product name
- price: the numeric price shown (as a number, no currency symbol). Use 0 if no price is listed.
- vendor: the retailer/merchant name shown (e.g. Amazon, Overclockers, Scan, etc.)
- quantity: the quantity (default 1 if not shown)

Also extract the total price and currency (GBP or USD).`,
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