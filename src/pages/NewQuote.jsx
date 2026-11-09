import { useState, useEffect } from "react";
import { vatFor } from "@/lib/vat";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, ArrowRight, Loader2, Building2, Mail, Calendar, Info, ArrowLeft, Pencil } from "lucide-react";
import { Link } from "react-router-dom";
import { format, addDays } from "date-fns";
import ClientSearchPicker, { getClientDisplayName } from "@/components/clients/ClientSearchPicker";
import { currentCompany } from "@/lib/company";

function generatePin() { return Math.floor(100000 + Math.random() * 900000).toString(); }
function generateQuoteNumber() {
  const d = new Date();
  return `CIT-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export default function NewQuote() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [generating, setGenerating] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [valid_until, setValidUntil] = useState(format(addDays(new Date(), 30), "yyyy-MM-dd"));
  const [staffPrompt, setStaffPrompt] = useState("");
  const [quoteTitle, setQuoteTitle] = useState("");

  // Auto-select client from URL param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const clientId = params.get("client_id");
    if (clientId) {
      base44.entities.Client.filter({ id: clientId }).then(results => {
        if (results?.[0]) setSelectedClient(results[0]);
      });
    }
  }, []);

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Quote.create(data),
    onSuccess: (quote) => navigate(`/quote/${quote.id}`),
  });

  const handleCreateManual = async () => {
    if (!selectedClient || !quoteTitle.trim()) return;
    await createMutation.mutateAsync({
      quote_number: generateQuoteNumber(),
      client_id: selectedClient.id,
      title: quoteTitle.trim(),
      valid_until,
      staff_prompt: "",
      pin: generatePin(),
      status: "draft",
      intro_text: "",
      sections: [],
      notes: "",
      subtotal: 0, vat_rate: vatFor().rate, vat_amount: 0, total: 0,
    });
  };

  const handleGenerate = async () => {
    if (!staffPrompt.trim() || !selectedClient) return;
    setGenerating(true);
    try {
      const companyName = getClientDisplayName(selectedClient);
      const aiResult = await base44.integrations.Core.InvokeLLM({
        prompt: `You are a professional IT solutions consultant at ${(await currentCompany()).company_name}, UK. Generate a detailed professional quotation for "${companyName}".

Write ALL content in British English.
Staff brief: "${staffPrompt}"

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
            sections: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  title: { type: "string" },
                  description: { type: "string" },
                  category: { type: "string" },
                  is_optional: { type: "boolean" },
                  section_total: { type: "number" },
                  section_total_inc_vat: { type: "number" },
                  items: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        name: { type: "string" },
                        description: { type: "string" },
                        tech_specs: { type: "string" },
                        why_needed: { type: "string" },
                        image_url: { type: "string" },
                        cost_price_ex_vat: { type: "number" },
                        unit_price: { type: "number" },
                        unit_price_inc_vat: { type: "number" },
                        quantity: { type: "number" },
                        total_price: { type: "number" },
                        total_price_inc_vat: { type: "number" },
                        margin_percent: { type: "number" }
                      },
                      required: ["name"]
                    }
                  }
                },
                required: ["title", "items"]
              }
            },
            notes: { type: "string" },
            subtotal: { type: "number" },
            vat_rate: { type: "number" },
            vat_amount: { type: "number" },
            total: { type: "number" }
          },
          required: ["intro_text", "sections", "notes"]
        },
        model: "gemini_3_flash",
        add_context_from_internet: true,
      });

      if (!aiResult) throw new Error("Failed to generate quote content");

      const sanitizedSections = (aiResult.sections || []).map(section => ({
        id: section.id || `s${Math.random().toString(36).slice(2, 7)}`,
        title: section.title || "",
        description: section.description || "",
        category: section.category || "services",
        is_optional: !!section.is_optional,
        section_total: 0,
        section_total_inc_vat: 0,
        items: (section.items || []).filter(i => i && typeof i === "object").map(item => ({
          id: item.id || `i${Math.random().toString(36).slice(2, 7)}`,
          name: item.name || "",
          description: item.description || "",
          tech_specs: item.tech_specs || "",
          why_needed: item.why_needed || "",
          image_url: item.image_url || "",
          supplier_url: item.supplier_url || "",
          cost_price_ex_vat: 0,
          unit_price: 0,
          unit_price_inc_vat: 0,
          quantity: Number(item.quantity) || 1,
          total_price: 0,
          total_price_inc_vat: 0,
          margin_percent: 0,
        })),
      }));

      await createMutation.mutateAsync({
        quote_number: generateQuoteNumber(),
        client_id: selectedClient.id,
        title: quoteTitle.trim(),
        valid_until,
        staff_prompt: staffPrompt,
        pin: generatePin(),
        status: "draft",
        intro_text: aiResult.intro_text || "",
        sections: sanitizedSections,
        notes: aiResult.notes || "",
        subtotal: 0, vat_rate: vatFor().rate, vat_amount: 0, total: 0,
      });
    } catch (error) {
      console.error("Quote generation failed:", error);
      throw error;
    } finally {
      setGenerating(false);
    }
  };

  const clientContactName = selectedClient
    ? [selectedClient.quote_contact_name || selectedClient.first_name, selectedClient.last_name].filter(Boolean).join(" ")
    : "";
  const clientEmail = selectedClient?.quote_contact_email || selectedClient?.email || "";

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
          <p className="ml-2 text-sm text-muted-foreground">{step === 1 ? "Select Client" : "Quote Brief"}</p>
        </div>

        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="bg-slate-800 px-8 py-6">
            <h1 className="text-xl font-bold text-white">
              {step === 1 ? "New Quotation" : `Quotation for ${selectedClient ? getClientDisplayName(selectedClient) : ""}`}
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              {step === 1 ? "Select a client to get started" : "Describe what you're quoting and AI will structure it professionally"}
            </p>
          </div>

          <div className="p-8 space-y-5">
            {step === 1 && (
              <>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-semibold">
                    <Building2 className="w-4 h-4 text-primary" /> Client *
                  </Label>
                  <ClientSearchPicker
                    selectedClient={selectedClient}
                    onSelect={setSelectedClient}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-semibold">Quote Title *</Label>
                  <Input value={quoteTitle} onChange={e => setQuoteTitle(e.target.value)} placeholder="e.g. IT Equipment Upgrade 2026" className="h-11" />
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-semibold"><Calendar className="w-4 h-4 text-primary" /> Valid Until</Label>
                  <Input type="date" value={valid_until} onChange={e => setValidUntil(e.target.value)} className="h-11" />
                </div>

                {selectedClient && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800 space-y-1">
                    <p className="font-semibold">Client details from record:</p>
                    {clientContactName && <p>Contact: {clientContactName}</p>}
                    {clientEmail && <p className="flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> {clientEmail}</p>}
                    {selectedClient.quote_notification_email && <p className="flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> Notify: {selectedClient.quote_notification_email}</p>}
                    <Link to={`/clients/${selectedClient.id}`} className="text-primary underline text-xs">Edit client details →</Link>
                  </div>
                )}

                <Button className="w-full h-11 gap-2 font-semibold rounded-xl" disabled={!selectedClient || !quoteTitle.trim()} onClick={() => setStep(2)}>
                  Continue <ArrowRight className="w-4 h-4" />
                </Button>
                <Button variant="outline" className="w-full h-11 gap-2 rounded-xl" disabled={!selectedClient || !quoteTitle.trim() || createMutation.isPending} onClick={handleCreateManual}>
                  {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pencil className="w-4 h-4" />}
                  Create Without AI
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
                  <Textarea value={staffPrompt} onChange={e => setStaffPrompt(e.target.value)}
                    placeholder="e.g. 5 Dell OptiPlex 7010 PCs at £799 each, 24-port managed switch £320, CAT6 cabling for 10 workstations £850, Microsoft 365 Business Standard x10 users..."
                    className="min-h-[200px] resize-none text-sm" />
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep(1)} className="flex-1 h-11 rounded-xl">Back</Button>
                  <Button className="flex-grow h-11 gap-2 font-semibold rounded-xl" disabled={staffPrompt.trim().length < 20 || generating} onClick={handleGenerate}>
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