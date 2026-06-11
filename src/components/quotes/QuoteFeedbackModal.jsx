import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MessageSquare, Star, X, Loader2 } from "lucide-react";
import { toast } from "sonner";

const LOSS_REASONS = [
  { value: "price_too_high", label: "Price Too High" },
  { value: "went_with_competitor", label: "Went With Competitor" },
  { value: "project_cancelled", label: "Project Cancelled" },
  { value: "budget_cut", label: "Budget Cut" },
  { value: "no_response", label: "No Response" },
  { value: "timing", label: "Bad Timing" },
  { value: "spec_mismatch", label: "Spec Mismatch" },
  { value: "other", label: "Other" },
];

function StarRating({ value, onChange }) {
  const [hover, setHover] = useState(0);
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map(s => (
        <button key={s} type="button"
          onMouseEnter={() => setHover(s)} onMouseLeave={() => setHover(0)}
          onClick={() => onChange(s)}
          className="transition-transform hover:scale-110">
          <Star className={`w-7 h-7 ${(hover || value) >= s ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />
        </button>
      ))}
    </div>
  );
}

export default function QuoteFeedbackModal({ quote, onClose }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    outcome: quote?.status === "approved" ? "won" : "lost",
    rating: 0,
    loss_reason: "",
    competitor_name: "",
    competitor_price: "",
    feedback_notes: "",
  });

  const saveMutation = useMutation({
    mutationFn: () => base44.entities.QuoteFeedback.create({
      quote_id: quote.id,
      client_id: quote.client_id,
      quote_number: quote.quote_number,
      outcome: form.outcome,
      rating: form.rating || undefined,
      loss_reason: form.loss_reason || undefined,
      competitor_name: form.competitor_name || undefined,
      competitor_price: form.competitor_price ? Number(form.competitor_price) : undefined,
      feedback_notes: form.feedback_notes || undefined,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries(["quote-feedback"]);
      toast.success("Feedback recorded");
      onClose();
    },
    onError: () => toast.error("Failed to save feedback"),
  });

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 shadow-xl">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-primary" />
            <h3 className="text-lg font-bold">Record Quote Feedback</h3>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <Label className="text-sm font-semibold mb-1.5 block">Outcome</Label>
            <div className="flex gap-2">
              {[{ v: "won", label: "Won", cls: "bg-green-100 text-green-700 border-green-300" },
                { v: "lost", label: "Lost", cls: "bg-red-100 text-red-700 border-red-300" },
                { v: "no_decision", label: "No Decision", cls: "bg-amber-100 text-amber-700 border-amber-300" }].map(o => (
                <button key={o.v} type="button"
                  onClick={() => setForm(f => ({ ...f, outcome: o.v }))}
                  className={`flex-1 py-2 rounded-xl border font-semibold text-sm transition-all ${form.outcome === o.v ? o.cls + " ring-2 ring-offset-1 ring-primary/30" : "border-border bg-muted/30 text-muted-foreground hover:bg-muted"}`}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-sm font-semibold mb-1.5 block">Customer Rating (optional)</Label>
            <StarRating value={form.rating} onChange={v => setForm(f => ({ ...f, rating: v }))} />
          </div>

          {form.outcome === "lost" && (
            <>
              <div>
                <Label className="text-sm font-semibold mb-1.5 block">Reason for Loss</Label>
                <Select value={form.loss_reason} onValueChange={v => setForm(f => ({ ...f, loss_reason: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select reason..." /></SelectTrigger>
                  <SelectContent>
                    {LOSS_REASONS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {form.loss_reason === "went_with_competitor" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-medium mb-1 block text-muted-foreground">Competitor Name</Label>
                    <Input value={form.competitor_name} onChange={e => setForm(f => ({ ...f, competitor_name: e.target.value }))} placeholder="e.g. Dell, HP, local MSP" />
                  </div>
                  <div>
                    <Label className="text-xs font-medium mb-1 block text-muted-foreground">Competitor Price (£)</Label>
                    <Input type="number" value={form.competitor_price} onChange={e => setForm(f => ({ ...f, competitor_price: e.target.value }))} placeholder="0.00" />
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <Label className="text-sm font-semibold mb-1.5 block">Notes</Label>
            <Textarea value={form.feedback_notes} onChange={e => setForm(f => ({ ...f, feedback_notes: e.target.value }))}
              placeholder="Any additional context about why this quote was won/lost..." className="min-h-[80px] text-sm" />
          </div>
        </div>

        <div className="flex gap-2 justify-end mt-6">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !form.outcome}>
            {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
            Save Feedback
          </Button>
        </div>
      </div>
    </div>
  );
}