import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { X, AlertCircle, Loader2, Mail, Download } from "lucide-react";

export default function ClientSecurityReportModal({ clientId, clientName, onClose }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const generateReport = async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke('wbrootSecurityReport', {
        action: 'generateReport',
        client_id: clientId,
      });
      setReport(res.data);
    } catch (error) {
      console.error('Report generation failed:', error);
      alert('Failed to generate report. Check API configuration.');
    }
    setLoading(false);
  };

  const sendReportEmail = async () => {
    if (!report) return;
    setSendingEmail(true);
    try {
      const client = await base44.entities.Client.filter({ id: clientId });
      const emailAddress = client[0]?.email;
      if (!emailAddress) {
        alert('Client has no email address');
        setSendingEmail(false);
        return;
      }

      const emailBody = `
Dear ${clientName},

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
        to: emailAddress,
        subject: `Security Report - ${clientName} - ${report.report_date}`,
        body: emailBody,
      });

      alert('Report emailed successfully');
    } catch (error) {
      console.error('Email send failed:', error);
      alert('Failed to send email');
    }
    setSendingEmail(false);
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-card rounded-xl shadow-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border sticky top-0 bg-card">
          <h2 className="font-semibold text-lg">Webroot Security Report</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {!report ? (
            <div className="text-center space-y-4">
              <p className="text-sm text-muted-foreground">
                Generate a security report for <strong>{clientName}</strong>
              </p>
              <Button
                onClick={generateReport}
                disabled={loading}
                className="gap-2 bg-blue-600 hover:bg-blue-700"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {loading ? 'Generating...' : 'Generate Report'}
              </Button>
            </div>
          ) : (
            <>
              {/* Report Header */}
              <div className="flex items-start justify-between pb-4 border-b border-border">
                <div>
                  <h3 className="font-bold text-lg">{clientName}</h3>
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

              {/* Generate Another */}
              <div className="flex justify-center pt-2">
                <Button
                  onClick={() => setReport(null)}
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                >
                  Generate Another Report
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}