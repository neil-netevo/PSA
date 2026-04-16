import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, ArrowRight, Loader2, Building2, User, Mail, Calendar, Info, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { format, addDays } from "date-fns";

function generatePin() { return Math.floor(100000 + Math.random() * 900000).toString(); }
function generateQuoteNumber() {
  const d = new Date();
  return `CIT-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export default function NewQuote() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [generating, setGenerating] = useState(false);
  const [form, setForm] = useState({
    company_name: "", contact_name: "", contact_email: "", notification_email: "",
    valid_until: format(addDays(new Date(), 30), "yyyy-MM-dd"), staff_prompt: "",
  });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Quote.create(data),
    onSuccess: (quote) => navigate(`/quote/${quote.id}`),
  });

  const handleGenerate = async () => {
    if (!form.staff_prompt.trim() || !form.company_name.trim()) return;
    setGenerating(true);
    try {
      const aiResult = await base44.integrations.Core.InvokeLLM({
        prompt: `You are a professional IT solutions consultant at Click IT Group LTD, UK. Generate a detailed professional quotation for "${form.company_name}".

Write ALL content in British English.
Staff brief: "${form.staff_prompt}"

IMPORTANT: Set ALL pricing fields to 0. Staff will enter prices manually.

Write a thorough intro_text of 4-5 paragraphs explaining the customer's situation and proposed solution in plain English. Reference specific details from the brief.

For each item's "description": 2-3 plain English sentences.
For each item's "why_needed": 2-4 sentences explaining why THIS specific product was chosen for THIS customer.
For each item's "tech_specs": key specs separated by |

Return JSON:
{
  "intro_text": "...",
  "sections": [{ "id": "s1", "title": "...", "description": "...", "category": "hardware|software|networking|services|licensing", "is_optional": false, "section_total": 0, "section_total_inc_vat": 0, "items": [{ "id": "i1", "name": "...", "description": "...", "tech_specs": "...", "why_needed": "...", "image_url": "", "cost_price_ex_vat": 0, "unit_price": 0, "unit_price_inc_vat": 0, "quantity": 1, "total_price": 0, "total_price_inc_vat": 0, "margin_percent": 0 }] }],
  "notes": "...",
  "subtotal": 0, "vat_rate": 20, "vat_amount": 0, "total": 0
}`,
        response_json_schema: {
          type: "object",
          properties: {
            intro_text: { type: "string" },
            sections: { type: "array" },
            notes: { type: "string" },
            subtotal: { type: "number" },
            vat_rate: { type: "number" },
            vat_amount: { type: "number" },
            total: { type: "number" }
          }
        },
        model: "gemini_3_flash",
        add_context_from_internet: true,
      });

      await createMutation.mutateAsync({
        quote_number: generateQuoteNumber(),
        company_name: form.company_name,
        contact_name: form.contact_name,
        contact_email: form.contact_email,
        notification_email: form.notification_email,
        valid_until: form.valid_until,
        staff_prompt: form.staff_prompt,
        pin: generatePin(),
        status: "draft",
        intro_text: aiResult.intro_text || "",
        sections: aiResult.sections || [],
        notes: aiResult.notes || "",
        subtotal: 0, vat_rate: 20, vat_amount: 0, total: 0,
      });
    } finally {
      setGenerating(false);
    }
  };

  const upd = (f, v) => setForm(p => ({ ...p, [f]: v }));

  return (
    <div className="min-h-screen bg-background py-10 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-3 mb-8">
          <Link to="/quotes"><Button variant="ghost" size="sm" className="gap-2"><ArrowLeft className="w-4 h-4" /> Back</Button></Link>
          {[1, 2].map(s => (
            <div key={s} className="flex items-center gap-2">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all ${step >= s ? "bg-primary text-white" : "bg-muted text-muted-foreground"}`}>{s}</div>
              {s < 2 && <div className={`h-0.5 w-12 transition-all ${step > s ? "bg-primary" : "bg-border"}`} />}
            </div>
          ))}
          <p className="ml-2 text-sm text-muted-foreground">{step === 1 ? "Customer Details" : "Quote Brief"}</p>
        </div>

        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="bg-slate-800 px-8 py-6">
            <h1 className="text-xl font-bold text-white">{step === 1 ? "New Quotation" : `Quotation for ${form.company_name}`}</h1>
            <p className="text-slate-400 text-sm mt-1">{step === 1 ? "Enter customer details to get started" : "Describe what you're quoting and AI will structure it professionally"}</p>
          </div>

          <div className="p-8 space-y-5">
            {step === 1 && (
              <>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-semibold"><Building2 className="w-4 h-4 text-primary" /> Company Name *</Label>
                  <Input value={form.company_name} onChange={e => upd("company_name", e.target.value)} placeholder="e.g. Acme Ltd" className="h-11" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-sm font-semibold"><User className="w-4 h-4 text-primary" /> Contact Name</Label>
                    <Input value={form.contact_name} onChange={e => upd("contact_name", e.target.value)} placeholder="John Smith" className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-sm font-semibold"><Mail className="w-4 h-4 text-primary" /> Customer Email</Label>
                    <Input type="email" value={form.contact_email} onChange={e => upd("contact_email", e.target.value)} placeholder="john@acme.com" className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-sm font-semibold"><Mail className="w-4 h-4 text-primary" /> Your Notification Email</Label>
                    <Input type="email" value={form.notification_email} onChange={e => upd("notification_email", e.target.value)} placeholder="staff@clickitgroup.co.uk" className="h-11" />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-sm font-semibold"><Calendar className="w-4 h-4 text-primary" /> Valid Until</Label>
                    <Input type="date" value={form.valid_until} onChange={e => upd("valid_until", e.target.value)} className="h-11" />
                  </div>
                </div>
                <Button className="w-full h-11 gap-2 font-semibold rounded-xl" disabled={!form.company_name.trim()} onClick={() => setStep(2)}>
                  Continue <ArrowRight className="w-4 h-4" />
                </Button>
              </>
            )}

            {step === 2 && (
              <>
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex gap-3">
                  <Info className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-blue-700">
                    Describe what you're quoting — include product names, quantities, and reasoning. <strong>Do not worry about prices</strong> — enter those manually after generation.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="w-4 h-4 text-primary" /> Quote Brief</Label>
                  <Textarea value={form.staff_prompt} onChange={e => upd("staff_prompt", e.target.value)}
                    placeholder="e.g. 5 Dell OptiPlex 7010 PCs at £799 each, 24-port managed switch £320, CAT6 cabling for 10 workstations £850, Microsoft 365 Business Standard x10 users..."
                    className="min-h-[200px] resize-none text-sm" />
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep(1)} className="flex-1 h-11 rounded-xl">Back</Button>
                  <Button className="flex-grow h-11 gap-2 font-semibold rounded-xl" disabled={form.staff_prompt.trim().length < 20 || generating} onClick={handleGenerate}>
                    {generating ? <><Loader2 className="w-4 h-4 animate-spin" /> Generating...</> : <><Sparkles className="w-4 h-4" /> Generate AI Quote</>}
                  </Button>
                </div>
                {generating && <p className="text-center text-sm text-muted-foreground animate-pulse">🤖 Crafting your professional quotation...</p>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}