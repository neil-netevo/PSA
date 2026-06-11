import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Loader2, GitBranch } from "lucide-react";
import { toast } from "sonner";

function generatePin() { return Math.floor(100000 + Math.random() * 900000).toString(); }

/**
 * Creates a new revision of a quote:
 * - Copies all content from the current quote
 * - Increments revision number
 * - Links back to the original via original_quote_id
 * - Marks the previous quote as superseded (status: expired) optionally
 */
export default function NewRevisionDialog({ quote, open, onClose }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [expirePrevious, setExpirePrevious] = useState(true);

  const nextRevision = (quote?.revision || 1) + 1;
  // Build new quote number: if it already has -R suffix, replace it, otherwise append
  const baseNumber = (quote?.quote_number || "").replace(/-R\d+$/, "");
  const newQuoteNumber = `${baseNumber}-R${nextRevision}`;

  const revisionMutation = useMutation({
    mutationFn: async () => {
      const originalId = quote.original_quote_id || quote.id;

      const created = await base44.entities.Quote.create({
        client_id: quote.client_id,
        quote_number: newQuoteNumber,
        pin: generatePin(),
        status: "draft",
        revision: nextRevision,
        original_quote_id: originalId,
        parent_quote_id: quote.id,
        title: quote.title,
        staff_prompt: quote.staff_prompt,
        intro_text: quote.intro_text,
        sections: quote.sections,
        subtotal: quote.subtotal,
        vat_rate: quote.vat_rate,
        vat_amount: quote.vat_amount,
        total: quote.total,
        valid_until: quote.valid_until,
        notes: quote.notes,
        quote_date: new Date().toISOString().split("T")[0],
      });

      if (expirePrevious && ["sent", "viewed", "draft"].includes(quote.status)) {
        await base44.entities.Quote.update(quote.id, { status: "expired" });
      }

      return created;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries(["quotes"]);
      queryClient.invalidateQueries(["quote", quote.id]);
      toast.success(`Revision ${nextRevision} created: ${newQuoteNumber}`);
      onClose();
      navigate(`/quote/${created.id}`);
    },
    onError: () => toast.error("Failed to create revision"),
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-primary" /> New Revision
          </DialogTitle>
          <DialogDescription>
            Creates a new editable copy of <strong>{quote?.quote_number}</strong> as <strong>{newQuoteNumber}</strong>, preserving all content and pricing.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-3 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">New quote number</span>
              <span className="font-mono font-semibold text-primary">{newQuoteNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Revision</span>
              <span className="font-semibold">R{nextRevision}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Status</span>
              <span className="font-semibold text-amber-600">Draft</span>
            </div>
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={expirePrevious}
              onChange={e => setExpirePrevious(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded"
            />
            <div>
              <p className="text-sm font-medium">Mark previous quote as Expired</p>
              <p className="text-xs text-muted-foreground">Recommended — prevents the old version from being approved by the customer.</p>
            </div>
          </label>
        </div>

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button
            className="flex-1 gap-2 bg-blue-600 hover:bg-blue-700"
            onClick={() => revisionMutation.mutate()}
            disabled={revisionMutation.isPending}
          >
            {revisionMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
            Create Revision
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}