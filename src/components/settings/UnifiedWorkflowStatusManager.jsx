import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, GripVertical, ChevronDown, ChevronRight, Edit2, Check, X, BellOff, Info, ListTodo, Copy, MessageSquare, Palette, AlertCircle, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { useTicketTypes } from "@/hooks/useTicketTypes";
import { LayoutGrid } from "lucide-react";
import TicketSectionConfigModal from "@/components/tickets/TicketSectionConfigModal";
import VariableHelpModal from "@/components/settings/VariableHelpModal";

const DEFAULT_STATUSES = [
  { name: "New", color: "#3b82f6", pauses_sla: false, is_closed: false },
  { name: "Assigned", color: "#8b5cf6", pauses_sla: false, is_closed: false },
  { name: "In Progress", color: "#eab308", pauses_sla: false, is_closed: false },
  { name: "Waiting on Client", color: "#f97316", pauses_sla: true, is_closed: false },
  { name: "Waiting on Parts", color: "#f97316", pauses_sla: true, is_closed: false },
  { name: "Escalated", color: "#ef4444", pauses_sla: false, is_closed: false },
  { name: "Resolved", color: "#22c55e", pauses_sla: false, is_closed: true },
  { name: "Closed", color: "#64748b", pauses_sla: false, is_closed: true },
];

// Hover tooltip for step notes
function InfoTooltip({ text }) {
  const [show, setShow] = useState(false);
  const ref = useRef(null);
  if (!text) return null;
  return (
    <div className="relative flex-shrink-0" ref={ref}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <Info className="h-3.5 w-3.5 text-primary/60 hover:text-primary cursor-default" />
      {show && (
        <div className="absolute z-50 left-1/2 -translate-x-1/2 bottom-full mb-2 w-64 bg-popover border border-border rounded-lg shadow-xl p-3 text-xs text-foreground leading-relaxed pointer-events-none">
          <p className="font-semibold text-primary mb-1 flex items-center gap-1"><Info className="h-3 w-3" /> Step Notes</p>
          {text}
          <div className="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-border" />
        </div>
      )}
    </div>
  );
}

// Inline editor for step details (notes, sub-steps, template message, status properties)
function StepDetailEditor({ step, onSave, onClose }) {
  const [notes, setNotes] = useState(step.notes || "");
  const [templateMessage, setTemplateMessage] = useState(step.template_message || "");
  const [subSteps, setSubSteps] = useState(step.sub_steps || []);
  const [newSubStep, setNewSubStep] = useState("");
  
  // Status properties
  const [color, setColor] = useState(step.color || "#3b82f6");
  const [pausesSLA, setPausesSLA] = useState(step.pauses_sla || false);
  const [isClosed, setIsClosed] = useState(step.is_closed || false);

  const addSubStep = () => {
    const name = newSubStep.trim();
    if (!name) return;
    setSubSteps(prev => [...prev, { name, notes: "" }]);
    setNewSubStep("");
  };

  const removeSubStep = (i) => setSubSteps(prev => prev.filter((_, idx) => idx !== i));

  const updateSubStepName = (i, val) => setSubSteps(prev => prev.map((s, idx) => idx === i ? { ...s, name: val } : s));
  const updateSubStepNotes = (i, val) => setSubSteps(prev => prev.map((s, idx) => idx === i ? { ...s, notes: val } : s));

  return (
    <div className="mt-2 ml-7 bg-slate-50 dark:bg-slate-800/40 border border-border rounded-lg p-3 space-y-3">
      {/* Status Properties Section */}
      <div className="border border-purple-200 dark:border-purple-800 rounded-lg p-3 bg-purple-50/50 dark:bg-purple-900/10">
        <div className="flex items-center gap-1.5 mb-2">
          <Palette className="h-3.5 w-3.5 text-purple-600" />
          <label className="text-xs font-semibold text-purple-700 dark:text-purple-400">Status Properties</label>
        </div>
        
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Color</label>
            <input type="color" value={color} onChange={e => setColor(e.target.value)}
              className="h-8 w-full rounded-md border border-input cursor-pointer" />
          </div>
          <div className="flex flex-col gap-1.5 justify-end">
            <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
              <input type="checkbox" checked={pausesSLA} onChange={e => setPausesSLA(e.target.checked)} className="rounded" />
              <span className="flex items-center gap-1"><AlertCircle className="h-3 w-3 text-amber-500" /> Pauses SLA</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
              <input type="checkbox" checked={isClosed} onChange={e => setIsClosed(e.target.checked)} className="rounded" />
              <span className="flex items-center gap-1"><Check className="h-3 w-3 text-green-500" /> Closed Status</span>
            </label>
          </div>
        </div>
      </div>

      {/* Template Message */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs font-medium text-teal-600 flex items-center gap-1">
            <MessageSquare className="h-3 w-3" /> Template Message (auto-populates when step selected)
          </label>
        </div>
        <p className="text-[10px] text-muted-foreground mb-2">Use variables like: {'{{client_name}}'}, {'{{ticket_number}}'}, {'{{asset_model}}'}, etc.</p>
        <textarea
          value={templateMessage}
          onChange={e => setTemplateMessage(e.target.value)}
          rows={4}
          placeholder="Hi {{client_first_name}}, your {{asset_type}} ({{ticket_number}}) is now {{ticket_status}}..."
          className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2.5 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring font-mono"
        />
        <details className="mt-2 text-[10px] text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground flex items-center gap-1">
            <Info className="h-3 w-3 text-blue-400" /> Available variables
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-1 bg-background border border-border rounded p-2">
            <div className="font-mono text-[10px]">{'{{client_name}}'} - Client company</div>
            <div className="font-mono text-[10px]">{'{{client_first_name}}'} - Contact first name</div>
            <div className="font-mono text-[10px]">{'{{client_last_name}}'} - Contact last name</div>
            <div className="font-mono text-[10px]">{'{{client_phone}}'} - Phone number</div>
            <div className="font-mono text-[10px]">{'{{client_email}}'} - Email address</div>
            <div className="font-mono text-[10px]">{'{{ticket_number}}'} - Ticket #</div>
            <div className="font-mono text-[10px]">{'{{ticket_title}}'} - Ticket title</div>
            <div className="font-mono text-[10px]">{'{{ticket_status}}'} - Current status</div>
            <div className="font-mono text-[10px]">{'{{ticket_priority}}'} - Priority</div>
            <div className="font-mono text-[10px]">{'{{ticket_description}}'} - Description</div>
            <div className="font-mono text-[10px]">{'{{due_date}}'} - Due date</div>
            <div className="font-mono text-[10px]">{'{{assigned_to}}'} - Assigned tech</div>
            <div className="font-mono text-[10px]">{'{{asset_name}}'} - Asset name</div>
            <div className="font-mono text-[10px]">{'{{asset_type}}'} - Asset type</div>
            <div className="font-mono text-[10px]">{'{{asset_model}}'} - Asset model</div>
            <div className="font-mono text-[10px]">{'{{asset_serial}}'} - Serial number</div>
          </div>
        </details>
      </div>

      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <BellOff className="h-3 w-3 text-amber-500" /> Internal only — not visible to clients
      </div>

      {/* Step Notes */}
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-1 block flex items-center gap-1">
          <Info className="h-3 w-3 text-blue-400" /> Step Notes (shown as info tooltip)
        </label>
        <textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={2}
          placeholder="Add internal notes for this step..."
          className="w-full rounded-md bg-background border border-input text-foreground text-xs px-2.5 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>

      {/* Sub-steps */}
      <div>
        <label className="text-xs font-medium text-muted-foreground mb-2 block flex items-center gap-1">
          <ListTodo className="h-3 w-3 text-purple-400" /> Sub-steps (internal checklist)
        </label>
        <div className="space-y-2">
          {subSteps.map((sub, i) => (
            <div key={i} className="flex gap-2 items-start">
              <div className="flex-1 space-y-1">
                <input
                  value={sub.name}
                  onChange={e => updateSubStepName(i, e.target.value)}
                  placeholder="Sub-step name..."
                  className="w-full rounded border border-input bg-background text-xs px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring text-foreground"
                />
                <input
                  value={sub.notes || ""}
                  onChange={e => updateSubStepNotes(i, e.target.value)}
                  placeholder="Notes (optional)..."
                  className="w-full rounded border border-input bg-background text-xs px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring text-muted-foreground"
                />
              </div>
              <button onClick={() => removeSubStep(i)} className="text-muted-foreground hover:text-red-500 mt-1 flex-shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-2">
          <input
            value={newSubStep}
            onChange={e => setNewSubStep(e.target.value)}
            onKeyDown={e => e.key === "Enter" && addSubStep()}
            placeholder="New sub-step..."
            className="flex-1 rounded border border-input bg-background text-xs px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-ring text-foreground"
          />
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 flex-shrink-0" onClick={addSubStep}>
            <Plus className="h-3 w-3" /> Add
          </Button>
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-1 border-t border-border">
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onClose}>Cancel</Button>
        <Button size="sm" className="h-7 text-xs bg-primary hover:bg-primary/90" onClick={() => onSave({ 
          notes, 
          template_message: templateMessage, 
          sub_steps: subSteps,
          color,
          pauses_sla: pausesSLA,
          is_closed: isClosed
        })}>
          <Check className="h-3 w-3 mr-1" /> Save
        </Button>
      </div>
    </div>
  );
}

function NewWorkflowModal({ workflows, onClose, onCreate, ticketTypes }) {
  const [mode, setMode] = useState("new"); // "new" | "clone"
  const [name, setName] = useState("");
  const [ticketType, setTicketType] = useState(ticketTypes[0] || "");
  const [cloneFrom, setCloneFrom] = useState(workflows[0]?.id || "");
  const [saving, setSaving] = useState(false);

  const handle = async () => {
    if (!name.trim()) return;
    setSaving(true);
    let steps;
    if (mode === "clone") {
      const source = workflows.find(w => w.id === cloneFrom);
      steps = (source?.steps || []).map(s => ({ ...s }));
    } else {
      steps = DEFAULT_STATUSES.map((status, i) => ({
        order: i + 1, name: status.name, color: status.color,
        pauses_sla: status.pauses_sla, is_closed: status.is_closed
      }));
    }
    const w = await base44.entities.WorkflowTemplate.create({
      name: name.trim(), ticket_type: ticketType, is_active: true, steps
    });
    setSaving(false);
    onCreate(w);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md shadow-xl">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-base font-semibold text-foreground">New Workflow</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-4 space-y-4">
          {/* Mode toggle */}
          <div className="flex gap-2">
            <button onClick={() => setMode("new")}
              className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${mode === "new" ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-muted"}`}>
              <Plus className="h-4 w-4 inline mr-1.5" />Create New
            </button>
            <button onClick={() => setMode("clone")}
              className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${mode === "clone" ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:bg-muted"}`}>
              <Copy className="h-4 w-4 inline mr-1.5" />Clone Existing
            </button>
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Workflow Name</label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Workshop Express Repair" autoFocus
              onKeyDown={e => e.key === "Enter" && handle()} />
          </div>

          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Ticket Type</label>
            <select value={ticketType} onChange={e => setTicketType(e.target.value)}
              className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
              {ticketTypes.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>

          {mode === "clone" && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Clone steps from</label>
              <select value={cloneFrom} onChange={e => setCloneFrom(e.target.value)}
                className="w-full bg-background border border-input text-foreground text-sm rounded-lg px-3 py-2">
                {workflows.map(w => <option key={w.id} value={w.id}>{w.name} ({w.ticket_type}) — {(w.steps||[]).length} steps</option>)}
              </select>
            </div>
          )}

          {mode === "new" && (
            <p className="text-xs text-muted-foreground">Will be pre-populated with the default statuses (New, Assigned, In Progress…) which you can then customise.</p>
          )}
        </div>
        <div className="p-4 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handle} disabled={saving || !name.trim()} className="bg-primary hover:bg-primary/90">
            {saving ? "Creating…" : mode === "clone" ? "Clone & Create" : "Create Workflow"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function UnifiedWorkflowStatusManager() {
  const { ticketTypes } = useTicketTypes();
  const [workflows, setWorkflows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [editingStep, setEditingStep] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [newStep, setNewStep] = useState({});
  const [expandedDetails, setExpandedDetails] = useState({}); // key: `${workflowId}-${idx}`
  const [editingWorkflowName, setEditingWorkflowName] = useState(null);
  const [workflowNameValue, setWorkflowNameValue] = useState("");
  const [showNewModal, setShowNewModal] = useState(false);
  const [sectionWorkflow, setSectionWorkflow] = useState(null);
  const [showVarHelp, setShowVarHelp] = useState(false);

  const load = () => {
    base44.entities.WorkflowTemplate.list().then(w => {
      setWorkflows(w);
      setLoading(false);
    });
  };
  useEffect(load, []);

  const createDefaults = async () => {
    for (const type of ticketTypes) {
      const exists = workflows.find(w => w.ticket_type === type);
      if (!exists) {
        await base44.entities.WorkflowTemplate.create({
          name: `${type} Workflow`,
          ticket_type: type,
          is_active: true,
          steps: DEFAULT_STATUSES.map((status, i) => ({ 
            order: i + 1, 
            name: status.name, 
            description: "",
            color: status.color,
            pauses_sla: status.pauses_sla,
            is_closed: status.is_closed
          }))
        });
      }
    }
    load();
  };

  const addStep = async (workflow) => {
    const name = newStep[workflow.id]?.trim();
    if (!name) return;
    const steps = [...(workflow.steps || []), { 
      order: (workflow.steps?.length || 0) + 1, 
      name, 
      description: "",
      color: "#3b82f6",
      pauses_sla: false,
      is_closed: false
    }];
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

  const saveStepDetails = async (workflow, idx, details) => {
    const steps = workflow.steps.map((s, i) => i === idx ? { ...s, ...details } : s);
    await base44.entities.WorkflowTemplate.update(workflow.id, { steps });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, steps } : w));
    setExpandedDetails(prev => ({ ...prev, [`${workflow.id}-${idx}`]: false }));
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

  const saveWorkflowName = async (workflow) => {
    if (!workflowNameValue.trim()) return;
    await base44.entities.WorkflowTemplate.update(workflow.id, { name: workflowNameValue.trim() });
    setWorkflows(prev => prev.map(w => w.id === workflow.id ? { ...w, name: workflowNameValue.trim() } : w));
    setEditingWorkflowName(null);
  };

  const cloneWorkflow = async (workflow) => {
    const cloned = await base44.entities.WorkflowTemplate.create({
      name: `${workflow.name} (Copy)`,
      ticket_type: workflow.ticket_type,
      description: workflow.description || "",
      is_active: false,
      steps: (workflow.steps || []).map(s => ({ ...s })),
    });
    setWorkflows(prev => [...prev, cloned]);
    setExpanded(cloned.id);
  };

  const createNew = async (type) => {
    const w = await base44.entities.WorkflowTemplate.create({
      name: `${type} Workflow`,
      ticket_type: type,
      is_active: true,
      steps: DEFAULT_STATUSES.map((status, i) => ({ 
        order: i + 1, 
        name: status.name,
        color: status.color,
        pauses_sla: status.pauses_sla,
        is_closed: status.is_closed
      }))
    });
    setWorkflows(prev => [...prev, w]);
    setExpanded(w.id);
  };

  if (loading) return <div className="flex justify-center py-8"><div className="h-5 w-5 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  const missingTypes = ticketTypes.filter(t => !workflows.find(w => w.ticket_type === t));

  return (
    <div className="space-y-4">
      {showNewModal && (
        <NewWorkflowModal
          workflows={workflows}
          ticketTypes={ticketTypes}
          onClose={() => setShowNewModal(false)}
          onCreate={(w) => { setWorkflows(prev => [...prev, w]); setExpanded(w.id); setShowNewModal(false); }}
        />
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Workflow & Status Manager</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Define workflows with custom statuses, colors, and conditions for each ticket type.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-1" onClick={() => setShowVarHelp(true)}>
            <HelpCircle className="h-4 w-4" /> Variables Help
          </Button>
          <Button size="sm" variant="outline" className="gap-1" onClick={() => setShowNewModal(true)}>
            <Plus className="h-4 w-4" /> New Workflow
          </Button>
          {missingTypes.length > 0 && (
            <Button size="sm" className="bg-primary hover:bg-primary/90 gap-1" onClick={createDefaults}>
              <Plus className="h-4 w-4" /> Create Default Workflows
            </Button>
          )}
        </div>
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
        {ticketTypes.map(type => {
          const typeWorkflows = workflows.filter(w => w.ticket_type === type);
          if (typeWorkflows.length === 0) return null;
          return typeWorkflows.map(workflow => (
            <div key={workflow.id} className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="flex items-center gap-3 p-3 cursor-pointer hover:bg-muted/30"
                onClick={() => setExpanded(expanded === workflow.id ? null : workflow.id)}>
                {expanded === workflow.id ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
                <div className="flex-1 min-w-0" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center gap-2 flex-wrap">
                    {editingWorkflowName === workflow.id ? (
                      <>
                        <input
                          value={workflowNameValue}
                          onChange={e => setWorkflowNameValue(e.target.value)}
                          onKeyDown={e => { if (e.key === "Enter") saveWorkflowName(workflow); if (e.key === "Escape") setEditingWorkflowName(null); }}
                          autoFocus
                          className="rounded border border-input bg-background text-sm px-2 py-0.5 focus:outline-none focus:ring-1 focus:ring-ring text-foreground font-medium"
                        />
                        <button onClick={() => saveWorkflowName(workflow)} className="text-green-500 hover:text-green-600"><Check className="h-3.5 w-3.5" /></button>
                        <button onClick={() => setEditingWorkflowName(null)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                      </>
                    ) : (
                      <button
                        onClick={() => { setEditingWorkflowName(workflow.id); setWorkflowNameValue(workflow.name); }}
                        className="font-medium text-sm text-foreground hover:text-primary transition-colors"
                        title="Click to rename"
                      >
                        {workflow.name}
                      </button>
                    )}
                    <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{type}</span>
                    <span className={`px-2 py-0.5 rounded text-xs ${workflow.is_active ? "bg-green-500/20 text-green-600" : "bg-muted text-muted-foreground"}`}>
                      {workflow.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {(workflow.steps || []).length} steps
                    {workflow.visible_sections?.length ? ` · ${workflow.visible_sections.length} sections` : " · all sections"}
                  </p>
                </div>
                <div className="flex gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setSectionWorkflow(workflow)} title="Choose which ticket sections appear for this workflow">
                    <LayoutGrid className="h-3.5 w-3.5" /> Sections
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => toggleActive(workflow)}>
                    {workflow.is_active ? "Deactivate" : "Activate"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground" title="Clone workflow" onClick={() => cloneWorkflow(workflow)}>
                    <Copy className="h-3.5 w-3.5" />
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
                        <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-1">
                          {(workflow.steps || []).map((step, idx) => {
                            const detailKey = `${workflow.id}-${idx}`;
                            const isDetailOpen = expandedDetails[detailKey];
                            const hasNotes = !!step.notes;
                            const hasSubSteps = step.sub_steps?.length > 0;
                            const stepColor = step.color || "#3b82f6";
                            
                            return (
                              <Draggable key={detailKey} draggableId={detailKey} index={idx}>
                                {(provided, snapshot) => (
                                  <div
                                    ref={provided.innerRef}
                                    {...provided.draggableProps}
                                    className={snapshot.isDragging ? "shadow-lg opacity-90" : ""}
                                  >
                                    {/* Main step row */}
                                    <div className={`flex items-center gap-2 bg-card rounded-lg px-3 py-2 border border-border ${isDetailOpen ? "rounded-b-none border-b-0" : ""}`}>
                                      <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex-shrink-0">
                                        <GripVertical className="h-4 w-4" />
                                      </div>
                                      
                                      {/* Color indicator */}
                                      <div className="w-4 h-4 rounded-full flex-shrink-0 border border-border" style={{ backgroundColor: stepColor }} 
                                        title={`Status color: ${stepColor}`} />
                                      
                                      <span className="h-5 w-5 rounded-full bg-primary/20 text-primary text-xs flex items-center justify-center flex-shrink-0 font-medium">{idx + 1}</span>

                                      {editingStep === detailKey ? (
                                        <>
                                          <Input value={editValue} onChange={e => setEditValue(e.target.value)} className="h-7 text-xs flex-1" autoFocus
                                            onKeyDown={e => { if (e.key === "Enter") saveStepEdit(workflow, idx); if (e.key === "Escape") setEditingStep(null); }} />
                                          <button onClick={() => saveStepEdit(workflow, idx)} className="text-green-500 hover:text-green-600"><Check className="h-3.5 w-3.5" /></button>
                                          <button onClick={() => setEditingStep(null)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                                        </>
                                      ) : (
                                        <>
                                          <span className="text-sm flex-1 text-foreground">{step.name}</span>

                                          {/* Status indicators */}
                                          {step.pauses_sla && (
                                            <span className="flex items-center gap-1 text-xs text-amber-600 bg-amber-500/20 border border-amber-500/30 rounded px-1.5 py-0.5 flex-shrink-0">
                                              <AlertCircle className="h-3 w-3" /> Pauses SLA
                                            </span>
                                          )}
                                          {step.is_closed && (
                                            <span className="flex items-center gap-1 text-xs text-green-600 bg-green-500/20 border border-green-500/30 rounded px-1.5 py-0.5 flex-shrink-0">
                                              <Check className="h-3 w-3" /> Closed
                                            </span>
                                          )}

                                          {/* Sub-steps indicator */}
                                          {hasSubSteps && (
                                            <span className="flex items-center gap-1 text-xs text-purple-600 bg-purple-500/10 border border-purple-500/20 rounded px-1.5 py-0.5 flex-shrink-0">
                                              <ListTodo className="h-3 w-3" /> {step.sub_steps.length}
                                            </span>
                                          )}

                                          {/* Info tooltip for notes */}
                                          <InfoTooltip text={step.notes} />

                                          {/* Add/edit notes & sub-steps */}
                                          <button
                                            title={hasNotes || hasSubSteps || step.color ? "Edit step details" : "Add step details"}
                                            onClick={() => setExpandedDetails(prev => ({ ...prev, [detailKey]: !isDetailOpen }))}
                                            className={`flex-shrink-0 transition-colors ${isDetailOpen || hasNotes || hasSubSteps || step.color ? "text-purple-500 hover:text-purple-400" : "text-muted-foreground hover:text-purple-500"}`}>
                                            <ListTodo className="h-3.5 w-3.5" />
                                          </button>

                                          <button onClick={() => { setEditingStep(detailKey); setEditValue(step.name); }} className="text-muted-foreground hover:text-foreground">
                                            <Edit2 className="h-3.5 w-3.5" />
                                          </button>
                                          <button onClick={() => removeStep(workflow, idx)} className="text-muted-foreground hover:text-red-500">
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </>
                                      )}
                                    </div>

                                    {/* Expanded detail editor */}
                                    {isDetailOpen && (
                                      <StepDetailEditor
                                        step={step}
                                        onSave={(details) => saveStepDetails(workflow, idx, details)}
                                        onClose={() => setExpandedDetails(prev => ({ ...prev, [detailKey]: false }))}
                                      />
                                    )}
                                  </div>
                                )}
                              </Draggable>
                            );
                          })}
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
      
      {/* Legend */}
      <div className="bg-muted/30 rounded-lg p-3 border border-border">
        <h3 className="text-xs font-semibold text-muted-foreground mb-2">Status Indicators</h3>
        <div className="flex flex-wrap gap-3 text-xs">
          <span className="flex items-center gap-1 text-amber-600"><AlertCircle className="h-3 w-3" /> Pauses SLA = Stops SLA timer when ticket is in this status</span>
          <span className="flex items-center gap-1 text-green-600"><Check className="h-3 w-3" /> Closed = Marks ticket as completed/closed</span>
          <span className="flex items-center gap-1 text-purple-600"><ListTodo className="h-3 w-3" /> Sub-steps = Internal checklist items</span>
          <span className="flex items-center gap-1"><div className="w-3 h-3 rounded-full bg-blue-500 border border-border" /> Color = Visual status indicator</span>
        </div>
      </div>

      {sectionWorkflow && (
        <TicketSectionConfigModal
          workflow={sectionWorkflow}
          onClose={() => setSectionWorkflow(null)}
          onSaved={(updated) => {
            setWorkflows(prev => prev.map(w => w.id === updated.id ? updated : w));
            setSectionWorkflow(null);
          }}
        />
      )}

      {showVarHelp && <VariableHelpModal onClose={() => setShowVarHelp(false)} />}
    </div>
  );
}