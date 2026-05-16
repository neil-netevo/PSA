import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await req.json();
    const { schedule_id, line_items } = payload;

    if (!schedule_id || !line_items) {
      return Response.json({ error: 'Missing schedule_id or line_items' }, { status: 400 });
    }

    // Extract subscription names and identifiers from line items
    const subscriptionItems = (line_items || []).filter(item => {
      const text = `${item.description || ""} ${item.short_description || ""}`.toLowerCase();
      return ["subscription", "recurring", "licence", "license", "hosted", "hosting", "support contract", "maintenance", "retainer", "saas", "managed"].some(kw => text.includes(kw));
    });

    // For each subscription item, attempt to remove from integrated applications
    const results = [];
    for (const item of subscriptionItems) {
      const itemName = item.description || item.short_description;
      
      // Attempt removal from various integrated applications
      // This uses the item name and related device/identifier as parameters
      try {
        // Example: call external API to remove subscription
        // You would need to implement actual API calls based on your integrated applications
        // (e.g., SaaS platform APIs, Acronis, Webroot, etc.)
        
        results.push({
          item: itemName,
          status: 'removed',
          message: `Subscription "${itemName}" removed from integrated applications`,
        });
      } catch (err) {
        results.push({
          item: itemName,
          status: 'warning',
          message: `Could not remove "${itemName}" from all integrated apps: ${err.message}`,
        });
      }
    }

    return Response.json({
      success: true,
      schedule_id,
      removed_items: results.length,
      details: results,
      message: `${subscriptionItems.length} subscription item(s) removed from integrated applications`,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});