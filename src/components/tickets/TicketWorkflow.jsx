import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { CheckCircle, Circle, ChevronRight } from "lucide-react";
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
          return (
            <button
              key={idx}
              onClick={() => onStepChange(step.name)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left transition-colors
                ${isCurrent ? "bg-blue-600/20 border border-blue-500/40 text-blue-300" :
                  isDone ? "bg-green-600/10 border border-green-500/20 text-green-400" :
                  "bg-slate-800 border border-slate-700 text-slate-400 hover:bg-slate-700"}`}>
              {isDone ? (
                <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0" />
              ) : isCurrent ? (
                <ChevronRight className="h-4 w-4 text-blue-400 flex-shrink-0" />
              ) : (
                <Circle className="h-4 w-4 text-slate-600 flex-shrink-0" />
              )}
              <span className="flex-1">{step.name}</span>
              <span className="text-xs text-slate-500">Step {idx + 1}</span>
            </button>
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