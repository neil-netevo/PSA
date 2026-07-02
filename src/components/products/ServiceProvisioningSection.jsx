import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Zap, Plus, X, Play, CheckCircle2, XCircle, Loader2, Server, Shield, Mail, ClipboardList, Webhook, Hand, ChevronDown, ChevronRight, Info } from "lucide-react";
import { Button } from "@/components/ui/button";

const TYPE_ICONS = {
  netlock_create_tenant: Server,
  webroot_create_site: Shield,
  send_welcome_email: Mail,
  create_crm_task: ClipboardList,
  custom_webhook: Webhook,
  manual: Hand,
};

const TYPE_COLORS = {
  netlock_create_tenant: "text-blue-600 bg-blue-50 border-blue-200",
  webroot_create_site: "text-green-600 bg-green-50 border-green-200",
  send_welcome_email: "text-purple-600 bg-purple-50 border-purple-200",
  create_crm_task: "text-orange-600 bg-orange-50 border-orange-200",
  custom_webhook: "text-cyan-600 bg-cyan-50 border-cyan-200",
  manual: "text-slate-600 bg-slate-50 border-slate-200",
};

// Run a single task
async function runTask({ task, clientId, productId, invoiceId }) {
  const res = await base44.functions.invoke("provisionService", {
    task_type: task.task_type,
    config: task.config || {},
    client_id: clientId || null,
    product_id: productId || null,
    invoice_id: invoiceId || null,
  });
  return res.data;
}

export default function ServiceProvisioningSection({ product, setProduct }) {
  const [library, setLibrary] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [runState, setRunState] = useState({}); // taskId -> { status: 'running'|'done'|'error', message }
  const [runningAll, setRunningAll] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [clientResults, setClientResults] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [showClientPicker, setShowClientPicker] = useState(false);
  const [expanded, setExpanded] = useState(true);

  const assignedTaskIds = product?.provisioning_tasks || [];

  useEffect(() => {
    base44.entities.ProvisioningTask.filter({ is_active: true }).then(setLibrary).catch(() => {});
  }, []);

  // Client search
  useEffect(() => {
    if (!clientSearch.trim() || clientSearch.length < 2) { setClientResults([]); return; }
    const t = setTimeout(async () => {
      const all = await base44.entities.Client.filter({ archived: false }, "company_name", 50).catch(() => []);
      setClientResults(all.filter(c => c.company_name?.toLowerCase().includes(clientSearch.toLowerCase())).slice(0, 10));
    }, 250);
    return () => clearTimeout(t);
  }, [clientSearch]);

  const assignedTasks = library.filter(t => assignedTaskIds.includes(t.id));
  const unassignedTasks = library.filter(t => !assignedTaskIds.includes(t.id));

  const addTask = (taskId) => {
    setProduct(p => ({ ...p, provisioning_tasks: [...(p.provisioning_tasks || []), taskId] }));
    setShowLibrary(false);
  };

  const removeTask = (taskId) => {
    setProduct(p => ({ ...p, provisioning_tasks: (p.provisioning_tasks || []).filter(id => id !== taskId) }));
  };

  const executeTask = async (task) => {
    setRunState(s => ({ ...s, [task.id]: { status: "running" } }));
    const result = await runTask({ task, clientId: selectedClient?.id, productId: product?.id }).catch(e => ({ success: false, error: e.message }));
    setRunState(s => ({
      ...s,
      [task.id]: {
        status: result?.success ? "done" : "error",
        message: result?.message || result?.error || "Unknown error",
      }
    }));
  };

  const executeAll = async () => {
    setRunningAll(true);
    for (const task of assignedTasks) {
      await executeTask(task);
    }
    setRunningAll(false);
  };

  const Icon = ({ type, className }) => {
    const I = TYPE_ICONS[type] || Zap;
    return <I className={className} />;
  };

  return (
    <div className="border-b border-border bg-background">
      {/* Header */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center gap-2 px-5 py-2 hover:bg-muted/40 transition-colors text-left"
      >
        <Zap className="h-4 w-4 flex-shrink-0 text-amber-500" />
        <h3 className="text-sm font-semibold text-foreground flex-1">Service Provisioning</h3>
        <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full mr-1">
          {assignedTasks.length} task{assignedTasks.length !== 1 ? "s" : ""}
        </span>
        {expanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-2 space-y-4">
          <p className="text-xs text-muted-foreground">
            Define automation tasks that run when this product is provisioned to a client (e.g. from an invoice).
            Go to <strong>Settings → Service Provisioning</strong> to create new task templates.
          </p>

          {/* Client context picker */}
          <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-2">
            <p className="text-xs font-semibold text-foreground">Run Against Client <span className="font-normal text-muted-foreground">(optional — select to test or manually provision)</span></p>
            {selectedClient ? (
              <div className="flex items-center justify-between bg-card border border-border rounded-lg px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-foreground">{selectedClient.company_name}</p>
                  <p className="text-xs text-muted-foreground">{selectedClient.email}</p>
                </div>
                <button onClick={() => { setSelectedClient(null); setClientSearch(""); }} className="text-muted-foreground hover:text-red-500">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <input
                  value={clientSearch}
                  onChange={e => { setClientSearch(e.target.value); setShowClientPicker(true); }}
                  onFocus={() => setShowClientPicker(true)}
                  placeholder="Search clients..."
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2"
                />
                {showClientPicker && clientResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-card border border-border rounded-xl shadow-xl max-h-48 overflow-y-auto">
                    {clientResults.map(c => (
                      <button key={c.id} onClick={() => { setSelectedClient(c); setShowClientPicker(false); setClientSearch(""); }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors">
                        <p className="font-medium text-foreground">{c.company_name}</p>
                        {c.email && <p className="text-xs text-muted-foreground">{c.email}</p>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Assigned tasks */}
          {assignedTasks.length === 0 ? (
            <div className="text-center py-6 border border-dashed border-border rounded-xl text-muted-foreground">
              <Zap className="h-6 w-6 mx-auto mb-2 opacity-30" />
              <p className="text-xs">No provisioning tasks assigned. Add tasks from the library below.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {assignedTasks.map((task, idx) => {
                const state = runState[task.id];
                const colorCls = TYPE_COLORS[task.task_type] || "text-muted-foreground bg-muted border-border";
                return (
                  <div key={task.id} className="flex items-center gap-3 p-3 rounded-xl border border-border bg-card">
                    <span className="text-xs text-muted-foreground w-5 text-right flex-shrink-0">{idx + 1}</span>
                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${colorCls}`}>
                      <Icon type={task.task_type} className="h-3.5 w-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{task.name}</p>
                      {task.description && <p className="text-xs text-muted-foreground truncate">{task.description}</p>}
                    </div>

                    {/* Status */}
                    {state?.status === "running" && <Loader2 className="h-4 w-4 animate-spin text-blue-500 flex-shrink-0" />}
                    {state?.status === "done" && (
                      <div className="flex items-center gap-1 text-green-600 flex-shrink-0" title={state.message}>
                        <CheckCircle2 className="h-4 w-4" />
                        <span className="text-xs max-w-[120px] truncate">{state.message}</span>
                      </div>
                    )}
                    {state?.status === "error" && (
                      <div className="flex items-center gap-1 text-red-500 flex-shrink-0" title={state.message}>
                        <XCircle className="h-4 w-4" />
                        <span className="text-xs max-w-[120px] truncate">{state.message}</span>
                      </div>
                    )}

                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1 flex-shrink-0"
                      disabled={state?.status === "running"}
                      onClick={() => executeTask(task)}
                    >
                      <Play className="h-3 w-3" /> Run
                    </Button>
                    <button onClick={() => removeTask(task.id)} className="text-muted-foreground hover:text-red-500 flex-shrink-0">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Run all + Add task buttons */}
          <div className="flex gap-2">
            {assignedTasks.length > 0 && (
              <Button
                size="sm"
                disabled={runningAll || assignedTasks.length === 0}
                onClick={executeAll}
                className="gap-1.5"
              >
                {runningAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                {runningAll ? "Running all..." : "Run All Tasks"}
              </Button>
            )}
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowLibrary(v => !v)}>
              <Plus className="h-3.5 w-3.5" /> Add from Library
            </Button>
          </div>

          {/* Library picker */}
          {showLibrary && (
            <div className="border border-border rounded-xl bg-card overflow-hidden">
              <div className="px-4 py-2 border-b border-border bg-muted/30 flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">Task Library</p>
                <button onClick={() => setShowLibrary(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {unassignedTasks.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                  All available tasks are already assigned, or no tasks are configured yet.
                  <br />Go to <strong>Settings → Service Provisioning</strong> to create tasks.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {unassignedTasks.map(task => {
                    const colorCls = TYPE_COLORS[task.task_type] || "text-muted-foreground bg-muted border-border";
                    return (
                      <button key={task.id} onClick={() => addTask(task.id)}
                        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors text-left">
                        <div className={`h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 border ${colorCls}`}>
                          <Icon type={task.task_type} className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground">{task.name}</p>
                          {task.description && <p className="text-xs text-muted-foreground">{task.description}</p>}
                        </div>
                        <Plus className="h-4 w-4 text-primary flex-shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}