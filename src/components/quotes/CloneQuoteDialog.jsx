import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Loader2, Copy } from "lucide-react";
import { toast } from "sonner";

function generatePin() { return Math.floor(100000 + Math.random() * 900000).toString(); }
function generateQuoteNumber() {
  const d = new Date();
  return `CIT-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export default function CloneQuoteDialog({ quote, open, onClose }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ company_name: "", contact_name: "", contact_email: "", notification_email: "" });

  const cloneMutation = useMutation({
    mutationFn: async () => base44.entities.Quote.create({
      company_name: form.company_name,
      contact_name: form.contact_name,
      contact_email: form.contact_email,
      notification_email: form.notification_email,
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
          <DialogDescription>All products and content from <strong>{quote?.quote_number}</strong> will be copied.</DialogDescription>
        </DialogHeader>
        <form onSubmit={e => { e.preventDefault(); if (form.company_name.trim()) cloneMutation.mutate(); }} className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <Label>Company Name *</Label>
            <Input value={form.company_name} onChange={e => setForm(f => ({ ...f, company_name: e.target.value }))} required />
          </div>
          <div className="space-y-1.5">
            <Label>Contact Name</Label>
            <Input value={form.contact_name} onChange={e => setForm(f => ({ ...f, contact_name: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Contact Email</Label>
            <Input type="email" value={form.contact_email} onChange={e => setForm(f => ({ ...f, contact_email: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Notification Email (staff)</Label>
            <Input type="email" value={form.notification_email} onChange={e => setForm(f => ({ ...f, notification_email: e.target.value }))} />
          </div>
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1 gap-2" disabled={!form.company_name.trim() || cloneMutation.isPending}>
              {cloneMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
              Clone Quote
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}