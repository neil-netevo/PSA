import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { CheckCircle, Circle, Clock, Wrench, FlaskConical, Rocket, Plus, Trash2, ChevronDown, ChevronRight, Save, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const PHASES = [
  {
    id: "build",
    label: "Build",
    icon: Wrench,
    color: "text-orange-500",
    bg: "bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-700/30",
    activeBg: "bg-orange-500",
    defaultTasks: [
      "Unbox and inspect all components",
      "Install CPU and cooler",
      "Install RAM",
      "Install storage (SSD/HDD)",
      "Install GPU",
      "Connect all cables",
      "Cable management",
      "First POST test",
    ],
  },
  {
    id: "test",
    label: "Test",
    icon: FlaskConical,
    color: "text-blue-500",
    bg: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-700/30",
    activeBg: "bg-blue-500",
    defaultTasks: [
      "Install OS",
      "Install drivers",
      "Run stress test (CPU)",
      "Run stress test (GPU)",
      "Run memory test",
      "Check temperatures under load",
      "Test all ports and peripherals",
      "Run benchmark and document results",
    ],
  },
  {
    id: "deploy",
    label: "Deploy / Handover",
    icon: Rocket,
    color: "text-green-500",
    bg: "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-700/30",
    activeBg: "bg-green-500",
    defaultTasks: [
      "Install customer software / migrate data",
      "Configure user accounts",
      "Set up backup solution",
      "Document specs and serial numbers",
      "Clean and package",
      "Client handover / delivery",
      "Collect signature / confirmation",
    ],
  },
];

export default function BuildTestPanel({ ticket, onTicketUpdate }) {
  const [buildData, setBuildData] = useState(() => {
    return ticket.custom_fields?.build_phases || null;
  });
  const [expandedPhase, setExpandedPhase] = useState("build");
  const [saving, setSaving] = useState(false);
  const [newTask, setNewTask] = useState({});

  useEffect(() => {
    if (!ticket.custom_fields?.build_phases) {
      // Initialise with default tasks
      const initial = {};
      PHASES.forEach(p => {
        initial[p.id] = p.defaultTasks.map(t => ({ label: t, done: false }));
      });
      setBuildData(initial);
    } else {
      setBuildData(ticket.custom_fields.build_phases);
    }
  }, [ticket.id]);

  const toggleTask = (phaseId, idx) => {
    setBuildData(prev => ({
      ...prev,
      [phaseId]: prev[phaseId].map((t, i) => i === idx ? { ...t, done: !t.done } : t),
    }));
  };

  const addTask = (phaseId) => {
    const label = newTask[phaseId]?.trim();
    if (!label) return;
    setBuildData(prev => ({
      ...prev,
      [phaseId]: [...(prev[phaseId] || []), { label, done: false }],
    }));
    setNewTask(n => ({ ...n, [phaseId]: "" }));
  };

  const removeTask = (phaseId, idx) => {
    setBuildData(prev => ({
      ...prev,
      [phaseId]: prev[phaseId].filter((_, i) => i !== idx),
    }));
  };

  const save = async () => {
    setSaving(true);
    const updated = { ...(ticket.custom_fields || {}), build_phases: buildData };
    await base44.entities.Ticket.update(ticket.id, { custom_fields: updated });
    if (onTicketUpdate) onTicketUpdate({ custom_fields: updated });
    setSaving(false);
  };

  const phaseProgress = (phaseId) => {
    const tasks = buildData?.[phaseId] || [];
    if (!tasks.length) return 0;
    return Math.round((tasks.filter(t => t.done).length / tasks.length) * 100);
  };

  const overallProgress = () => {
    const all = PHASES.flatMap(p => buildData?.[p.id] || []);
    if (!all.length) return 0;
    return Math.round((all.filter(t => t.done).length / all.length) * 100);
  };

  if (!buildData) return <div className="text-xs text-muted-foreground py-2">Initialising...</div>;

  const overall = overallProgress();

  return (
    <div className="space-y-4">
      {/* Overall progress */}
      <div className="p-3 rounded-lg bg-muted/40 border border-border space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">Overall Progress</span>
          <span className="text-xs font-bold text-foreground">{overall}%</span>
        </div>
        <div className="w-full bg-muted rounded-full h-2">
          <div
            className={`h-2 rounded-full transition-all ${overall === 100 ? "bg-green-500" : "bg-blue-500"}`}
            style={{ width: `${overall}%` }}
          />
        </div>
        {overall === 100 && (
          <div className="flex items-center gap-1.5 text-xs text-green-600">
            <CheckCircle className="h-3.5 w-3.5" /> All phases complete!
          </div>
        )}
      </div>

      {/* Phase sections */}
      {PHASES.map(phase => {
        const pct = phaseProgress(phase.id);
        const tasks = buildData[phase.id] || [];
        const isOpen = expandedPhase === phase.id;
        const PhaseIcon = phase.icon;
        const allDone = tasks.length > 0 && tasks.every(t => t.done);

        return (
          <div key={phase.id} className={`border rounded-xl overflow-hidden ${allDone ? "border-green-300 dark:border-green-700/40" : "border-border"}`}>
            <button
              onClick={() => setExpandedPhase(isOpen ? null : phase.id)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${allDone ? "bg-green-50 dark:bg-green-900/20" : "bg-card hover:bg-muted/40"}`}
            >
              {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${allDone ? "bg-green-500" : "bg-muted"}`}>
                {allDone ? <CheckCircle className="h-4 w-4 text-white" /> : <PhaseIcon className={`h-4 w-4 ${phase.color}`} />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">{phase.label}</span>
                  <span className="text-xs text-muted-foreground flex-shrink-0">
                    {tasks.filter(t => t.done).length}/{tasks.length} · {pct}%
                  </span>
                </div>
                <div className="w-full bg-muted rounded-full h-1 mt-1.5">
                  <div
                    className={`h-1 rounded-full transition-all ${allDone ? "bg-green-500" : "bg-blue-500"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </button>

            {isOpen && (
              <div className="border-t border-border p-4 space-y-2 bg-card">
                {tasks.map((task, idx) => (
                  <div key={idx} className="flex items-center gap-2 group">
                    <button onClick={() => toggleTask(phase.id, idx)} className="flex-shrink-0">
                      {task.done
                        ? <CheckCircle className="h-4 w-4 text-green-500" />
                        : <Circle className="h-4 w-4 text-muted-foreground" />}
                    </button>
                    <span className={`flex-1 text-sm ${task.done ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {task.label}
                    </span>
                    <button onClick={() => removeTask(phase.id, idx)}
                      className="text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}

                {/* Add task */}
                <div className="flex gap-2 mt-3 pt-3 border-t border-border">
                  <Input
                    value={newTask[phase.id] || ""}
                    onChange={e => setNewTask(n => ({ ...n, [phase.id]: e.target.value }))}
                    onKeyDown={e => e.key === "Enter" && addTask(phase.id)}
                    placeholder="Add a task..."
                    className="h-7 text-xs"
                  />
                  <Button size="sm" variant="outline" className="h-7 text-xs gap-1 flex-shrink-0" onClick={() => addTask(phase.id)}>
                    <Plus className="h-3 w-3" /> Add
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      })}

      <div className="flex justify-end">
        <Button size="sm" onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 gap-1.5 text-xs">
          <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save Progress"}
        </Button>
      </div>
    </div>
  );
}