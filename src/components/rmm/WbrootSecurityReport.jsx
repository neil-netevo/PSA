import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { AlertCircle, TrendingUp, Shield, Download, Mail, Loader2 } from "lucide-react";

export default function WbrootSecurityReport({ clients = [] }) {
  const [selectedClient, setSelectedClient] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const generateReport = async (clientId) => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke('wbrootSecurityReport', {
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

Please find attached your Internet Security & Vulnerability Report for ${report.report_date}.

Security Score: ${report.security_score}/100
Total Threats Detected: ${report.total_threats}
Critical Issues: ${report.critical}
High Priority: ${report.high}

Recommendation: ${report.recommendation}

For full details, please contact our support team.

Best regards,
ClickIT PSA
      `;

      await base44.integrations.Core.SendEmail({
        to: client?.email || '',
        subject: `Security Report - ${client?.company_name} - ${report.report_date}`,
        body: emailBody,
      });

      alert('Report emailed successfully');
    } catch (error) {
      console.error('Email send failed:', error);
    }
    setSendingEmail(false);
  };

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      <div className="space-y-4">
        <h2 className="text-xl font-bold">Webroot Security Reports</h2>
        <p className="text-sm text-muted-foreground">Generate and send security vulnerability reports to clients</p>

        <div className="space-y-2">
          <label className="text-sm font-medium">Select Client</label>
          <select
            value={selectedClient || ""}
            onChange={(e) => setSelectedClient(e.target.value)}
            className="w-full px-3 py-2 border border-border rounded-md bg-background"
          >
            <option value="">Choose a client...</option>
            {clients.map(c => (
              <option key={c.id} value={c.id}>{c.company_name}</option>
            ))}
          </select>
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

      {report && (
        <div className="border border-border rounded-lg p-6 bg-card space-y-4">
          {/* Header */}
          <div className="flex items-start justify-between pb-4 border-b border-border">
            <div>
              <h3 className="font-bold text-lg">{report.client_name}</h3>
              <p className="text-xs text-muted-foreground">Report Date: {report.report_date}</p>
            </div>
            <div className={`text-right px-4 py-2 rounded-lg ${
              report.security_score >= 80 ? 'bg-green-100 text-green-700' :
              report.security_score >= 60 ? 'bg-amber-100 text-amber-700' :
              'bg-red-100 text-red-700'
            }`}>
              <p className="text-2xl font-bold">{report.security_score}</p>
              <p className="text-xs">Security Score</p>
            </div>
          </div>

          {/* Threat Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-muted p-3 rounded-lg">
              <p className="text-xs text-muted-foreground">Total Threats</p>
              <p className="text-2xl font-bold">{report.total_threats}</p>
            </div>
            <div className="bg-red-100/50 p-3 rounded-lg">
              <p className="text-xs text-red-700">Critical</p>
              <p className="text-2xl font-bold text-red-700">{report.critical}</p>
            </div>
            <div className="bg-amber-100/50 p-3 rounded-lg">
              <p className="text-xs text-amber-700">High</p>
              <p className="text-2xl font-bold text-amber-700">{report.high}</p>
            </div>
            <div className="bg-blue-100/50 p-3 rounded-lg">
              <p className="text-xs text-blue-700">Patches Needed</p>
              <p className="text-2xl font-bold text-blue-700">{report.patches_required}</p>
            </div>
          </div>

          {/* Recommendation */}
          <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-lg">
            <AlertCircle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm text-amber-900">{report.recommendation}</p>
              <p className="text-xs text-amber-700 mt-1">Regular security scanning and patching is essential to maintain a strong security posture.</p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-4 border-t border-border">
            <Button
              onClick={sendReportEmail}
              disabled={sendingEmail}
              variant="outline"
              className="gap-2 flex-1"
            >
              {sendingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              {sendingEmail ? 'Sending...' : 'Email to Client'}
            </Button>
            <Button variant="outline" className="gap-2">
              <Download className="h-4 w-4" />
              Download PDF
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}