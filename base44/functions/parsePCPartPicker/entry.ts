import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { url, markdown } = await req.json();
    if (!url || !url.includes('pcpartpicker.com')) {
      return Response.json({ error: 'Please provide a valid PCPartPicker URL' }, { status: 400 });
    }

    // If markdown content was provided by the frontend (fetched client-side), use it directly.
    // Otherwise fall back to web search via LLM.
    let prompt;
    if (markdown && markdown.length > 100) {
      prompt = `Extract all selected PC components from this PCPartPicker page content.

For each part that has an actual product (skip "Choose A ..." placeholders), extract:
- component: category (CPU, GPU, Motherboard, Memory, Storage, Case, Power Supply, Monitor, etc.)
- name: full product name
- price: numeric price in £ (0 if not shown)
- vendor: retailer name (Amazon UK, Overclockers, Scan, Box Limited, Ebuyer, etc.) - empty string if not shown
- quantity: numeric quantity (1 if not shown)

Also extract total and currency ("GBP").

Page content:
${markdown.substring(0, 50000)}`;
    } else {
      prompt = `Visit this PCPartPicker build URL and extract all selected PC components: ${url}

For each part that has an actual product (skip "Choose A ..." placeholders), extract:
- component: category (CPU, GPU, Motherboard, Memory, Storage, Case, Power Supply, Monitor, etc.)
- name: full product name
- price: numeric price (0 if not shown)
- vendor: retailer name - empty string if not shown
- quantity: numeric quantity (1 if not shown)

Also extract total and currency ("GBP" or "USD").`;
    }

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      model: markdown ? undefined : "gemini_3_flash",
      add_context_from_internet: markdown ? false : true,
      prompt,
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

    if (!result || !Array.isArray(result.parts)) {
      return Response.json({ error: 'Could not extract parts from the page. Make sure the URL is a saved PCPartPicker build with parts selected.' }, { status: 400 });
    }

    return Response.json({ parts: result.parts, total: result.total || 0, currency: result.currency || "GBP" });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});