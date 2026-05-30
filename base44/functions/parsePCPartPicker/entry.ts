import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { url, html, text } = await req.json();
    const pastedContent = html || text;

    // If pasting text directly, skip URL validation
    const hasPastedText = pastedContent && pastedContent.length > 100;
    if (!hasPastedText && (!url || !url.includes('pcpartpicker.com'))) {
      return Response.json({ error: 'Please provide a valid PCPartPicker URL' }, { status: 400 });
    }

    let prompt;
    let useWebSearch = false;

    if (hasPastedText) {
      // Use the content provided by the frontend (plain text or HTML)
      let contentForLLM = pastedContent;
      if (pastedContent.length > 80000) {
        const tableStart = pastedContent.indexOf('partlist__tdname');
        const altStart = pastedContent.indexOf('td__name');
        const found = Math.min(
          tableStart > -1 ? tableStart : pastedContent.length,
          altStart > -1 ? altStart : pastedContent.length
        );
        const start = Math.max(0, found - 1000);
        contentForLLM = pastedContent.substring(start, start + 80000);
      }
      prompt = `Extract all selected PC components from this PCPartPicker content (may be HTML or plain text).

For each component that has an actual product selected (skip "Choose A ..." placeholders), extract:
- component: category label (CPU, GPU, Motherboard, Memory, Storage, Case, Power Supply, Monitor, CPU Cooler, Operating System, etc.)
- name: full product name exactly as shown
- price: numeric price (use final/total price shown for the item, 0 if not available). For PCPartPicker plain text format like "£269.99 @ Overclockers" extract 269.99.
- vendor: retailer name (e.g. "Amazon UK", "Overclockers.co.uk", "Box Limited", "Scan", "Ebuyer") — empty string if not found
- quantity: numeric quantity (default 1 if not shown)

Also extract:
- total: numeric total shown at bottom (0 if not found)
- currency: "GBP" if £ symbols present, "USD" if $ symbols, default "GBP"

Content:
${contentForLLM}`;
    } else if (url) {
      // Fall back to web search with Gemini
      useWebSearch = true;
      prompt = `Please visit this PCPartPicker URL and extract the complete parts list from the page: ${url}

For each selected component (skip "Choose A..." placeholders):
- component: category name (CPU, GPU, Motherboard, Memory, Storage, Case, Power Supply, CPU Cooler, etc.)
- name: exact full product name as shown on the page
- price: numeric price shown in the Price column (0 if not shown)
- vendor: retailer name shown (empty string if not shown)
- quantity: 1 unless otherwise specified

Also return:
- total: numeric total at bottom of list (0 if not shown)
- currency: "GBP" or "USD"`;
    } else {
      return Response.json({ error: 'Please provide a PCPartPicker URL or paste the parts list text.' }, { status: 400 });
    }

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      model: useWebSearch ? "gemini_3_flash" : undefined,
      add_context_from_internet: useWebSearch,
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

    if (!result || !Array.isArray(result.parts) || result.parts.length === 0) {
      return Response.json({ error: 'Could not extract parts. Make sure the URL is a saved PCPartPicker build with parts selected.' }, { status: 400 });
    }

    return Response.json({ parts: result.parts, total: result.total || 0, currency: result.currency || "GBP" });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});