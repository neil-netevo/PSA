import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Sparkles, ChevronDown, ChevronUp, Copy, CheckCheck, Loader2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AITicketAssistant({ ticket, onApplyResolution }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const analyse = async () => {
    if (!ticket.title && !ticket.description) return;
    setLoading(true);
    setResult(null);
    const res = await base44.integrations.Core.InvokeLLM({
      prompt: `You are an expert IT support technician working at a Managed Service Provider (MSP).

A support ticket has been raised with the following details:
- Title: ${ticket.title || "N/A"}
- Type: ${ticket.ticket_type || "N/A"}
- Priority: ${ticket.priority || "N/A"}
- Description: ${ticket.description || "No description provided"}

Please provide:
1. A brief diagnosis of the likely root cause(s)
2. Step-by-step resolution instructions (numbered list)
3. A short professional resolution note that can be pasted into the ticket

Format your response with clear sections.`,
      response_json_schema: {
        type: "object",
        properties: {
          diagnosis: { type: "string" },
          steps: { type: "array", items: { type: "string" } },
          resolution_note: { type: "string" }
        }
      }
    });
    setResult(res);
    setLoading(false);
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="md:col-span-2 border border-blue-500/30 rounded-lg bg-blue-500/5 overflow-hidden">
      <button
        onClick={() => { setOpen(o => !o); if (!open && !result) analyse(); }}
        className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors"
      >
        <span className="flex items-center gap-2">
          <Sparkles className="h-4 w-4" />
          AI Resolution Assistant
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-blue-500/20">
          {loading && (
            <div className="flex items-center gap-2 py-4 text-blue-400 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Analysing ticket and generating fix suggestions...
            </div>
          )}

          {!loading && !result && (
            <div className="py-3">
              <Button size="sm" onClick={analyse}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs gap-1.5">
                <Wand2 className="h-3.5 w-3.5" /> Analyse & Suggest Fix
              </Button>
            </div>
          )}

          {result && (
            <div className="space-y-3 pt-2">
              {/* Diagnosis */}
              <div>
                <p className="text-xs font-semibold text-blue-300 uppercase tracking-wide mb-1">Likely Cause</p>
                <p className="text-sm text-slate-300 leading-relaxed">{result.diagnosis}</p>
              </div>

              {/* Steps */}
              {result.steps?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-blue-300 uppercase tracking-wide mb-1">Resolution Steps</p>
                  <ol className="space-y-1.5">
                    {result.steps.map((step, i) => (
                      <li key={i} className="flex gap-2 text-sm text-slate-300">
                        <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-600/30 text-blue-300 text-xs flex items-center justify-center font-medium">{i + 1}</span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Resolution Note */}
              {result.resolution_note && (
                <div>
                  <p className="text-xs font-semibold text-blue-300 uppercase tracking-wide mb-1">Resolution Note</p>
                  <div className="bg-slate-800/60 rounded-md p-3 text-sm text-slate-300 leading-relaxed">
                    {result.resolution_note}
                  </div>
                  <div className="flex gap-2 mt-2">
                    <Button size="sm" variant="outline"
                      className="h-7 text-xs border-slate-700 text-slate-300 hover:text-white gap-1"
                      onClick={() => copyToClipboard(result.resolution_note)}>
                      {copied ? <CheckCheck className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3" />}
                      {copied ? "Copied!" : "Copy Note"}
                    </Button>
                    {onApplyResolution && (
                      <Button size="sm"
                        className="h-7 text-xs bg-green-600 hover:bg-green-700 text-white gap-1"
                        onClick={() => onApplyResolution(result.resolution_note)}>
                        <CheckCheck className="h-3 w-3" /> Apply to Description
                      </Button>
                    )}
                  </div>
                </div>
              )}

              <Button size="sm" variant="ghost" onClick={analyse}
                className="h-7 text-xs text-blue-400 hover:text-blue-300 gap-1 mt-1">
                <Wand2 className="h-3 w-3" /> Re-analyse
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}