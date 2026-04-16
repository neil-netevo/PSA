import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, ArrowRight, Loader2, Building2, Mail, Calendar, Info, ArrowLeft, Search, CheckCircle2, X, UserPlus } from "lucide-react";
import { Link } from "react-router-dom";
import { format, addDays } from "date-fns";
import ClientFormModal from "@/components/clients/ClientFormModal";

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

  // Client search state
  const [clients, setClients] = useState([]);
  const [clientSearch, setClientSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [loadingClients, setLoadingClients] = useState(false);
  const [showAddClient, setShowAddClient] = useState(false);
  const searchRef = useRef(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    setLoadingClients(true);
    base44.entities.Client.list("company_name", 1000)
      .then(setClients)
      .finally(() => setLoadingClients(false));
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target) &&
          searchRef.current && !searchRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filteredClients = clients.filter(c => {
    if (c.archived) return false;
    const q = clientSearch.toLowerCase();
    return (
      (c.company_name || "").toLowerCase().includes(q) ||
      (c.email || "").toLowerCase().includes(q) ||
      (c.first_name || "").toLowerCase().includes(q) ||
      (c.last_name || "").toLowerCase().includes(q) ||
      (`${c.first_name || ""} ${c.last_name || ""}`).toLowerCase().includes(q) ||
      (c.phone || "").toLowerCase().includes(q) ||
      (c.mobile || "").toLowerCase().includes(q)
    );
  }).slice(0, 10);

  const getClientDisplayName = (client) => {
    return client.company_name || [client.first_name, client.last_name].filter(Boolean).join(" ") || "Unnamed Client";
  };

  const handleSelectClient = (client) => {
    setSelectedClient(client);
    setClientSearch(getClientDisplayName(client));
    setShowDropdown(false);
  };

  const handleClearClient = () => {
    setSelectedClient(null);
    setClientSearch("");
  };

  const handleNewClientSaved = async () => {
    // Reload clients list and auto-select the most recently created one
    const updated = await base44.entities.Client.list("company_name", 500);
    setClients(updated);
    // Find the newest client (highest created_date)
    const newest = [...updated].sort((a, b) => new Date(b.created_date) - new Date(a.created_date))[0];
    if (newest) {
      setSelectedClient(newest);
      setClientSearch(newest.company_name);
    }
    setShowAddClient(false);
  };

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Quote.create(data),
    onSuccess: (quote) => navigate(`/quote/${quote.id}`),
  });

  const handleGenerate = async () => {
    if (!staffPrompt.trim() || !selectedClient) return;
    setGenerating(true);
    try {
      const companyName = getClientDisplayName(selectedClient);
      const aiResult = await base44.integrations.Core.InvokeLLM({
        prompt: `You are a professional IT solutions consultant at Click IT Group LTD, UK. Generate a detailed professional quotation for "${companyName}".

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

      // Sanitize sections to ensure items are valid objects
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
        valid_until,
        staff_prompt: staffPrompt,
        pin: generatePin(),
        status: "draft",
        intro_text: aiResult.intro_text || "",
        sections: sanitizedSections,
        notes: aiResult.notes || "",
        subtotal: 0, vat_rate: 20, vat_amount: 0, total: 0,
      });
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
                {/* Client search / picker */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-sm font-semibold">
                    <Building2 className="w-4 h-4 text-primary" /> Client *
                  </Label>
                  <div className="relative">
                    {selectedClient ? (
                      <div className="flex items-center gap-3 h-auto min-h-[44px] px-3 py-2 border border-green-400 bg-green-50 rounded-lg">
                        <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-green-900">{getClientDisplayName(selectedClient)}</p>
                          {clientContactName && <p className="text-xs text-green-700">{clientContactName}</p>}
                          {clientEmail && <p className="text-xs text-green-600">{clientEmail}</p>}
                        </div>
                        <button onClick={handleClearClient} className="text-green-600 hover:text-green-800 flex-shrink-0">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                        <Input
                          ref={searchRef}
                          value={clientSearch}
                          onChange={e => { setClientSearch(e.target.value); setShowDropdown(true); }}
                          onFocus={() => setShowDropdown(true)}
                          placeholder="Search clients by name or email..."
                          className="h-11 pl-9"
                        />
                        {showDropdown && clientSearch.length > 0 && (
                          <div ref={dropdownRef} className="absolute z-50 top-full mt-1 left-0 right-0 bg-card border border-border rounded-xl shadow-xl overflow-hidden max-h-72 overflow-y-auto">
                            {loadingClients ? (
                              <div className="px-4 py-3 text-sm text-muted-foreground flex items-center gap-2">
                                <Loader2 className="w-4 h-4 animate-spin" /> Loading clients...
                              </div>
                            ) : filteredClients.length > 0 ? (
                              filteredClients.map(client => (
                                <button key={client.id} onMouseDown={() => handleSelectClient(client)}
                                  className="w-full text-left px-4 py-3 hover:bg-muted transition-colors flex items-center gap-3 border-b border-border/50 last:border-0">
                                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                                    <Building2 className="w-4 h-4 text-primary" />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                   <p className="font-semibold text-sm truncate">{getClientDisplayName(client)}</p>
                                   {client.email && <p className="text-xs text-muted-foreground truncate">{client.email}</p>}
                                  </div>
                                </button>
                              ))
                            ) : (
                              <div className="px-4 py-3">
                                <p className="text-sm text-muted-foreground">No clients found for "{clientSearch}".</p>
                                <button
                                  type="button"
                                  onMouseDown={() => { setShowDropdown(false); setShowAddClient(true); }}
                                  className="mt-2 flex items-center gap-2 text-primary font-semibold text-sm hover:underline"
                                >
                                  <UserPlus className="w-4 h-4" /> Add new client
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Valid Until */}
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

                <Button className="w-full h-11 gap-2 font-semibold rounded-xl" disabled={!selectedClient} onClick={() => setStep(2)}>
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
      {showAddClient && (
        <ClientFormModal
          client={null}
          allClients={clients}
          onClose={() => setShowAddClient(false)}
          onSave={handleNewClientSaved}
        />
      )}
    </div>
  );
}