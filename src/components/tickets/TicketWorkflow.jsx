import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { CheckCircle, Circle, ChevronRight, Info, ClipboardList, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function TicketWorkflow({ ticketType, currentStep, onStepChange }) {
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ticketType) { setLoading(false); return; }
    base44.entities.WorkflowTemplate.filter({ ticket_type: ticketType, is_active: true }).then(ws => {
      setWorkflow(ws[0] || null);
      setLoading(false);
    });
  }, [ticketType]);

  if (loading) return <div className="text-slate-400 text-xs">Loading workflow...</div>;
  if (!workflow || !workflow.steps?.length) return (
    <div className="text-slate-400 text-xs bg-slate-800 rounded-lg p-3">No workflow configured for this ticket type. Add one in Settings → Workflows.</div>
  );

  const steps = workflow.steps;
  const currentIdx = steps.findIndex(s => s.name === currentStep);

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-400 font-medium">Workflow: <span className="text-slate-300">{workflow.name}</span></p>
      <div className="space-y-1">
        {steps.map((step, idx) => {
          const isDone = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          const hasDetails = step.description || step.required_actions?.length || step.notes;
          return (
            <div key={idx} className={`rounded-lg border text-sm transition-colors
              ${isCurrent ? "bg-blue-600/20 border-blue-500/40" :
                isDone ? "bg-green-600/10 border-green-500/20" :
                "bg-slate-800 border-slate-700"}`}>
              {/* Step header — clickable */}
              <button
                onClick={() => onStepChange(step.name)}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-left">
                {isDone ? (
                  <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" />
                ) : isCurrent ? (
                  <ChevronRight className="h-4 w-4 text-blue-400 flex-shrink-0" />
                ) : (
                  <Circle className="h-4 w-4 text-slate-600 flex-shrink-0" />
                )}
                <span className={`flex-1 font-medium ${isCurrent ? "text-blue-300" : isDone ? "text-green-400" : "text-slate-400"}`}>
                  {step.name}
                </span>
                <span className="text-xs text-slate-500">Step {idx + 1}</span>
              </button>

              {/* Step details — shown for current step or any step with info */}
              {(isCurrent || isDone) && hasDetails && (
                <div className="px-3 pb-3 space-y-2 border-t border-white/5 pt-2">
                  {step.description && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-300">
                      <Info className="h-3.5 w-3.5 text-slate-400 flex-shrink-0 mt-0.5" />
                      <span>{step.description}</span>
                    </div>
                  )}
                  {step.required_actions?.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1 text-xs font-semibold text-slate-400">
                        <ClipboardList className="h-3.5 w-3.5" /> Required Actions
                      </div>
                      <ul className="space-y-0.5 ml-5">
                        {step.required_actions.map((action, ai) => (
                          <li key={ai} className="text-xs text-slate-300 list-disc">{action}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {step.notes && (
                    <div className="flex items-start gap-1.5 text-xs text-yellow-400/80 bg-yellow-500/10 rounded px-2 py-1.5">
                      <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
                      <span>{step.notes}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex gap-2 pt-1">
        {currentIdx > 0 && (
          <Button size="sm" variant="outline" className="h-7 text-xs border-slate-600 text-slate-300"
            onClick={() => onStepChange(steps[currentIdx - 1].name)}>← Previous</Button>
        )}
        {currentIdx < steps.length - 1 && (
          <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700"
            onClick={() => onStepChange(steps[currentIdx + 1].name)}>Next Step →</Button>
        )}
      </div>
    </div>
  );
}