import { CheckCircle2, XCircle, User, Calendar, MessageSquare } from "lucide-react";
import { useVat, quoteGross } from "@/lib/vat";
import { format } from "date-fns";

export default function ApprovalSummary({ quote }) {
  const vat = useVat(quote);
  if (quote.status !== "approved") return null;

  const sections = quote.sections || [];
  const approvedItemsMap = quote.approved_items || {};
  const sectionNotes = quote.section_approval_notes || {};

  const approvedSections = sections.filter(s => (approvedItemsMap[s.id] || []).length > 0);
  const declinedSections = sections.filter(s => !(approvedItemsMap[s.id] || []).length);

  let approvedTotal = 0;
  approvedSections.forEach(section => {
    const ids = approvedItemsMap[section.id] || [];
    (section.items || []).forEach(item => {
      if (ids.includes(item.id)) approvedTotal += quoteGross(item.total_price, item.total_price_inc_vat, vat, quote);
    });
  });

  return (
    <div className="bg-card border border-green-300 rounded-2xl overflow-hidden shadow-sm mb-6">
      <div className="bg-green-600 px-6 py-4 flex items-center gap-3">
        <CheckCircle2 className="w-5 h-5 text-white flex-shrink-0" />
        <div className="flex-1">
          <h3 className="font-bold text-white">Customer Approval Received</h3>
          <p className="text-green-100 text-xs mt-0.5">{approvedSections.length} of {sections.length} sections approved</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-green-200">Approved Value{vat.on ? " (inc. VAT)" : ""}</p>
          <p className="text-xl font-bold text-white">£{approvedTotal.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
        </div>
      </div>

      <div className="p-6 space-y-5">
        <div className="flex flex-wrap gap-4 text-sm">
          {quote.approved_by_name && (
            <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
              <User className="w-4 h-4 text-muted-foreground" />
              <span className="text-muted-foreground">Approved by:</span>
              <span className="font-semibold">{quote.approved_by_name}</span>
            </div>
          )}
          {quote.approved_at && (
            <div className="flex items-center gap-2 bg-muted/60 rounded-lg px-3 py-2">
              <Calendar className="w-4 h-4 text-muted-foreground" />
              <span className="text-muted-foreground">Date:</span>
              <span className="font-semibold">{format(new Date(quote.approved_at), "dd MMM yyyy 'at' HH:mm")}</span>
            </div>
          )}
        </div>

        {approvedSections.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">✅ Approved</p>
            <div className="space-y-3">
              {approvedSections.map(section => {
                const ids = approvedItemsMap[section.id] || [];
                const approvedItems = (section.items || []).filter(i => ids.includes(i.id));
                const declinedItems = (section.items || []).filter(i => !ids.includes(i.id));
                const sectionTotal = approvedItems.reduce((sum, i) => sum + quoteGross(i.total_price, i.total_price_inc_vat, vat, quote), 0);
                const note = sectionNotes[section.id];
                return (
                  <div key={section.id} className="bg-green-50 border border-green-200 rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 bg-green-100/60">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-green-600" />
                        <p className="font-semibold text-sm text-green-900">{section.title}</p>
                        {ids.length < (section.items || []).length && (
                          <span className="text-xs bg-amber-100 text-amber-700 border border-amber-300 rounded-full px-2 py-0.5">
                            {ids.length}/{(section.items || []).length} items
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-sm text-green-800">£{sectionTotal.toLocaleString("en-GB", { minimumFractionDigits: 2 })}{vat.on && <span className="text-xs font-normal text-green-600"> inc. VAT</span>}</p>
                    </div>
                    <div className="px-4 py-2 space-y-1">
                      {approvedItems.map(item => (
                        <div key={item.id} className="flex items-center justify-between text-sm py-1">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                            <span>{item.name}{item.quantity > 1 ? ` ×${item.quantity}` : ""}</span>
                          </div>
                          <span className="font-medium">£{quoteGross(item.total_price, item.total_price_inc_vat, vat, quote).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
                        </div>
                      ))}
                      {declinedItems.map(item => (
                        <div key={item.id} className="flex items-center justify-between text-sm py-1 opacity-50">
                          <div className="flex items-center gap-2">
                            <XCircle className="w-3.5 h-3.5 text-muted-foreground" />
                            <span className="line-through text-muted-foreground">{item.name}</span>
                          </div>
                          <span className="text-muted-foreground line-through">£{quoteGross(item.total_price, item.total_price_inc_vat, vat, quote).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
                        </div>
                      ))}
                    </div>
                    {note && (
                      <div className="px-4 py-2 border-t border-green-200 bg-amber-50 flex gap-2">
                        <MessageSquare className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                        <p className="text-sm text-amber-800 italic">"{note}"</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {declinedSections.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">❌ Not Approved</p>
            <div className="space-y-2">
              {declinedSections.map(section => (
                <div key={section.id} className="flex items-center justify-between bg-muted/40 border border-border rounded-xl px-4 py-3 opacity-70">
                  <div className="flex items-center gap-2">
                    <XCircle className="w-4 h-4 text-muted-foreground" />
                    <p className="font-medium text-sm">{section.title}</p>
                  </div>
                  <p className="font-medium text-sm text-muted-foreground">£{quoteGross(section.section_total, section.section_total_inc_vat, vat, quote).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {quote.signature_data && (
          <div className="border-t border-border pt-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Customer Signature</p>
            <div className="border border-border rounded-xl bg-white p-3 inline-block">
              <img src={quote.signature_data} alt="Customer signature" className="h-16 w-auto" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}