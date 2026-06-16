import { createPortal } from "react-dom";
import { X, Globe, Phone, Mail, User, Building2 } from "lucide-react";

const ROLE_COLORS = {
  "Sales": "bg-blue-100 text-blue-700",
  "Technical": "bg-green-100 text-green-700",
  "Support": "bg-purple-100 text-purple-700",
  "Accounts": "bg-yellow-100 text-yellow-700",
  "Management": "bg-red-100 text-red-700",
};

export default function VendorPopup({ vendor, onClose }) {
  if (!vendor) return null;

  return createPortal(
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-start justify-between p-4 border-b border-border">
          <div>
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-base font-semibold text-foreground">{vendor.name}</h2>
              {vendor.vendor_type && (
                <span className="px-2 py-0.5 rounded-full text-xs bg-muted text-muted-foreground">{vendor.vendor_type}</span>
              )}
            </div>
            {vendor.account_number && (
              <p className="text-xs text-muted-foreground mt-0.5">Account: {vendor.account_number}</p>
            )}
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Main Details */}
          <div className="grid grid-cols-1 gap-2">
            {vendor.phone && (
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                <a href={`tel:${vendor.phone}`} className="text-sm text-foreground hover:text-blue-600">{vendor.phone}</a>
              </div>
            )}
            {vendor.website && (
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                <a href={vendor.website.startsWith("http") ? vendor.website : `https://${vendor.website}`}
                  target="_blank" rel="noreferrer" className="text-sm text-blue-600 hover:underline truncate">
                  {vendor.website}
                </a>
              </div>
            )}
            {(vendor.address_line1 || vendor.city || vendor.postcode) && (
              <div className="text-sm text-muted-foreground">
                {[vendor.address_line1, vendor.address_line2, vendor.city, vendor.county, vendor.postcode].filter(Boolean).join(", ")}
              </div>
            )}
          </div>

          {vendor.notes && (
            <div className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Notes</p>
              <p className="text-sm text-foreground">{vendor.notes}</p>
            </div>
          )}

          {/* Contacts */}
          {(vendor.contacts || []).length > 0 && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Contacts</p>
              <div className="space-y-2">
                {vendor.contacts.map((c, i) => (
                  <div key={i} className="bg-muted/30 border border-border rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-1.5">
                      <User className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                      <span className="text-sm font-medium text-foreground">{c.name || "Unnamed"}</span>
                      {c.role && (
                        <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${ROLE_COLORS[c.role] || "bg-muted text-muted-foreground"}`}>
                          {c.role}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 pl-5">
                      {c.email && (
                        <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 text-xs text-blue-600 hover:underline">
                          <Mail className="h-3 w-3" /> {c.email}
                        </a>
                      )}
                      {c.phone && (
                        <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-600">
                          <Phone className="h-3 w-3 text-muted-foreground" /> {c.phone}
                        </a>
                      )}
                      {c.mobile && (
                        <a href={`tel:${c.mobile}`} className="flex items-center gap-1.5 text-xs text-foreground hover:text-blue-600">
                          <Phone className="h-3 w-3 text-muted-foreground" /> {c.mobile} <span className="text-muted-foreground">(mobile)</span>
                        </a>
                      )}
                      {c.notes && <p className="text-xs text-muted-foreground italic">{c.notes}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(vendor.contacts || []).length === 0 && !vendor.phone && !vendor.website && !vendor.notes && (
            <p className="text-sm text-muted-foreground text-center py-4">No additional details recorded for this supplier.</p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}