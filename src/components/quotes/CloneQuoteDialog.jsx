import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Loader2, Copy } from "lucide-react";
import { toast } from "sonner";
import ClientSearchPicker, { getClientDisplayName } from "@/components/clients/ClientSearchPicker";

function generatePin() { return Math.floor(100000 + Math.random() * 900000).toString(); }
function generateQuoteNumber() {
  const d = new Date();
  return `CIT-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export default function CloneQuoteDialog({ quote, open, onClose }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedClient, setSelectedClient] = useState(null);

  const cloneMutation = useMutation({
    mutationFn: async () => base44.entities.Quote.create({
      client_id: selectedClient.id,
      quote_number: generateQuoteNumber(),
      pin: generatePin(),
      status: "draft",
      staff_prompt: quote.staff_prompt,
      intro_text: quote.intro_text,
      sections: quote.sections,
      subtotal: quote.subtotal,
      vat_rate: quote.vat_rate,
      vat_amount: quote.vat_amount,
      total: quote.total,
      valid_until: quote.valid_until,
      notes: quote.notes,
    }),
    onSuccess: (created) => {
      queryClient.invalidateQueries(["quotes"]);
      toast.success("Quote cloned!");
      onClose();
      navigate(`/quote/${created.id}`);
    },
    onError: () => toast.error("Failed to clone quote"),
  });

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Copy className="w-5 h-5 text-primary" /> Clone Quote</DialogTitle>
          <DialogDescription>All products and content from <strong>{quote?.quote_number}</strong> will be copied. Select a client for the cloned quote.</DialogDescription>
        </DialogHeader>
        <form onSubmit={e => { e.preventDefault(); if (selectedClient) cloneMutation.mutate(); }} className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Client *</label>
            <ClientSearchPicker
              selectedClient={selectedClient}
              onSelect={setSelectedClient}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1 gap-2" disabled={!selectedClient || cloneMutation.isPending}>
              {cloneMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
              Clone Quote
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}