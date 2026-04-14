import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronDown, ChevronRight, Monitor, Package } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ClientAssetsList({ clientId, onEditAsset }) {
  const [assets, setAssets] = useState([]);
  const [expandedAssets, setExpandedAssets] = useState({});
  const [assetItems, setAssetItems] = useState({}); // { assetId: [items] }
  const [loadingItems, setLoadingItems] = useState({});

  // Load assets
  useEffect(() => {
    const load = async () => {
      const a = await base44.entities.Asset.filter({ client_id: clientId });
      setAssets(a);
    };
    if (clientId) load();
  }, [clientId]);

  // Load items associated with an asset
  const loadAssetItems = async (assetId) => {
    if (assetItems[assetId]) return; // Already loaded
    setLoadingItems(prev => ({ ...prev, [assetId]: true }));

    try {
      // Fetch tickets with parts that reference this asset
      const tickets = await base44.entities.Ticket.filter({ client_id: clientId });
      const items = [];

      for (const ticket of tickets) {
        if (ticket.parts && Array.isArray(ticket.parts)) {
          for (const part of ticket.parts) {
            // Parts can be linked to assets by asset_id field in the part object
            if (part.asset_id === assetId) {
              items.push({
                ticket_number: ticket.ticket_number,
                ticket_id: ticket.id,
                description: part.description || part.name,
                qty: part.qty || 1,
                product_id: part.product_id,
                source: "ticket",
              });
            }
          }
        }
      }

      // Also check invoices for items linked to this asset
      const invoices = await base44.entities.Invoice.filter({ client_id: clientId });
      for (const invoice of invoices) {
        if (invoice.items && Array.isArray(invoice.items)) {
          for (const item of invoice.items) {
            if (item.asset_id === assetId) {
              items.push({
                invoice_number: invoice.invoice_number,
                invoice_id: invoice.id,
                description: item.description || item.name,
                qty: item.qty || 1,
                product_id: item.product_id,
                source: "invoice",
              });
            }
          }
        }
      }

      setAssetItems(prev => ({ ...prev, [assetId]: items }));
    } catch (err) {
      console.error("Failed to load asset items:", err);
    } finally {
      setLoadingItems(prev => ({ ...prev, [assetId]: false }));
    }
  };

  const toggleExpand = (assetId) => {
    setExpandedAssets(prev => ({ ...prev, [assetId]: !prev[assetId] }));
    if (!expandedAssets[assetId]) loadAssetItems(assetId);
  };

  return (
    <div className="space-y-1">
      {assets.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground text-sm">No assets</div>
      ) : (
        assets.map(asset => {
          const isExpanded = expandedAssets[asset.id];
          const items = assetItems[asset.id] || [];
          const isLoading = loadingItems[asset.id];

          return (
            <div key={asset.id} className="border border-border rounded-lg overflow-hidden">
              {/* Asset header */}
              <button
                onClick={() => toggleExpand(asset.id)}
                className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left"
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                )}
                <Monitor className="h-4 w-4 text-blue-500 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground">{asset.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {asset.asset_tag && `${asset.asset_tag} • `}
                    {asset.asset_type}
                    {asset.serial_number && ` • SN: ${asset.serial_number}`}
                  </p>
                </div>
                <span className="text-xs bg-muted px-2 py-1 rounded text-muted-foreground flex-shrink-0">{asset.status}</span>
                {items.length > 0 && (
                  <span className="text-xs bg-blue-500/20 text-blue-600 px-2 py-1 rounded flex-shrink-0">{items.length} item{items.length !== 1 ? "s" : ""}</span>
                )}
              </button>

              {/* Expanded content: Associated items */}
              {isExpanded && (
                <div className="border-t border-border bg-muted/20 p-4 space-y-2">
                  {isLoading ? (
                    <p className="text-xs text-muted-foreground">Loading items...</p>
                  ) : items.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No items associated with this asset</p>
                  ) : (
                    <div className="space-y-1">
                      {items.map((item, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-xs p-2 bg-background rounded border border-border/50">
                          <Package className="h-3.5 w-3.5 text-orange-500 mt-0.5 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-foreground truncate">{item.description}</p>
                            <p className="text-muted-foreground">
                              {item.source === "ticket" && `Ticket ${item.ticket_number}`}
                              {item.source === "invoice" && `Invoice ${item.invoice_number}`}
                              {item.qty > 1 && ` • Qty: ${item.qty}`}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Edit button */}
                  <div className="pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full text-xs h-8"
                      onClick={() => onEditAsset(asset)}
                    >
                      Edit Asset
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}