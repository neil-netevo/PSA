import { useState, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Send, Copy, Eye, RefreshCw, Loader2, Lock, Pencil, Save, AlertTriangle, Calendar, Minus, ShoppingCart, History, MessageSquare, GitBranch, Package, Sparkles } from "lucide-react";
import { recordWindowStore } from "@/lib/recordWindowStore";
import { getClientDisplayName } from "@/components/clients/ClientSearchPicker";
import QuoteStatusBadge from "@/components/quotes/QuoteStatusBadge";
import QuotePreviewSection from "@/components/quotes/QuotePreviewSection";
import ApprovalSummary from "@/components/quotes/ApprovalSummary";
import CloneQuoteDialog from "@/components/quotes/CloneQuoteDialog";
import PCPartPickerQuoteModal from "@/components/quotes/PCPartPickerQuoteModal";
import QuoteVersionHistory from "@/components/quotes/QuoteVersionHistory";
import QuoteFeedbackModal from "@/components/quotes/QuoteFeedbackModal";
import NewRevisionDialog from "@/components/quotes/NewRevisionDialog";
import CreatePartsOrderFromQuoteModal from "@/components/quotes/CreatePartsOrderFromQuoteModal";
import QuoteOptionsManager from "@/components/quotes/QuoteOptionsManager";
import { toast } from "sonner";

export default function QuoteEditor() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [showClone, setShowClone] = useState(false);
  const [showPCPartPicker, setShowPCPartPicker] = useState(false);
  const [editingValidUntil, setEditingValidUntil] = useState(false);
  const [validUntilDraft, setValidUntilDraft] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [editingBrief, setEditingBrief] = useState(false);
  const [briefDraft, setBriefDraft] = useState("");
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showNewRevision, setShowNewRevision] = useState(false);
  const [showPartsOrder, setShowPartsOrder] = useState(false);
  const [extraEmails, setExtraEmails] = useState("");
  const extraEmailRef = useRef(null);

  const [localQuoteOverride, setLocalQuoteOverride] = useState(null);
  const editingRef = useRef(false);
  const saveTimerRef = useRef(null);
  const pendingSaveRef = useRef(null);
  const mutationPromiseRef = useRef(null);

  const { data: fetchedQuote, isLoading } = useQuery({
    queryKey: ["quote", id],
    queryFn: async () => {
      const results = await base44.entities.Quote.filter({ id });
      return results[0];
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  // Merge fetched quote with local state to preserve layout/compact_mode
  const quote = localQuoteOverride 
    ? localQuoteOverride 
    : (fetchedQuote ? {
        ...fetchedQuote,
        sections: (fetchedQuote.sections || []).map((s, idx) => ({
          ...s,
          layout: s.layout ?? 2,
          compact_mode: s.compact_mode || false,
          show_images: s.show_images !== false,
        }))
      } : null);

  const { data: client } = useQuery({
    queryKey: ["client", quote?.client_id],
    queryFn: async () => {
      if (!quote?.client_id) return null;
      const results = await base44.entities.Client.filter({ id: quote.client_id });
      return results[0] || null;
    },
    enabled: !!quote?.client_id,
  });

  const updateMutation = useMutation({
    mutationFn: async (data) => {
      const contentKeys = ["sections", "intro_text", "notes", "subtotal", "vat_amount", "total"];
      const isContentChange = contentKeys.some(k => k in data);
      if (quote && ["sent", "viewed"].includes(quote.status) && isContentChange) {
        const snapshot = {
          saved_at: new Date().toISOString(),
          status_at_save: quote.status,
          total: quote.total,
          subtotal: quote.subtotal,
          sections: (quote.sections || []).map(({ items, ...s }) => ({ ...s, items: (items || []).map(({ image_url, ...i }) => i) })),
          intro_text: quote.intro_text,
          notes: quote.notes,
          valid_until: quote.valid_until,
        };
        data = { ...data, version_history: [...(quote.version_history || []), snapshot] };
      }
      return base44.entities.Quote.update(id, data);
    },
    onSuccess: (savedQuote, variables) => {
      // Merge savedQuote with the variables we sent to preserve nested properties (layout, compact_mode)
      // Use id-based matching so newly added items are never dropped
      const varSectionsById = Object.fromEntries((variables.sections || []).map(s => [s.id, s]));
      const mergedQuote = {
        ...savedQuote,
        sections: (savedQuote.sections || []).map((s) => {
          const varSec = varSectionsById[s.id];
          return {
            ...s,
            ...(varSec || {}),
            show_images: varSec ? varSec.show_images !== false : s.show_images !== false,
          };
        })
      };
      queryClient.setQueryData(["quote", id], mergedQuote);
      setLocalQuoteOverride(mergedQuote);
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (extras) => {
      return base44.functions.invoke("sendQuoteToCustomer", { quoteId: id, extraEmails: extras || [] });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries(["quote", id]);
      toast.success(`Sent to ${res?.data?.sentTo || "customer"}`);
      setShowSendDialog(false);
      setExtraEmails("");
    },
    onError: (err) => toast.error(err.message || "Failed to send"),
  });

  const handleSendClick = () => {
    setExtraEmails("");
    setShowSendDialog(true);
  };

  const handleSendConfirm = () => {
    const extras = extraEmails.split(/[,;\s]+/).map(e => e.trim()).filter(e => e.includes('@'));
    sendMutation.mutate(extras);
  };

  const handleRegenerate = async () => {
    if (!quote) return;
    setRegenerating(true);
    try {
      const companyName = client ? getClientDisplayName(client) : quote.quote_number;
      // Build a compact representation of existing sections/items so AI can match them
      const existingStructure = (quote.sections || []).map(s => ({
        id: s.id,
        title: s.title,
        description: s.description,
        items: (s.items || []).map(i => ({ id: i.id, name: i.name })),
      }));

      const aiResult = await base44.integrations.Core.InvokeLLM({
        prompt: `You are a professional IT solutions consultant at Click IT Group LTD, UK. Regenerate the written content of an IT quotation for "${companyName}" in British English.

Staff brief: "${quote.staff_prompt || "No brief provided — use the existing section and item names as context."}"

Existing quote structure (keep the SAME sections and items in the SAME order — only rewrite text):
${JSON.stringify(existingStructure, null, 2)}

Rules:
- Return EXACTLY the same number of sections and items in the same order.
- Use the same section id and item id values.
- Rewrite intro_text (4-5 paragraphs), section descriptions, item descriptions, why_needed, and notes.
- Write in British English.`,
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
                  items: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        description: { type: "string" },
                        why_needed: { type: "string" },
                        tech_specs: { type: "string" },
                      }
                    }
                  }
                }
              }
            },
            notes: { type: "string" },
          }
        },
      });

      // Merge text content, preserve existing pricing and IDs
      const newSections = (quote.sections || []).map((existingSec) => {
        const newSec = (aiResult.sections || []).find(s => s.id === existingSec.id) ||
                       (aiResult.sections || [])[quote.sections.indexOf(existingSec)];
        if (!newSec) return existingSec;
        return {
          ...existingSec,
          title: newSec.title || existingSec.title,
          description: newSec.description || existingSec.description,
          items: (existingSec.items || []).map((ex) => {
            const newItem = (newSec.items || []).find(i => i.id === ex.id) ||
                            (newSec.items || [])[(existingSec.items || []).indexOf(ex)];
            if (!newItem) return ex;
            return {
              ...ex,
              description: newItem.description || ex.description,
              why_needed: newItem.why_needed || ex.why_needed,
              tech_specs: newItem.tech_specs || ex.tech_specs,
            };
          }),
        };
      });

      await updateMutation.mutateAsync({ intro_text: aiResult.intro_text, sections: newSections, notes: aiResult.notes });
      toast.success("Quote text regenerated!");
    } catch (err) {
      toast.error("Failed to regenerate: " + (err?.message || "Unknown error"));
    } finally {
      setRegenerating(false);
    }
  };

  if (isLoading) return (
    <div className="flex items-center justify-center min-h-screen"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
  );
  if (!quote) return <div className="p-10 text-center">Quote not found</div>;

  const viewUrl = `${window.location.origin}/view-quote/${id}`;
  const unpricedItems = (quote.sections || []).flatMap(s => s.items || []).filter(i => !i.unit_price || Number(i.unit_price) === 0);

  return (
    <div className="min-h-screen bg-background" style={{ colorScheme: 'light' }}>
      {/* Header */}
      <div className="bg-slate-800 px-6 py-6 md:px-10">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Link to="/quotes">
                  <Button variant="ghost" size="sm" className="text-slate-400 hover:text-white hover:bg-white/10 gap-2">
                    <ArrowLeft className="w-4 h-4" /> Back
                  </Button>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  title="Minimise to taskbar"
                  className="h-8 w-8 p-0 text-slate-400 hover:text-white hover:bg-white/10"
                  onClick={() => { recordWindowStore.open("Quote", quote); recordWindowStore.minimizeLatest(); window.location.href = "/quotes"; }}
                >
                  <Minus className="w-4 h-4" />
                </Button>
              </div>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-xl font-bold text-white">{client ? getClientDisplayName(client) : "..."}</h1>
                  <QuoteStatusBadge status={quote.status} />
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-slate-400 text-sm">{quote.quote_number}</p>
                  {quote.revision > 1 && (
                    <span className="text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full px-2 py-0.5">
                      R{quote.revision}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {["approved", "fulfilled"].includes(quote.status) && (
                <Button variant="outline" size="sm" className="gap-2 bg-green-600/80 border-green-500 text-white hover:bg-green-600" onClick={() => setShowPartsOrder(true)}>
                  <Package className="w-3.5 h-3.5" /> Parts Order
                </Button>
              )}
              <Button variant="outline" size="sm" className="gap-2 bg-white/10 border-white/20 text-white hover:bg-white/20" onClick={() => setShowNewRevision(true)}>
                <GitBranch className="w-3.5 h-3.5" /> New Revision
              </Button>
              <Button variant="outline" size="sm" className="gap-2 bg-white/10 border-white/20 text-white hover:bg-white/20" onClick={() => setShowVersionHistory(v => !v)}>
                <History className="w-3.5 h-3.5" /> History
              </Button>
              <Button variant="outline" size="sm" className="gap-2 bg-white/10 border-white/20 text-white hover:bg-white/20" onClick={() => setShowFeedback(true)}>
                <MessageSquare className="w-3.5 h-3.5" /> Feedback
              </Button>
              <Button variant="outline" size="sm" className="gap-2 bg-white/10 border-white/20 text-white hover:bg-white/20" onClick={() => setShowClone(true)}>
                <Copy className="w-3.5 h-3.5" /> Clone
              </Button>
              <Button variant="outline" size="sm" className="gap-2 bg-white/10 border-white/20 text-white hover:bg-white/20"
                onClick={() => { navigator.clipboard.writeText(viewUrl); toast.success("Link copied!"); }}>
                <Copy className="w-3.5 h-3.5" /> Copy Link
              </Button>
              <a href={viewUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" size="sm" className="gap-2 bg-white/10 border-white/20 text-white hover:bg-white/20">
                  <Eye className="w-3.5 h-3.5" /> Preview
                </Button>
              </a>
              <Button size="sm" className="gap-2 bg-blue-600 hover:bg-blue-700" onClick={handleSendClick} disabled={sendMutation.isPending}>
                {sendMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Send Quotation
              </Button>
            </div>
          </div>

          {/* Link / PIN strip */}
          <div className="mt-5 bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex-1">
              <p className="text-xs text-slate-400 font-medium uppercase tracking-wider mb-1">Customer Link</p>
              <div className="flex items-center gap-2">
                <code className="text-sm text-white font-mono bg-black/20 px-3 py-1.5 rounded-lg flex-1 truncate">{viewUrl}</code>
                <Button size="sm" variant="ghost" className="text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
                  onClick={() => { navigator.clipboard.writeText(viewUrl); toast.success("Copied!"); }}>
                  <Copy className="w-4 h-4" />
                </Button>
              </div>
            </div>
            <div className="md:border-l md:border-white/20 md:pl-4">
              <p className="text-xs text-slate-400 font-medium uppercase tracking-wider mb-1">Access PIN</p>
              <div className="flex items-center gap-2">
                {quote.pin ? (
                  <>
                    <div className="bg-blue-600/20 border border-blue-500/40 rounded-lg px-4 py-1.5">
                      <span className="text-xl font-mono font-bold text-white tracking-widest">{quote.pin}</span>
                    </div>
                    <Lock className="w-4 h-4 text-slate-400" />
                  </>
                ) : (
                  <Button size="sm" className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
                    onClick={() => {
                      const newPin = Math.floor(100000 + Math.random() * 900000).toString();
                      updateMutation.mutate({ pin: newPin });
                    }}
                    disabled={updateMutation.isPending}>
                    <Lock className="w-3.5 h-3.5" /> Generate PIN
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 md:px-10 py-8">
        {/* Action bar */}
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-bold">Quote Preview</h2>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-2" onClick={() => setShowPCPartPicker(true)}>
              <ShoppingCart className="w-3.5 h-3.5" /> PCPartPicker
            </Button>
            <Button variant="outline" size="sm" className="gap-2" onClick={handleRegenerate} disabled={regenerating}>
              {regenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Regenerate Text
            </Button>
            <Button variant={editing ? "default" : "outline"} size="sm" className="gap-2"
              onClick={async () => {
                if (!editing) {
                  editingRef.current = true;
                  setEditing(true);
                } else {
                  editingRef.current = false;
                  setEditing(false);
                  // flush any pending debounced save
                  if (saveTimerRef.current) {
                    clearTimeout(saveTimerRef.current);
                    saveTimerRef.current = null;
                  }
                  if (pendingSaveRef.current) {
                    const toSave = pendingSaveRef.current;
                    pendingSaveRef.current = null;
                    updateMutation.mutate(toSave);
                  }
                  // do NOT refetch — localQuoteOverride is already correct
                }
              }}>
              {editing ? <><Save className="w-3.5 h-3.5" /> Close Editor</> : <><Pencil className="w-3.5 h-3.5" /> Edit</>}
            </Button>
          </div>
        </div>

        {/* Unpriced warning */}
        {unpricedItems.length > 0 && (
          <div className="mb-6 bg-amber-50 border border-amber-300 rounded-2xl p-4 flex gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-amber-800">
              <strong>{unpricedItems.length} item{unpricedItems.length > 1 ? "s" : ""} still need pricing:</strong>{" "}
              {unpricedItems.map(i => i.name).join(", ")}. Click <strong>Edit</strong> then hover over each item to set prices.
            </p>
          </div>
        )}

        {/* Title */}
        <div className="mb-3 flex items-center gap-3">
          <span className="text-sm text-muted-foreground font-medium">Title:</span>
          {editingTitle ? (
            <div className="flex items-center gap-2 flex-1">
              <Input className="h-8 flex-1" value={titleDraft} onChange={e => setTitleDraft(e.target.value)} placeholder="Quote title..." autoFocus />
              <Button size="sm" onClick={() => { updateMutation.mutate({ title: titleDraft }); setEditingTitle(false); }}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingTitle(false)}>Cancel</Button>
            </div>
          ) : (
            <button onClick={() => { setTitleDraft(quote.title || ""); setEditingTitle(true); }}
              className="text-sm font-semibold hover:text-primary underline underline-offset-2 decoration-dashed flex items-center gap-1.5">
              {quote.title || "— Not set —"}
              <Pencil className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Valid Until */}
        <div className="mb-4 flex items-center gap-3">
          <Calendar className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground font-medium">Valid Until:</span>
          {editingValidUntil ? (
            <div className="flex items-center gap-2">
              <Input type="date" className="h-8 w-44" value={validUntilDraft} onChange={e => setValidUntilDraft(e.target.value)} />
              <Button size="sm" onClick={() => { updateMutation.mutate({ valid_until: validUntilDraft }); setEditingValidUntil(false); }}>Save</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingValidUntil(false)}>Cancel</Button>
            </div>
          ) : (
            <button onClick={() => { setValidUntilDraft(quote.valid_until || ""); setEditingValidUntil(true); }}
              className="text-sm font-semibold hover:text-primary underline underline-offset-2 decoration-dashed flex items-center gap-1.5">
              {quote.valid_until ? new Date(quote.valid_until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "Not set"}
              <Pencil className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* AI Brief */}
        <div className="mb-4 flex items-start gap-3">
          <Sparkles className="w-4 h-4 text-muted-foreground mt-1" />
          <div className="flex-1">
            <span className="text-sm text-muted-foreground font-medium">AI Brief (optional):</span>
            {editingBrief ? (
              <div className="mt-2 space-y-2">
                <Textarea value={briefDraft} onChange={e => setBriefDraft(e.target.value)}
                  placeholder="Describe what you're quoting — include product names, quantities, and reasoning. This helps AI generate better descriptions when you click 'Regenerate Text'."
                  className="min-h-[100px] resize-none text-sm" autoFocus />
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => { updateMutation.mutate({ staff_prompt: briefDraft }); setEditingBrief(false); }}>Save</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditingBrief(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <button onClick={() => { setBriefDraft(quote.staff_prompt || ""); setEditingBrief(true); }}
                className="text-sm font-semibold hover:text-primary underline underline-offset-2 decoration-dashed flex items-center gap-1.5 mt-0.5">
                {quote.staff_prompt || "— Add brief for AI text generation —"}
                <Pencil className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="mb-6">
          <QuoteOptionsManager quote={quote} editing={editing} onUpdate={(data) => updateMutation.mutate(data)} />
        </div>

        <ApprovalSummary quote={quote} />

        {showVersionHistory && (
          <div className="mb-6">
            <QuoteVersionHistory quote={quote} onRestore={(version) => {
              if (window.confirm("Restore this version? The current content will be replaced.")) {
                updateMutation.mutate({
                  sections: version.sections,
                  intro_text: version.intro_text,
                  notes: version.notes,
                  subtotal: version.subtotal,
                  total: version.total,
                });
                toast.success("Version restored");
                setShowVersionHistory(false);
              }
            }} />
          </div>
        )}

        <QuotePreviewSection quote={quote} editing={editing}
          onUpdate={(data) => {
            const base = localQuoteOverride || fetchedQuote;
            const merged = { ...base, ...data };
            setLocalQuoteOverride(merged);

            // Cancel any pending debounce
            if (saveTimerRef.current) {
              clearTimeout(saveTimerRef.current);
              saveTimerRef.current = null;
            }

            // Save complete sections with all properties preserved (including layout and compact_mode)
            const payload = {
              sections: merged.sections.map(s => ({
                ...s,
                layout: s.layout,
                compact_mode: s.compact_mode,
                show_images: s.show_images !== false,
              })),
              subtotal: merged.subtotal,
              vat_amount: merged.vat_amount,
              total: merged.total,
              intro_text: merged.intro_text,
              notes: merged.notes,
            };

            // Save immediately — no debounce
            updateMutation.mutate(payload);
          }} isStaff={true} />
      </div>

      {showPCPartPicker && (
    <PCPartPickerQuoteModal
      clientId={quote?.client_id}
      onClose={() => setShowPCPartPicker(false)}
      onCreated={() => setShowPCPartPicker(false)}
    />
  )}

  {showFeedback && <QuoteFeedbackModal quote={quote} onClose={() => setShowFeedback(false)} />}
  {showNewRevision && <NewRevisionDialog quote={quote} open={showNewRevision} onClose={() => setShowNewRevision(false)} />}
  {showPartsOrder && <CreatePartsOrderFromQuoteModal quote={quote} client={client} onClose={() => setShowPartsOrder(false)} />}
  {showClone && <CloneQuoteDialog quote={quote} open={showClone} onClose={() => setShowClone(false)} />}

      {/* Send dialog */}
      {showSendDialog && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-xl">
            <h3 className="text-lg font-semibold mb-1">Send Quotation</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Will be sent to <span className="font-medium text-foreground">{client?.quote_contact_email || client?.email || "client email"}</span>
            </p>
            <div className="mb-4">
              <label className="text-xs font-medium text-muted-foreground block mb-1">Additional recipients (optional)</label>
              <Input
                ref={extraEmailRef}
                placeholder="e.g. manager@company.com, accounts@company.com"
                value={extraEmails}
                onChange={e => setExtraEmails(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSendConfirm()}
                className="text-sm"
              />
              <p className="text-xs text-muted-foreground mt-1">Separate multiple addresses with commas or spaces.</p>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setShowSendDialog(false)} disabled={sendMutation.isPending}>Cancel</Button>
              <Button className="bg-blue-600 hover:bg-blue-700 gap-2" onClick={handleSendConfirm} disabled={sendMutation.isPending}>
                {sendMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}