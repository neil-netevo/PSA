import { useState } from "react";
import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * AddressLabelModal
 * Props:
 *   entity      - client or vendor object (has address fields)
 *   entityType  - "client" | "vendor"
 *   contacts    - array of contact objects (optional, for clients)
 *   onClose     - callback to close
 *
 * For clients, contacts can have: first_name, last_name, job_title
 * For vendors, contacts can have: name, role
 */
export default function AddressLabelModal({ entity, entityType = "client", contacts = [], onClose }) {
  const [selectedContact, setSelectedContact] = useState("none"); // "none" | "entity" | contact index string

  if (!entity) return null;

  const addressLines = [
    entity.address_line1,
    entity.address_line2,
    entity.city,
    entity.county,
    entity.postcode,
    entity.country && entity.country !== "UK" ? entity.country : null,
  ].filter(Boolean);

  const entityName = entity.company_name || entity.name || "";

  const getAddresseeLine = () => {
    if (selectedContact === "none") return null;
    if (selectedContact === "entity") return entityName;
    const idx = parseInt(selectedContact, 10);
    const c = contacts[idx];
    if (!c) return entityName;
    // client contact
    if (c.first_name || c.last_name) return `${c.first_name || ""} ${c.last_name || ""}`.trim();
    // vendor contact
    return c.name || entityName;
  };

  const handlePrint = async () => {
    const { printLabel } = await import("@/utils/labelPrinting.js");
    const addresseeLine = getAddresseeLine();

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @media print {
      * { margin: 0; padding: 0; }
      body { width: 4in; padding: 0.18in 0.2in; box-sizing: border-box; }
    }
    body {
      width: 4in;
      padding: 0.18in 0.2in;
      box-sizing: border-box;
      font-family: Arial, Helvetica, sans-serif;
      line-height: 1.5;
    }
    .addressee {
      font-size: 16pt;
      font-weight: bold;
      margin-bottom: 4px;
    }
    .company {
      font-size: ${addresseeLine ? "14pt" : "16pt"};
      font-weight: ${addresseeLine ? "normal" : "bold"};
      margin-bottom: 2px;
    }
    .address-line {
      font-size: 14pt;
    }
  </style>
</head>
<body>
  ${addresseeLine ? `<div class="addressee">${addresseeLine}</div>` : ""}
  ${addresseeLine ? `<div class="company">${entityName}</div>` : `<div class="company">${entityName}</div>`}
  ${addressLines.map(l => `<div class="address-line">${l}</div>`).join("")}
</body>
</html>`;

    await printLabel(html);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <Printer className="h-4 w-4 text-blue-500" /> Print Address Label
          </h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Preview */}
          <div className="keep-light bg-white text-black border-2 border-dashed border-border rounded-lg p-4 font-mono text-sm leading-6 min-h-24">
            {getAddresseeLine() && (
              <div className="font-bold text-base">{getAddresseeLine()}</div>
            )}
            <div className={`${getAddresseeLine() ? "text-sm" : "font-bold text-base"}`}>{entityName}</div>
            {addressLines.map((l, i) => <div key={i} className="text-sm">{l}</div>)}
            {addressLines.length === 0 && (
              <div className="text-muted-foreground text-xs italic">No address on file</div>
            )}
          </div>

          {/* Addressee selector */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Addressee line (top of label)</p>
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="addressee" value="none" checked={selectedContact === "none"} onChange={() => setSelectedContact("none")} className="accent-blue-600" />
                <span className="text-sm text-foreground">None (company/vendor name only)</span>
              </label>
              {contacts.length > 0 && (
                <>
                  {contacts.map((c, i) => {
                    const name = c.first_name
                      ? `${c.first_name || ""} ${c.last_name || ""}`.trim()
                      : c.name || "Unnamed";
                    const role = c.job_title || c.role || "";
                    return (
                      <label key={i} className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" name="addressee" value={String(i)} checked={selectedContact === String(i)} onChange={() => setSelectedContact(String(i))} className="accent-blue-600" />
                        <span className="text-sm text-foreground">{name}{role ? ` — ${role}` : ""}</span>
                      </label>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-border">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5" onClick={handlePrint} disabled={addressLines.length === 0}>
            <Printer className="h-3.5 w-3.5" /> Print Label
          </Button>
        </div>
      </div>
    </div>
  );
}