import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor, companyLine } from '../../shared/company.ts';
import { companyFrom } from '../../shared/company.ts';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const co = await companyFor(base44);
  const user = await base44.auth.me();
  if (user?.role !== 'admin') {
    return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
  }

  const apiKey = Deno.env.get('WEBROOT_API_KEY');
  const apiEndpoint = Deno.env.get('WEBROOT_API_ENDPOINT');
  const resendKey = Deno.env.get('RESEND_API_KEY');

  if (!apiKey || !apiEndpoint) {
    return Response.json({ error: 'Webroot API not configured' }, { status: 500 });
  }

  try {
    // Get all active clients
    const clients = await base44.asServiceRole.entities.Client.filter({ status: 'Active' });
    const results = [];

    for (const client of clients) {
      if (!client.email) continue;

      // Fetch security data from Webroot
      const dataRes = await fetch(`${apiEndpoint}threats`, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
      });

      if (!dataRes.ok) continue;

      const threats = await dataRes.json();
      const securityScore = Math.max(0, 100 - (threats?.count || 0) * 5);

      const reportDate = new Date().toLocaleDateString('en-GB');
      const htmlBody = `
<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; color: #333; }
    .header { background: #003366; color: white; padding: 20px; text-align: center; }
    .score-box { display: inline-block; background: ${securityScore >= 80 ? '#d1fae5' : securityScore >= 60 ? '#fef3c7' : '#fee2e2'}; padding: 20px; border-radius: 8px; margin: 20px 0; }
    .score-number { font-size: 48px; font-weight: bold; color: ${securityScore >= 80 ? '#065f46' : securityScore >= 60 ? '#92400e' : '#991b1b'}; }
    .metric { display: inline-block; width: 22%; margin: 10px 1%; padding: 15px; background: #f3f4f6; border-radius: 8px; text-align: center; }
    .metric-value { font-size: 24px; font-weight: bold; }
    .critical { color: #dc2626; }
    .high { color: #f97316; }
    .recommendation { background: #fef08a; padding: 15px; border-left: 4px solid #ca8a04; margin: 20px 0; }
    .footer { text-align: center; color: #666; font-size: 12px; margin-top: 30px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>Internet Security & Vulnerability Report</h1>
    <p>${reportDate}</p>
  </div>
  
  <div style="padding: 20px; max-width: 600px; margin: 0 auto;">
    <p>Dear ${client.company_name},</p>
    
    <div class="score-box">
      <div class="score-number">${securityScore}</div>
      <div>Security Score / 100</div>
    </div>
    
    <h3>Threat Summary</h3>
    <div style="text-align: center;">
      <div class="metric">
        <div class="metric-value">${threats?.count || 0}</div>
        <div>Total Threats</div>
      </div>
      <div class="metric">
        <div class="metric-value critical">${threats?.data?.filter((t: any) => t.severity === 'critical')?.length || 0}</div>
        <div>Critical</div>
      </div>
      <div class="metric">
        <div class="metric-value high">${threats?.data?.filter((t: any) => t.severity === 'high')?.length || 0}</div>
        <div>High Priority</div>
      </div>
      <div class="metric">
        <div class="metric-value">${threats?.pending_patches || 0}</div>
        <div>Patches Required</div>
      </div>
    </div>
    
    <div class="recommendation">
      <strong>Recommendation:</strong>
      ${securityScore >= 80 ? 'Your security posture is good. Continue with regular scanning and patching.' :
        securityScore >= 60 ? 'Your systems need attention. We recommend scheduling a security review.' :
        'Your systems require urgent action. Critical threats detected - immediate remediation needed.'}
    </div>
    
    <p>Please contact our support team to discuss these findings and remediation steps.</p>
    
    <p>Best regards,<br><strong>${co.company_trading_name}</strong></p>
  </div>
  
  <div class="footer">
    <p>This is an automated security report. For support, contact your account manager.</p>
  </div>
</body>
</html>
      `;

      // Send via Resend or SendEmail integration
      if (resendKey) {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: companyFrom(co),
            to: client.email,
            subject: `Security Report - ${client.company_name} - ${reportDate}`,
            html: htmlBody,
          }),
        });
      } else {
        await base44.integrations.Core.SendEmail({
          to: client.email,
          subject: `Security Report - ${client.company_name} - ${reportDate}`,
          body: htmlBody,
        });
      }

      results.push({ client: client.company_name, status: 'sent' });
    }

    return Response.json({ success: true, sent: results.length, results });
  } catch (error) {
    console.error('[sendWbrootReports] Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});