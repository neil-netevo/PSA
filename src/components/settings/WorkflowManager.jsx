import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, GripVertical, ChevronDown, ChevronRight, Edit2, Check, X, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";

const TICKET_TYPES = ["Managed Services", "Break/Fix Onsite", "Workshop Repair", "Internal IT", "Projects", "Onboarding"];

const DEFAULT_WORKFLOWS = {
  "Managed Services": ["New", "Assigned", "In Progress", "Waiting on Client", "Escalated", "Resolved"],
  "Break/Fix Onsite": ["New", "Assigned", "En Route", "On Site", "Waiting on Parts", "Completed"],
  "Workshop Repair": ["Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection", "Collected"],
  "Internal IT": ["New", "In Progress", "Waiting on Approval", "Completed"],
  "Projects": ["Planning", "In Progress", "Testing", "Sign-off", "Completed"],
  "Onboarding": ["Initial Contact", "Contract Signed", "Discovery Audit", "Install RMM Agent", "Install Security", "Configure Backup", "Configure Monitoring", "Documentation", "Client Handover", "Completed"]
};

export default function WorkflowManager() {
  const [workflows, setWorkflows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [editingStep, setEditingStep] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [newStep, setNewStep] = useState({});

  const load = () => {
    base44.entities.WorkflowTemplate.list().then(w => {
      setWorkflows(w);
      setLoading(false);
    });
  };
  useEffect(load, []);

  const createDefaults = async () => {
    for (const type of TICKET_TYPES) {
      const exists = workflows.find(w => w.ticket_type === type);
      if (!exists) {
        await base44.entities.WorkflowTemplate.create({
          name: `${type} Workflow`,
          ticket_type: type,
          is_active: true,
          steps: DEFAULT_WORKFLOWS[type].map((name, i) => ({ order: i + 1, name, description: "" }))
        });
      }
    }
    load();
  };

  const addStep = async (workflow) => {
    const name = newStep[workflow.id]?.trim();
    if (!name) return;
    const steps = [...(workflow.steps || []), { order: (workflow.steps?.length || 0) + 1, name, description: "" }];
    await base44.entities.WorkflowTemplate.update(workflow.id, { steps });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, steps } : w));
    setNewStep(n => ({ ...n, [workflow.id]: "" }));
  };

  const removeStep = async (workflow, idx) => {
    const steps = workflow.steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 }));
    await base44.entities.WorkflowTemplate.update(workflow.id, { steps });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, steps } : w));
  };

  const reorderSteps = async (workflow, sourceIdx, destIdx) => {
    const steps = Array.from(workflow.steps);
    const [moved] = steps.splice(sourceIdx, 1);
    steps.splice(destIdx, 0, moved);
    const reordered = steps.map((s, i) => ({ ...s, order: i + 1 }));
    await base44.entities.WorkflowTemplate.update(workflow.id, { steps: reordered });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, steps: reordered } : w));
  };

  const saveStepEdit = async (workflow, idx) => {
    const steps = workflow.steps.map((s, i) => i === idx ? { ...s, name: editValue } : s);
    await base44.entities.WorkflowTemplate.update(workflow.id, { steps });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, steps } : w));
    setEditingStep(null);
  };

  const toggleInternalOnly = async (workflow, idx) => {
    const steps = workflow.steps.map((s, i) => i === idx ? { ...s, internal_only: !s.internal_only } : s);
    await base44.entities.WorkflowTemplate.update(workflow.id, { steps });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, steps } : w));
  };

  const toggleActive = async (workflow) => {
    await base44.entities.WorkflowTemplate.update(workflow.id, { is_active: !workflow.is_active });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, is_active: !w.is_active } : w));
  };

  const deleteWorkflow = async (id) => {
    if (!confirm("Delete this workflow?")) return;
    await base44.entities.WorkflowTemplate.delete(id);
    setWorkflows(prev => prev.filter(w => w.id !== id));
  };

  const createNew = async (type) => {
    const w = await base44.entities.WorkflowTemplate.create({
      name: `${type} Workflow`,
      ticket_type: type,
      is_active: true,
      steps: DEFAULT_WORKFLOWS[type]?.map((name, i) => ({ order: i + 1, name, description: "" })) || []
    });
    setWorkflows(prev => [...prev, w]);
    setExpanded(w.id);
  };

  if (loading) return <div className="flex justify-center py-8"><div className="h-5 w-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>;

  const missingTypes = TICKET_TYPES.filter(t => !workflows.find(w => w.ticket_type === t));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Workflow Templates</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Define the steps for each ticket type. The active workflow is applied when a ticket is created.</p>
        </div>
        {missingTypes.length > 0 && (
          <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1" onClick={createDefaults}>
            <Plus className="h-4 w-4" /> Create Default Workflows
          </Button>
        )}
      </div>

      {missingTypes.length > 0 && (
        <div className="bg-muted/50 rounded-xl p-3 space-y-2">
          <p className="text-xs text-muted-foreground font-medium">Missing workflows — click button above to create defaults, or add individually:</p>
          <div className="flex flex-wrap gap-2">
            {missingTypes.map(t => (
              <Button key={t} size="sm" variant="outline" className="h-7 text-xs" onClick={() => createNew(t)}>
                <Plus className="h-3 w-3 mr-1" /> {t}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {TICKET_TYPES.map(type => {
          const typeWorkflows = workflows.filter(w => w.ticket_type === type);
          if (typeWorkflows.length === 0) return null;
          return typeWorkflows.map(workflow => (
            <div key={workflow.id} className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="flex items-center gap-3 p-3 cursor-pointer hover:bg-muted/30"
                onClick={() => setExpanded(expanded === workflow.id ? null : workflow.id)}>
                {expanded === workflow.id ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-foreground">{workflow.name}</span>
                    <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{type}</span>
                    <span className={`px-2 py-0.5 rounded text-xs ${workflow.is_active ? "bg-green-500/20 text-green-600" : "bg-muted text-muted-foreground"}`}>
                      {workflow.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{(workflow.steps || []).length} steps</p>
                </div>
                <div className="flex gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => toggleActive(workflow)}>
                    {workflow.is_active ? "Deactivate" : "Activate"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive" onClick={() => deleteWorkflow(workflow.id)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {expanded === workflow.id && (
                <div className="border-t border-border p-3 bg-muted/20 space-y-2">
                  <DragDropContext onDragEnd={({ source, destination }) => {
                    if (!destination || source.index === destination.index) return;
                    reorderSteps(workflow, source.index, destination.index);
                  }}>
                    <Droppable droppableId={`steps-${workflow.id}`}>
                      {(provided) => (
                        <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2">
                          {(workflow.steps || []).map((step, idx) => (
                            <Draggable key={`${workflow.id}-${idx}`} draggableId={`${workflow.id}-${idx}`} index={idx}>
                              {(provided, snapshot) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.draggableProps}
                                  className={`flex items-center gap-2 bg-card rounded-lg px-3 py-2 border border-border ${snapshot.isDragging ? "shadow-lg opacity-90" : ""}`}
                                >
                                  <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex-shrink-0">
                                    <GripVertical className="h-4 w-4" />
                                  </div>
                                  <span className="h-5 w-5 rounded-full bg-blue-500/20 text-blue-600 text-xs flex items-center justify-center flex-shrink-0 font-medium">{idx + 1}</span>
                                  {editingStep === `${workflow.id}-${idx}` ? (
                                    <>
                                      <Input value={editValue} onChange={e => setEditValue(e.target.value)} className="h-7 text-xs flex-1" autoFocus
                                        onKeyDown={e => { if (e.key === "Enter") saveStepEdit(workflow, idx); if (e.key === "Escape") setEditingStep(null); }} />
                                      <button onClick={() => saveStepEdit(workflow, idx)} className="text-green-500 hover:text-green-600"><Check className="h-3.5 w-3.5" /></button>
                                      <button onClick={() => setEditingStep(null)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                                    </>
                                  ) : (
                                    <>
                                      <span className="text-sm flex-1 text-foreground">{step.name}</span>
                                      {step.internal_only && (
                                        <span className="flex items-center gap-1 text-xs text-amber-600 bg-amber-500/10 border border-amber-500/20 rounded px-1.5 py-0.5 flex-shrink-0">
                                          <BellOff className="h-3 w-3" /> Internal
                                        </span>
                                      )}
                                      <button
                                        title={step.internal_only ? "Internal only — click to enable client notifications" : "Notifies client — click to make internal only"}
                                        onClick={() => toggleInternalOnly(workflow, idx)}
                                        className={`flex-shrink-0 transition-colors ${step.internal_only ? "text-amber-500 hover:text-amber-400" : "text-muted-foreground hover:text-amber-500"}`}>
                                        <BellOff className="h-3.5 w-3.5" />
                                      </button>
                                      <button onClick={() => { setEditingStep(`${workflow.id}-${idx}`); setEditValue(step.name); }} className="text-muted-foreground hover:text-foreground">
                                        <Edit2 className="h-3.5 w-3.5" />
                                      </button>
                                      <button onClick={() => removeStep(workflow, idx)} className="text-muted-foreground hover:text-red-500">
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </Draggable>
                          ))}
                          {provided.placeholder}
                        </div>
                      )}
                    </Droppable>
                  </DragDropContext>

                  <div className="flex gap-2 mt-2">
                    <input
                      value={newStep[workflow.id] || ""}
                      onChange={e => setNewStep(n => ({ ...n, [workflow.id]: e.target.value }))}
                      onKeyDown={e => e.key === "Enter" && addStep(workflow)}
                      placeholder="New step name..."
                      className="flex-1 rounded-lg border border-input bg-background text-sm px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                    <Button size="sm" variant="outline" className="gap-1 h-8" onClick={() => addStep(workflow)}>
                      <Plus className="h-3.5 w-3.5" /> Add Step
                    </Button>
                  </div>
                </div>
              )}

            </div>
          ));
        })}
      </div>
    </div>
  );
}