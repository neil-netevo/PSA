import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { AlertCircle, Shield, Download, Mail, Loader2, RefreshCw, Bug, Activity, Wifi, WifiOff, AlertTriangle } from "lucide-react";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { useCompany } from "@/lib/company";

export default function ThreatdownSecurityReport({ clients = [] }) {
  const co = useCompany();
  const [selectedClientObj, setSelectedClientObj] = useState(null);
  const [selectedClient, setSelectedClient] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [mbClients, setMbclients] = useState([]);
  const [syncingClients, setSyncingClients] = useState(false);

  useEffect(() => {
    base44.entities.MalwarebytesClient.list("-last_synced", 500).then(setMbclients).catch(() => {});
  }, []);

  const generateReport = async (clientId) => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke('malwarebytesSecurityReport', {
        action: 'generateReport',
        client_id: clientId,
      });
      setReport(res.data);
      setSelectedClient(clientId);
    } catch (error) {
      console.error('Report generation failed:', error);
    }
    setLoading(false);
  };

  const sendReportEmail = async () => {
    if (!report) return;
    setSendingEmail(true);
    try {
      const client = clients.find(c => c.id === selectedClient);
      const emailBody = `
Dear ${client?.company_name},

Please find your Malwarebytes Threatdown Security Report for ${report.report_date}.

Security Score: ${report.security_score}/100
Total Endpoints: ${report.total_endpoints}
Total Threats Detected: ${report.total_threats}
Active Threats: ${report.active_threats}
Critical Issues: ${report.critical}
High Priority: ${report.high}

Recommendation: ${report.recommendation}

For full details, please contact our support team.

Best regards,
${co.company_trading_name}
      `;

      await base44.integrations.Core.SendEmail({
        to: client?.email || '',
        subject: `Threatdown Security Report - ${client?.company_name} - ${report.report_date}`,
        body: emailBody,
      });

      alert('Report emailed successfully');
    } catch (error) {
      console.error('Email send failed:', error);
    }
    setSendingEmail(false);
  };

  const runSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await base44.functions.invoke('malwarebytesSync', { action: 'sync' });
      setSyncResult(res.data);
      // Refresh managed clients list
      const updated = await base44.entities.MalwarebytesClient.list("-last_synced", 500);
      setMbclients(updated);
    } catch (error) {
      console.error('Sync failed:', error);
      setSyncResult({ error: error.message });
    }
    setSyncing(false);
  };

  const totalEndpoints = mbClients.reduce((s, c) => s + (c.endpoints_count || 0), 0);
  const totalThreats = mbClients.reduce((s, c) => s + (c.active_threats || 0), 0);
  const totalBlocked = mbClients.reduce((s, c) => s + (c.threats_last_30_days || 0), 0);

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2"><Bug className="h-5 w-5 text-blue-600" /> Malwarebytes Threatdown</h2>
          <p className="text-sm text-muted-foreground">Manage clients, sync endpoints, and generate security reports</p>
        </div>
        <Button onClick={runSync} disabled={syncing} className="gap-2 bg-blue-600 hover:bg-blue-700">
          {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {syncing ? "Syncing..." : "Sync Now"}
        </Button>
      </div>

      {/* Sync Result */}
      {syncResult && !syncResult.error && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-sm">
          <p className="font-semibold text-green-800">Sync Complete</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2">
            <div><span className="text-muted-foreground">Endpoints:</span> <span className="font-bold">{syncResult.total_endpoints}</span></div>
            <div><span className="text-muted-foreground">Detections:</span> <span className="font-bold">{syncResult.total_detections}</span></div>
            <div><span className="text-muted-foreground">Active Threats:</span> <span className="font-bold text-red-600">{syncResult.active_threats}</span></div>
            <div><span className="text-muted-foreground">Clients:</span> <span className="font-bold">{syncResult.clients_synced}</span></div>
          </div>
          {syncResult.active_threats > 0 && (
            <p className="mt-2 text-red-600 font-medium flex items-center gap-1">
              <AlertTriangle className="h-4 w-4" /> {syncResult.active_threats} active threat(s) detected — tickets created automatically.
            </p>
          )}
        </div>
      )}
      {syncResult?.error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">
          <p className="font-semibold">Sync Failed</p>
          <p className="mt-1">{syncResult.error}</p>
        </div>
      )}

      {/* Summary Cards */}
      {mbClients.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center">
            <Shield className="h-4 w-4 text-blue-600 mx-auto mb-1" />
            <p className="text-2xl font-bold text-blue-600">{mbClients.length}</p>
            <p className="text-xs text-muted-foreground">Managed Clients</p>
          </div>
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-center">
            <Activity className="h-4 w-4 text-purple-600 mx-auto mb-1" />
            <p className="text-2xl font-bold text-purple-600">{totalEndpoints}</p>
            <p className="text-xs text-muted-foreground">Total Endpoints</p>
          </div>
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-center">
            <Shield className="h-4 w-4 text-green-600 mx-auto mb-1" />
            <p className="text-2xl font-bold text-green-600">{totalBlocked}</p>
            <p className="text-xs text-muted-foreground">Threats Blocked (30d)</p>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-center">
            <AlertTriangle className="h-4 w-4 text-red-600 mx-auto mb-1" />
            <p className="text-2xl font-bold text-red-600">{totalThreats}</p>
            <p className="text-xs text-muted-foreground">Active Threats</p>
          </div>
        </div>
      )}

      {/* Managed Clients List */}
      {mbClients.length > 0 && (
        <div className="border border-border rounded-lg overflow-hidden">
          <div className="bg-muted/50 px-4 py-2 border-b border-border">
            <h3 className="text-sm font-semibold">Threatdown Managed Clients ({mbClients.length})</h3>
          </div>
          <div className="divide-y divide-border max-h-64 overflow-y-auto">
            {mbClients.map(mc => {
              const client = clients.find(c => c.id === mc.client_id);
              return (
                <div key={mc.id} className="px-4 py-2.5 flex items-center justify-between hover:bg-muted/30">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{client?.company_name || "Unknown Client"}</p>
                    <p className="text-xs text-muted-foreground">{mc.malwarebytes_site_name || "—"} · {mc.security_provider}</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="flex items-center gap-1 text-green-600"><Wifi className="h-3 w-3" />{mc.endpoints_online || 0}</span>
                    <span className="flex items-center gap-1 text-slate-500"><WifiOff className="h-3 w-3" />{mc.endpoints_offline || 0}</span>
                    <span className={`font-medium ${mc.active_threats > 0 ? "text-red-600" : "text-muted-foreground"}`}>
                      {mc.active_threats || 0} active
                    </span>
                    <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setSelectedClientObj(client); setSelectedClient(mc.client_id); generateReport(mc.client_id); }}>
                      Report
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Report Generator */}
      <div className="space-y-4 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">Generate Security Report</h3>
        <div className="space-y-2">
          <label className="text-sm font-medium">Select Client</label>
          <ClientSearchPicker
            selectedClient={selectedClientObj}
            onSelect={(c) => { setSelectedClientObj(c); setSelectedClient(c?.id || null); setReport(null); }}
          />
        </div>

        {selectedClient && (
          <Button
            onClick={() => generateReport(selectedClient)}
            disabled={loading}
            className="gap-2 bg-blue-600 hover:bg-blue-700"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
            {loading ? 'Generating...' : 'Generate Report'}
          </Button>
        )}
      </div>

      {/* Report Display */}
      {report && (
        <div className="border border-border rounded-lg p-6 bg-card space-y-4">
          <div className="flex items-start justify-between pb-4 border-b border-border">
            <div>
              <h3 className="font-bold text-lg">{report.client_name}</h3>
              <p className="text-xs text-muted-foreground">Provider: {report.provider} · Report Date: {report.report_date}</p>
              <p className="text-xs text-muted-foreground">Period: {report.period_label}</p>
            </div>
            {report.security_score !== null && (
              <div className={`text-right px-4 py-2 rounded-lg ${
                report.security_score >= 80 ? 'bg-green-100 text-green-700' :
                report.security_score >= 60 ? 'bg-amber-100 text-amber-700' :
                'bg-red-100 text-red-700'
              }`}>
                <p className="text-2xl font-bold">{report.security_score}</p>
                <p className="text-xs">Security Score</p>
              </div>
            )}
          </div>

          {!report.no_endpoints_found && (
            <>
              {/* Endpoint Summary */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-muted p-3 rounded-lg text-center">
                  <p className="text-xs text-muted-foreground">Total Endpoints</p>
                  <p className="text-2xl font-bold">{report.total_endpoints}</p>
                </div>
                <div className="bg-green-50 p-3 rounded-lg text-center">
                  <p className="text-xs text-green-700">Online</p>
                  <p className="text-2xl font-bold text-green-700">{report.online_endpoints}</p>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg text-center">
                  <p className="text-xs text-slate-600">Offline</p>
                  <p className="text-2xl font-bold text-slate-600">{report.offline_endpoints}</p>
                </div>
              </div>

              {/* Threat Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="bg-muted p-3 rounded-lg">
                  <p className="text-xs text-muted-foreground">Total Threats</p>
                  <p className="text-2xl font-bold">{report.total_threats}</p>
                </div>
                <div className="bg-red-100/50 p-3 rounded-lg">
                  <p className="text-xs text-red-700">Critical</p>
                  <p className="text-2xl font-bold text-red-700">{report.critical}</p>
                </div>
                <div className="bg-orange-100/50 p-3 rounded-lg">
                  <p className="text-xs text-orange-700">High</p>
                  <p className="text-2xl font-bold text-orange-700">{report.high}</p>
                </div>
                <div className="bg-amber-100/50 p-3 rounded-lg">
                  <p className="text-xs text-amber-700">Medium</p>
                  <p className="text-2xl font-bold text-amber-700">{report.medium}</p>
                </div>
                <div className="bg-red-100/50 p-3 rounded-lg">
                  <p className="text-xs text-red-700">Active Threats</p>
                  <p className="text-2xl font-bold text-red-700">{report.active_threats}</p>
                </div>
              </div>
            </>
          )}

          {/* Recommendation */}
          <div className={`flex items-start gap-3 p-4 rounded-lg ${
            report.active_threats > 0 ? 'bg-red-50 border border-red-200' :
            report.no_endpoints_found ? 'bg-muted border border-border' :
            'bg-amber-50 border border-amber-200'
          }`}>
            <AlertCircle className={`h-5 w-5 flex-shrink-0 mt-0.5 ${
              report.active_threats > 0 ? 'text-red-600' : 'text-amber-600'
            }`} />
            <div>
              <p className="font-semibold text-sm">{report.recommendation}</p>
              {!report.no_endpoints_found && (
                <p className="text-xs text-muted-foreground mt-1">Regular security scanning and monitoring is essential to maintain a strong security posture.</p>
              )}
            </div>
          </div>

          {/* Actions */}
          {!report.no_endpoints_found && (
            <div className="flex gap-2 pt-4 border-t border-border">
              <Button onClick={sendReportEmail} disabled={sendingEmail} variant="outline" className="gap-2 flex-1">
                {sendingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                {sendingEmail ? 'Sending...' : 'Email to Client'}
              </Button>
              <Button variant="outline" className="gap-2">
                <Download className="h-4 w-4" /> Download PDF
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}