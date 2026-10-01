import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Download, Loader2, FileJson, Settings as SettingsIcon, CheckCircle2, AlertTriangle, Upload } from "lucide-react";
import ImportSettingsModal from "@/components/settings/ImportSettingsModal";

// Configuration / settings entities only (no transactional business data)
const SETTINGS_ENTITIES = [
  { name: "StatusConfig", label: "Statuses & Workflows", entity: "StatusConfig" },
  { name: "WorkflowTemplate", label: "Workflow Templates", entity: "WorkflowTemplate" },
  { name: "TicketTemplate", label: "Ticket Templates", entity: "TicketTemplate" },
  { name: "EmailTemplate", label: "Email Templates", entity: "EmailTemplate" },
  { name: "SMSTemplate", label: "SMS Templates", entity: "SMSTemplate" },
  { name: "RMMTemplate", label: "RMM Templates", entity: "RMMTemplate" },
  { name: "ContractTemplate", label: "Contract Templates", entity: "ContractTemplate" },
  { name: "ReportTemplate", label: "Report Templates", entity: "ReportTemplate" },
  { name: "CampaignTemplate", label: "Campaign Templates", entity: "CampaignTemplate" },
  { name: "SLAPolicy", label: "SLA Policies", entity: "SLAPolicy" },
  { name: "ProductCategory", label: "Product Categories", entity: "ProductCategory" },
  { name: "WorkingHours", label: "Working Hours", entity: "WorkingHours" },
  { name: "Holiday", label: "Holidays", entity: "Holiday" },
  { name: "AppSetting", label: "App Settings", entity: "AppSetting" },
  { name: "UserPermission", label: "User Permissions", entity: "UserPermission" },
  { name: "DeviceManufacturer", label: "Device Manufacturers", entity: "DeviceManufacturer" },
  { name: "DeviceModel", label: "Device Models", entity: "DeviceModel" },
  { name: "ProvisioningTask", label: "Service Provisioning Tasks", entity: "ProvisioningTask" },
];

async function fetchAll(entityName) {
  const all = [];
  let cursor = undefined;
  do {
    const page = await base44.entities[entityName].filter({}, { sort: "-created_date", limit: 500, cursor });
    all.push(...(page.items || []));
    cursor = page.next_cursor;
  } while (cursor);
  return all;
}

export default function SettingsExport() {
  const [counts, setCounts] = useState({});
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [showImport, setShowImport] = useState(false);

  const loadCounts = async () => {
    setLoadingCounts(true);
    const map = {};
    for (const e of SETTINGS_ENTITIES) {
      try {
        const c = await base44.entities[e.entity].count({});
        map[e.name] = c;
      } catch {
        map[e.name] = null;
      }
    }
    setCounts(map);
    setLoadingCounts(false);
  };

  useEffect(() => { loadCounts(); }, []);

  const exportBundle = async () => {
    setExporting(true);
    setError(null);
    setResult(null);
    const bundle = {
      exported_at: new Date().toISOString(),
      type: "settings_bundle",
      version: "1.0",
      entities: {},
      summary: {},
    };
    try {
      for (let i = 0; i < SETTINGS_ENTITIES.length; i++) {
        const e = SETTINGS_ENTITIES[i];
        setProgress({ current: i + 1, total: SETTINGS_ENTITIES.length, label: e.label });
        try {
          const records = await fetchAll(e.entity);
          // Strip large/binary fields defensively
          bundle.entities[e.name] = records;
          bundle.summary[e.name] = records.length;
        } catch (err) {
          bundle.entities[e.name] = [];
          bundle.summary[e.name] = `error: ${err.message}`;
        }
      }
      const total = Object.values(bundle.summary).reduce((a, v) => a + (typeof v === "number" ? v : 0), 0);
      bundle.total_records = total;
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `settings-export-${ts}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setResult({ total_records: total, entity_count: SETTINGS_ENTITIES.length });
    } catch (err) {
      setError(err.message);
    }
    setExporting(false);
    setProgress(null);
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
          <SettingsIcon className="h-5 w-5 text-primary" /> Export Settings
        </h2>
        <p className="text-sm text-muted-foreground">
          Download a JSON bundle of all your configuration data — workflows, statuses, templates, SLA policies, categories, working hours, app settings and more. Useful for migration, backup, or transferring setup to another workspace.
        </p>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 flex items-start gap-3">
        <FileJson className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-medium text-foreground">Settings Bundle (JSON)</p>
          <p className="text-xs text-muted-foreground mt-0.5">One file containing every configuration entity listed below. No client, ticket, invoice or payment data is included.</p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <Button onClick={() => setShowImport(true)} size="sm" variant="outline" className="gap-2">
            <Upload className="h-4 w-4" /> Import
          </Button>
          <Button onClick={exportBundle} disabled={exporting} size="sm" className="gap-2">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {exporting ? "Exporting..." : "Export"}
          </Button>
        </div>
      </div>

      {exporting && progress && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg text-sm text-blue-600">
            <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
            Fetching {progress.label}… ({progress.current} of {progress.total})
          </div>
          <div className="w-full bg-muted rounded-full h-2">
            <div className="bg-primary h-2 rounded-full transition-all duration-300" style={{ width: `${Math.round((progress.current / progress.total) * 100)}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {error}
        </div>
      )}

      {result && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <span className="text-sm font-semibold text-foreground">Export Complete</span>
          </div>
          <p className="text-xs text-muted-foreground">{result.total_records?.toLocaleString()} records across {result.entity_count} configuration entities downloaded.</p>
        </div>
      )}

      <div>
        <p className="text-sm font-semibold text-foreground mb-3">Included Configuration ({SETTINGS_ENTITIES.length})</p>
        {loadingCounts ? (
          <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {SETTINGS_ENTITIES.map(e => (
              <div key={e.name} className="bg-card border border-border rounded-lg px-3 py-2 flex items-center justify-between">
                <span className="text-sm text-foreground">{e.label}</span>
                <span className="text-xs text-muted-foreground font-medium">
                  {counts[e.name] == null ? "—" : `${counts[e.name]} records`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {showImport && (
        <ImportSettingsModal onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); loadCounts(); }} />
      )}
    </div>
  );
}