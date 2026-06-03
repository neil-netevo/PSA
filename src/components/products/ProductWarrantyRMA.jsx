import { Input } from "@/components/ui/input";
import { ShieldCheck, Phone, Mail, ExternalLink } from "lucide-react";

export default function ProductWarrantyRMA({ product, setProduct }) {
  const f = (field, value) => setProduct(p => ({ ...p, [field]: value }));

  return (
    <div className="space-y-5">
      {/* Warranty */}
      <div>
        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-green-500" /> Warranty
        </h4>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Duration</label>
            <Input value={product.warranty_duration || ""} onChange={e => f("warranty_duration", e.target.value)}
              placeholder="e.g. 12 months, 3 years" className="h-8 text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Warranty Type</label>
            <select value={product.warranty_type || ""} onChange={e => f("warranty_type", e.target.value)}
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8">
              <option value="">— Select —</option>
              {["Return to Base", "On-Site", "Collect & Return", "NBD On-Site", "No Warranty"].map(t => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block font-medium">Warranty Provider</label>
            <Input value={product.warranty_provider || ""} onChange={e => f("warranty_provider", e.target.value)}
              placeholder="e.g. Manufacturer, Ingram Micro" className="h-8 text-sm" />
          </div>
          <div className="col-span-2 md:col-span-3">
            <label className="text-xs text-muted-foreground mb-1 block">Warranty Notes</label>
            <textarea value={product.warranty_notes || ""} onChange={e => f("warranty_notes", e.target.value)}
              rows={2} placeholder="Any specific warranty conditions, exclusions, or process notes..."
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
          </div>
        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-border" />

      {/* RMA */}
      <div>
        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">RMA / Returns Process</h4>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
              <Phone className="h-3 w-3" /> RMA Contact Phone
            </label>
            <Input value={product.rma_phone || ""} onChange={e => f("rma_phone", e.target.value)}
              placeholder="+44 800 ..." className="h-8 text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
              <Mail className="h-3 w-3" /> RMA Contact Email
            </label>
            <Input value={product.rma_email || ""} onChange={e => f("rma_email", e.target.value)}
              placeholder="rma@supplier.com" className="h-8 text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
              <ExternalLink className="h-3 w-3" /> RMA Portal URL
            </label>
            <Input value={product.rma_url || ""} onChange={e => f("rma_url", e.target.value)}
              placeholder="https://..." className="h-8 text-sm" />
          </div>
          <div className="col-span-2 md:col-span-3">
            <label className="text-xs text-muted-foreground mb-1 block">RMA Process Notes</label>
            <textarea value={product.rma_process || ""} onChange={e => f("rma_process", e.target.value)}
              rows={3} placeholder="Describe the RMA process, required documentation, packaging requirements, typical turnaround time, etc..."
              className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" />
          </div>
        </div>
        {(product.rma_url || product.rma_email || product.rma_phone) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {product.rma_url && (
              <a href={product.rma_url} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <ExternalLink className="h-3 w-3" /> Open RMA Portal
              </a>
            )}
            {product.rma_email && (
              <a href={`mailto:${product.rma_email}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <Mail className="h-3 w-3" /> Email RMA Team
              </a>
            )}
            {product.rma_phone && (
              <a href={`tel:${product.rma_phone}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <Phone className="h-3 w-3" /> Call RMA
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}