import { useState } from "react";
import { useVat, quoteGross } from "@/lib/vat";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Lock, Loader2, AlertCircle, ShieldCheck, PenLine } from "lucide-react";
import { getClientDisplayName } from "@/components/clients/ClientSearchPicker";
import QuotePreviewSection from "@/components/quotes/QuotePreviewSection";
import QuoteOptionPicker from "@/components/quotes/QuoteOptionPicker";
import SignaturePad from "@/components/quotes/SignaturePad";
import { toast } from "sonner";
import { useCompany } from "@/lib/company";

/** The company logo (Settings → Company Details), so the customer can see the quote is genuinely from us. */
function BrandLogo({ className = "" }) {
  const co = useCompany();
  const name = co.company_trading_name || co.company_name || "";
  if (!co.company_logo_url) return name ? <p className={`text-xl font-bold text-slate-900 ${className}`}>{name}</p> : null;
  return <img src={co.company_logo_url} alt={name} className={`h-12 max-w-[220px] object-contain ${className}`} />;
}

function PinEntry({ pin, setPin, error, onSubmit }) {
  return (
    <div className="w-full max-w-sm">
      <div className="text-center mb-8">
        <div className="flex justify-center mb-6"><BrandLogo /></div>
        <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Lock className="w-8 h-8 text-white" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Secure Quote Access</h2>
        <p className="text-slate-500 text-sm mt-1">Enter the PIN provided to view your quotation.</p>
      </div>
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="space-y-2">
          <Label className="text-sm font-semibold">Access PIN</Label>
          <Input type="password" value={pin} onChange={e => setPin(e.target.value)}
            onKeyDown={e => e.key === "Enter" && onSubmit()}
            placeholder="Enter your PIN" className="h-12 text-center text-xl tracking-widest font-mono bg-white text-slate-900 border-slate-300 placeholder:text-slate-400" maxLength={6} />
          {error && <p className="text-xs text-destructive flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{error}</p>}
        </div>
        <Button className="w-full h-11 font-semibold rounded-xl" onClick={onSubmit} disabled={pin.length < 4}>
          <Lock className="w-4 h-4 mr-2" /> Access Quote
        </Button>
      </div>
    </div>
  );
}

export default function CustomerView() {
  const co = useCompany();
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [approvedSections, setApprovedSections] = useState([]);
  const [approvedItems, setApprovedItems] = useState({});
  const [sectionNotes, setSectionNotes] = useState({});
  const [approvalName, setApprovalName] = useState("");
  const [signatureData, setSignatureData] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState(null);

  const { data: quoteData, isLoading, isError } = useQuery({
    queryKey: ["quote-public", id, pin],
    queryFn: async () => {
      const res = await base44.functions.invoke("getPublicQuote", { quoteId: id, pin });
      return res.data;
    },
    enabled: unlocked,
    retry: false,
  });
  const quote = quoteData?.quote;
  const vat = useVat(quote);
  const client = quoteData?.client;

  const approveMutation = useMutation({
    mutationFn: () => base44.functions.invoke("approvePublicQuote", {
      quoteId: id, pin, approvedSections, approvedItems, sectionNotes, approvalName, signatureData, selectedOptionId,
    }),
    onSuccess: () => setSubmitted(true),
    onError: () => toast.error("Failed to submit approval. Please try again."),
  });

  const handleSectionApprovalChange = (sectionId, { itemIds, note }) => {
    setApprovedItems(prev => ({ ...prev, [sectionId]: itemIds }));
    setSectionNotes(prev => ({ ...prev, [sectionId]: note }));
    setApprovedSections(prev =>
      itemIds.length > 0 ? (prev.includes(sectionId) ? prev : [...prev, sectionId]) : prev.filter(s => s !== sectionId)
    );
  };

  const handleSelectOption = (option) => {
    setSelectedOptionId(option.id);
    const newApprovedItems = {};
    option.section_ids.forEach(sid => {
      const section = (quote?.sections || []).find(s => s.id === sid);
      if (section) {
        newApprovedItems[sid] = (section.items || []).map(i => i.id);
      }
    });
    setApprovedItems(newApprovedItems);
    setApprovedSections(option.section_ids);
    setSectionNotes({});
  };

  const queryError = unlocked && !isLoading && (isError || !quote);

  if (!unlocked || queryError) {
    return (
      <div className="keep-light min-h-screen bg-slate-50 flex items-center justify-center p-4" style={{ colorScheme: 'light' }}>
        <PinEntry pin={pin} setPin={(v) => { setPin(v); setUnlocked(false); }}
          error={queryError ? "Incorrect PIN or quote not found. Please try again." : ""}
          onSubmit={() => setUnlocked(true)} />
      </div>
    );
  }

  if (isLoading) return (
    <div className="keep-light min-h-screen bg-slate-50 flex items-center justify-center" style={{ colorScheme: 'light' }}>
      <Loader2 className="w-8 h-8 animate-spin text-primary" />
    </div>
  );

  if (submitted || quote?.status === "approved") {
    const sections = quote?.sections || [];
    const effApproved = submitted ? approvedSections : (quote?.approved_sections || []);
    const effItems = submitted ? approvedItems : (quote?.approved_items || {});
    let approvedTotal = 0;
    sections.filter(s => effApproved.includes(s.id)).forEach(section => {
      const ids = effItems[section.id] || [];
      (section.items || []).forEach(item => { if (ids.includes(item.id)) approvedTotal += quoteGross(item.total_price, item.total_price_inc_vat, vat, quote); });
    });

    return (
      <div className="keep-light min-h-screen bg-slate-50 flex items-center justify-center p-4" style={{ colorScheme: 'light' }}>
        <div className="max-w-md w-full text-center space-y-6">
          <div className="flex justify-center"><BrandLogo /></div>
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Thank You!</h2>
            <p className="text-muted-foreground mt-2">Your approval has been recorded. The team has been notified.</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-5 text-left space-y-2">
            <p className="text-xs text-muted-foreground uppercase tracking-wide">Quote Reference</p>
            <p className="font-bold">{quote?.quote_number}</p>
            <p className="text-sm text-muted-foreground">{getClientDisplayName(client)}</p>
            <div className="border-t border-border pt-3 mt-3 flex justify-between items-center">
              <p className="text-sm font-medium">Approved Total{vat.on ? " (inc. VAT)" : ""}</p>
              <p className="text-xl font-bold text-green-600">£{approvedTotal.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            If you have questions, please contact <strong>{co.company_sales_email}</strong>
          </p>
        </div>
      </div>
    );
  }

  const sections = quote?.sections || [];
  const totalApprovedItems = Object.values(approvedItems).reduce((sum, ids) => sum + ids.length, 0);
  const canApprove = totalApprovedItems > 0 && approvalName.trim().length > 0 && signatureData;

  return (
    <div className="keep-light min-h-screen bg-slate-50" style={{ colorScheme: 'light' }}>
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex justify-center"><BrandLogo /></div>
      <div className="bg-slate-800 px-4 py-8 md:px-10 text-center">
        <h1 className="text-2xl md:text-3xl font-bold text-white">Your IT Quotation</h1>
        <p className="text-slate-400 mt-2">Prepared for <strong className="text-white">{getClientDisplayName(client)}</strong></p>
        <div className="flex items-center justify-center gap-4 mt-3 text-sm text-slate-400">
          <span>{quote?.quote_number}</span>
          {quote?.valid_until && <><span>•</span><span>Valid until {new Date(quote.valid_until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span></>}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 md:px-10 py-8">
        {quote?.options?.length > 0 && (
          <QuoteOptionPicker quote={quote} selectedOptionId={selectedOptionId} onSelect={handleSelectOption} />
        )}

        <QuotePreviewSection quote={quote} isStaff={false}
          approvedSections={approvedSections} approvedItems={approvedItems} sectionNotes={sectionNotes}
          onSectionApprovalChange={handleSectionApprovalChange} />

        {/* Approval form */}
        <div className="mt-8 bg-card border border-border rounded-2xl p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-5 h-5 text-primary" />
            <h3 className="font-bold text-base">Approve This Quotation</h3>
          </div>
          {totalApprovedItems > 0 && (
            <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-xl">
              <p className="text-sm font-medium text-green-700">
                {totalApprovedItems} item{totalApprovedItems > 1 ? "s" : ""} across {approvedSections.length} section{approvedSections.length > 1 ? "s" : ""} selected
              </p>
            </div>
          )}
          <div className="space-y-5">
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Your Full Name *</Label>
              <Input value={approvalName} onChange={e => setApprovalName(e.target.value)} placeholder="Full name" className="h-11" />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-semibold flex items-center gap-2"><PenLine className="w-4 h-4 text-primary" /> Your Signature *</Label>
              <SignaturePad onSign={setSignatureData} onClear={() => setSignatureData(null)} />
              {signatureData && <p className="text-xs text-green-600 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Signature captured</p>}
            </div>
            <div className="bg-muted/50 rounded-xl p-3 text-xs text-muted-foreground">
              By clicking "Approve Quotation", you confirm you have read and agree to proceed with the selected items at the quoted prices.
            </div>
            <Button className="w-full h-12 gap-2 font-bold text-base rounded-xl bg-green-600 hover:bg-green-700 text-white"
              disabled={!canApprove || approveMutation.isPending}
              onClick={() => approveMutation.mutate()}>
              {approveMutation.isPending ? <><Loader2 className="w-4 h-4 animate-spin" /> Processing...</> : <><CheckCircle2 className="w-4 h-4" /> Approve Quotation</>}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}