import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { FileText, Plus, ExternalLink, CheckCircle, Clock, Eye, Link2, X, ShoppingCart, Package, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import PCPartPickerQuoteModal from "@/components/quotes/PCPartPickerQuoteModal";
import CreatePartsOrderFromQuoteModal from "@/components/quotes/CreatePartsOrderFromQuoteModal";
import QuoteInvoiceModal from "@/components/tickets/QuoteInvoiceModal";
import { formatDate } from "@/lib/utils";

const STATUS_COLORS = {
  draft: "bg-slate-100 text-slate-600",
  sent: "bg-blue-100 text-blue-700",
  viewed: "bg-yellow-100 text-yellow-700",
  approved: "bg-green-100 text-green-700",
  rejected: "bg-red-100 text-red-700",
  expired: "bg-orange-100 text-orange-700",
  fulfilled: "bg-purple-100 text-purple-700",
};

export default function QuoteLinkPanel({ ticket, client, onTicketUpdate }) {
  const navigate = useNavigate();
  const [linkedQuotes, setLinkedQuotes] = useState([]);
  const [allQuotes, setAllQuotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [showPCPicker, setShowPCPicker] = useState(false);
  const [creating, setCreating] = useState(false);
  const [partsOrderQuote, setPartsOrderQuote] = useState(null);
  const [invoiceQuote, setInvoiceQuote] = useState(null);

  const load = async () => {
    setLoading(true);
    const quotes = await base44.entities.Quote.filter({ client_id: ticket.client_id }, "-created_date", 100).catch(() => []);
    setAllQuotes(quotes);
    // Linked = quotes that reference this ticket via custom_fields or source
    const linked = quotes.filter(q =>
      q.custom_fields?.ticket_id === ticket.id ||
      (ticket.custom_fields?.linked_quote_ids || []).includes(q.id)
    );
    setLinkedQuotes(linked);
    setLoading(false);
  };

  useEffect(() => {
    if (ticket?.client_id) load();
  }, [ticket?.client_id, ticket?.id]);

  const createNewQuote = async () => {
    if (!ticket.client_id) return;
    setCreating(true);
    const q = await base44.entities.Quote.create({
      client_id: ticket.client_id,
      title: `Quote for: ${ticket.title}`,
      status: "draft",
      quote_date: new Date().toISOString().split("T")[0],
      custom_fields: { ticket_id: ticket.id },
      sections: [],
    });
    // Link it to the ticket
    const linkedIds = [...(ticket.custom_fields?.linked_quote_ids || []), q.id];
    await base44.entities.Ticket.update(ticket.id, {
      custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds }
    });
    if (onTicketUpdate) onTicketUpdate({ custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds } });
    setCreating(false);
    navigate(`/quote/${q.id}`);
  };

  const linkExisting = async (quoteId) => {
    const linkedIds = [...(ticket.custom_fields?.linked_quote_ids || []), quoteId];
    await base44.entities.Ticket.update(ticket.id, {
      custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds }
    });
    if (onTicketUpdate) onTicketUpdate({ custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds } });
    setShowLinkPicker(false);
    load();
  };

  const unlinkQuote = async (quoteId) => {
    const linkedIds = (ticket.custom_fields?.linked_quote_ids || []).filter(id => id !== quoteId);
    await base44.entities.Ticket.update(ticket.id, {
      custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds }
    });
    if (onTicketUpdate) onTicketUpdate({ custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds } });
    load();
  };

  const unlinkable = allQuotes.filter(q => !linkedQuotes.find(lq => lq.id === q.id));

  if (loading) return <div className="text-xs text-muted-foreground py-2">Loading quotes...</div>;

  return (
    <div className="space-y-3">
      {/* Linked Quotes */}
      {linkedQuotes.length > 0 ? (
        <div className="space-y-2">
          {linkedQuotes.map(q => (
            <div key={q.id} className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card">
              <FileText className="h-4 w-4 text-blue-500 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{q.title || q.quote_number}</p>
                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                  <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${STATUS_COLORS[q.status] || "bg-muted text-muted-foreground"}`}>
                    {q.status}
                  </span>
                  {q.total > 0 && <span className="text-xs text-muted-foreground">£{q.total.toFixed(2)}</span>}
                  {q.status === "approved" && (
                    <span className="flex items-center gap-1 text-xs text-green-600">
                      <CheckCircle className="h-3 w-3" /> Approved
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => navigate(`/quote/${q.id}`)}>
                  <ExternalLink className="h-3.5 w-3.5 text-blue-500" />
                </Button>
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-red-500" onClick={() => unlinkQuote(q.id)}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground text-center py-3 bg-muted/30 rounded-lg">
          No quotes linked to this ticket yet.
        </p>
      )}

      {/* Approval summary banner with actions */}
      {linkedQuotes.some(q => ["approved", "fulfilled"].includes(q.status)) && (
        <div className="rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/30 p-3 space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
            <div>
              <p className="text-sm font-medium text-green-700 dark:text-green-400">Quote {linkedQuotes.find(q => q.status === "approved") ? "Approved" : "Partially Invoiced"}</p>
              <p className="text-xs text-green-600 dark:text-green-500">Order parts and raise invoices below.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setPartsOrderQuote(linkedQuotes.find(q => ["approved", "fulfilled"].includes(q.status)))} className="gap-1.5 text-xs border-blue-300 text-blue-700 hover:bg-blue-50">
              <Package className="h-3.5 w-3.5" /> Order Parts
            </Button>
            <Button size="sm" variant="outline" onClick={() => setInvoiceQuote(linkedQuotes.find(q => ["approved", "fulfilled"].includes(q.status)))} className="gap-1.5 text-xs border-green-300 text-green-700 hover:bg-green-50">
              <CreditCard className="h-3.5 w-3.5" /> Create Invoice
            </Button>
          </div>
        </div>
      )}
      {linkedQuotes.some(q => q.status === "sent" || q.status === "viewed") && !linkedQuotes.some(q => q.status === "approved") && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-700/30">
          <Clock className="h-4 w-4 text-yellow-600 flex-shrink-0" />
          <p className="text-sm text-yellow-700 dark:text-yellow-400">Awaiting customer approval</p>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={createNewQuote} disabled={creating || !ticket.client_id} className="bg-blue-600 hover:bg-blue-700 gap-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" /> {creating ? "Creating..." : "New Quote"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setShowPCPicker(true)} disabled={!ticket.client_id} className="gap-1.5 text-xs">
          <ShoppingCart className="h-3.5 w-3.5" /> Import from PCPartPicker
        </Button>
        {unlinkable.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setShowLinkPicker(v => !v)} className="gap-1.5 text-xs">
            <Link2 className="h-3.5 w-3.5" /> Link Existing Quote
          </Button>
        )}
      </div>

      {/* Existing quote picker */}
      {showLinkPicker && (
        <div className="border border-border rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-muted border-b border-border">
            <span className="text-xs font-medium text-foreground">Select a quote to link</span>
            <button onClick={() => setShowLinkPicker(false)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-border">
            {unlinkable.map(q => (
              <button key={q.id} onClick={() => linkExisting(q.id)}
                className="w-full flex items-center justify-between px-3 py-2 hover:bg-muted text-left transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{q.quote_number} {q.title && <span className="text-muted-foreground">— {q.title}</span>}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{formatDate(q.quote_date)} · £{(q.total || 0).toFixed(2)}</p>
                </div>
                <span className={`text-xs px-1.5 py-0.5 rounded flex-shrink-0 ml-2 ${STATUS_COLORS[q.status] || "bg-muted text-muted-foreground"}`}>{q.status}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* PCPartPicker modal */}
      {showPCPicker && (
        <PCPartPickerQuoteModal
          clientId={ticket.client_id}
          ticketId={ticket.id}
          onClose={() => setShowPCPicker(false)}
          onCreated={(q) => {
            setShowPCPicker(false);
            const linkedIds = [...(ticket.custom_fields?.linked_quote_ids || []), q.id];
            base44.entities.Ticket.update(ticket.id, {
              custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds }
            });
            if (onTicketUpdate) onTicketUpdate({ custom_fields: { ...(ticket.custom_fields || {}), linked_quote_ids: linkedIds } });
            load();
          }}
        />
      )}

      {/* Parts order from quote modal */}
      {partsOrderQuote && (
        <CreatePartsOrderFromQuoteModal
          quote={partsOrderQuote}
          client={client}
          onClose={() => setPartsOrderQuote(null)}
        />
      )}

      {/* Invoice from quote modal */}
      {invoiceQuote && (
        <QuoteInvoiceModal
          quote={invoiceQuote}
          ticket={ticket}
          client={client}
          onClose={() => setInvoiceQuote(null)}
          onCreated={() => load()}
        />
      )}
    </div>
  );
}