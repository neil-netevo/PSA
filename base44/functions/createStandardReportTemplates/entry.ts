import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { companyFor } from '../../shared/company.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const _co = await companyFor(base44);
    const companyInfo = [_co.company_name, _co.company_phone ? `Phone: ${_co.company_phone}` : ''].filter(Boolean).join('\n');
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const templates = [
      {
        name: "Monthly Invoices",
        description: "Standard invoice listing report",
        type: "Invoices",
        data_source: "Invoice",
        is_standard: true,
        columns: [
          { field: "invoice_number", label: "Invoice #", width: 100, visible: true },
          { field: "client_id", label: "Client", width: 150, visible: true },
          { field: "invoice_date", label: "Date", width: 100, visible: true },
          { field: "due_date", label: "Due Date", width: 100, visible: true },
          { field: "total", label: "Total", width: 100, visible: true },
          { field: "amount_paid", label: "Paid", width: 100, visible: true },
          { field: "status", label: "Status", width: 100, visible: true }
        ],
        header: {
          title: "Invoice Report",
          subtitle: "Monthly Statement",
          company_info: companyInfo
        },
        footer: {
          payment_details: "Bank: National Bank\nAccount: 12345678\nSort Code: 12-34-56\nPayment Terms: 30 Days",
          disclaimer: "This is an official report. All amounts are in GBP.",
          footer_text: "Thank you for your business"
        }
      },
      {
        name: "Contract Report",
        description: "Active contracts listing",
        type: "Contracts",
        data_source: "Contract",
        is_standard: true,
        columns: [
          { field: "contract_number", label: "Contract #", width: 120, visible: true },
          { field: "client_id", label: "Client", width: 150, visible: true },
          { field: "title", label: "Title", width: 200, visible: true },
          { field: "status", label: "Status", width: 100, visible: true },
          { field: "start_date", label: "Start", width: 100, visible: true },
          { field: "end_date", label: "End", width: 100, visible: true },
          { field: "value", label: "Value", width: 100, visible: true }
        ],
        header: {
          title: "Contract Report",
          subtitle: "Active Service Contracts",
          company_info: companyInfo
        },
        footer: {
          disclaimer: "This report contains confidential contract information.",
          footer_text: "For internal use only"
        }
      },
      {
        name: "Ticket Summary",
        description: "Ticket listing by type and status",
        type: "Tickets",
        data_source: "Ticket",
        is_standard: true,
        columns: [
          { field: "ticket_number", label: "Ticket #", width: 100, visible: true },
          { field: "title", label: "Title", width: 200, visible: true },
          { field: "ticket_type", label: "Type", width: 120, visible: true },
          { field: "status", label: "Status", width: 100, visible: true },
          { field: "priority", label: "Priority", width: 100, visible: true },
          { field: "assigned_to", label: "Assigned To", width: 120, visible: true },
          { field: "created_date", label: "Created", width: 100, visible: true }
        ],
        header: {
          title: "Ticket Report",
          subtitle: "Service Ticket Summary",
          company_info: companyInfo
        },
        footer: {
          footer_text: "Generated automatically by the ticketing system"
        }
      },
      {
        name: "Asset Inventory",
        description: "Complete asset listing with details",
        type: "Assets",
        data_source: "Asset",
        is_standard: true,
        columns: [
          { field: "asset_tag", label: "Asset Tag", width: 100, visible: true },
          { field: "name", label: "Name", width: 150, visible: true },
          { field: "asset_type", label: "Type", width: 100, visible: true },
          { field: "client_id", label: "Client", width: 150, visible: true },
          { field: "serial_number", label: "Serial", width: 120, visible: true },
          { field: "status", label: "Status", width: 100, visible: true },
          { field: "purchase_date", label: "Purchase Date", width: 100, visible: true },
          { field: "warranty_expiry", label: "Warranty Expiry", width: 120, visible: true }
        ],
        header: {
          title: "Asset Inventory Report",
          subtitle: "Complete Hardware Listing",
          company_info: companyInfo
        },
        footer: {
          disclaimer: "Asset information current as of report generation date.",
          footer_text: "Confidential - For Internal Use Only"
        }
      },
      {
        name: "Client Directory",
        description: "Client contact and status information",
        type: "Clients",
        data_source: "Client",
        is_standard: true,
        columns: [
          { field: "company_name", label: "Company", width: 180, visible: true },
          { field: "email", label: "Email", width: 150, visible: true },
          { field: "phone", label: "Phone", width: 120, visible: true },
          { field: "client_type", label: "Type", width: 120, visible: true },
          { field: "status", label: "Status", width: 100, visible: true },
          { field: "location", label: "Location", width: 120, visible: true },
          { field: "contact_name", label: "Contact", width: 150, visible: true }
        ],
        header: {
          title: "Client Directory",
          subtitle: "Current Client Listing",
          company_info: companyInfo
        },
        footer: {
          footer_text: "Client directory - confidential"
        }
      },
      {
        name: "RMM Nodes Status",
        description: "System monitoring node status report",
        type: "RMM",
        data_source: "RMMNode",
        is_standard: true,
        columns: [
          { field: "name", label: "Node Name", width: 150, visible: true },
          { field: "client_id", label: "Client", width: 150, visible: true },
          { field: "status", label: "Status", width: 100, visible: true },
          { field: "os", label: "OS", width: 100, visible: true },
          { field: "last_seen", label: "Last Seen", width: 140, visible: true },
          { field: "cpu_usage", label: "CPU %", width: 80, visible: true },
          { field: "ram_usage", label: "RAM %", width: 80, visible: true },
          { field: "disk_usage", label: "Disk %", width: 80, visible: true }
        ],
        header: {
          title: "RMM Nodes Status Report",
          subtitle: "Monitored Systems Overview",
          company_info: companyInfo
        },
        footer: {
          disclaimer: "System metrics are real-time snapshots and may vary.",
          footer_text: "For IT Operations Review"
        }
      }
    ];

    // Check which templates already exist
    const existing = await base44.asServiceRole.entities.ReportTemplate.list();
    const existingNames = new Set(existing.map(t => t.name));

    // Create only new templates
    const toCreate = templates.filter(t => !existingNames.has(t.name));
    if (toCreate.length > 0) {
      await base44.asServiceRole.entities.ReportTemplate.bulkCreate(toCreate);
    }

    return Response.json({ 
      created: toCreate.length,
      total: templates.length,
      message: `${toCreate.length} templates created, ${existingNames.size} already exist`
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});