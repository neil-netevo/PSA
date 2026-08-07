import { useState } from "react";
import { X, Copy, Check, Info } from "lucide-react";
import { Button } from "@/components/ui/button";

const VARIABLE_GROUPS = [
  {
    title: "Client Variables",
    icon: "👤",
    color: "text-blue-600",
    variables: [
      { name: "client_name", desc: "Client company name" },
      { name: "client_first_name", desc: "Contact first name" },
      { name: "client_last_name", desc: "Contact last name" },
      { name: "contact_name", desc: "Linked contact full name" },
      { name: "client_phone", desc: "Business phone number" },
      { name: "client_email", desc: "Email address" },
      { name: "company_name", desc: "Company name (alias)" },
    ],
  },
  {
    title: "Ticket Variables",
    icon: "🎫",
    color: "text-teal-600",
    variables: [
      { name: "ticket_number", desc: "Ticket reference number" },
      { name: "ticket_ref", desc: "#number - title" },
      { name: "ticket_title", desc: "Ticket title/subject" },
      { name: "ticket_status", desc: "Current workflow status" },
      { name: "ticket_priority", desc: "Priority (Critical/High/Normal/Low)" },
      { name: "ticket_description", desc: "Full ticket description" },
      { name: "due_date", desc: "Due date (formatted)" },
      { name: "assigned_to", desc: "Assigned technician name" },
      { name: "ticket_url", desc: "Full URL to the ticket" },
    ],
  },
  {
    title: "Asset Variables",
    icon: "💻",
    color: "text-purple-600",
    variables: [
      { name: "asset_name", desc: "Asset/device name" },
      { name: "asset_type", desc: "Asset type (Laptop, Desktop…)" },
      { name: "asset_model", desc: "Asset model" },
      { name: "asset_serial", desc: "Serial number" },
    ],
  },
  {
    title: "Invoice Variables",
    icon: "📄",
    color: "text-green-600",
    variables: [
      { name: "invoice_number", desc: "Invoice reference number" },
      { name: "invoice_total", desc: "Invoice total (£ formatted)" },
      { name: "invoice_due_date", desc: "Invoice due date" },
      { name: "amount_outstanding", desc: "Outstanding balance (£)" },
      { name: "invoice_list", desc: "Plain-text list of invoices (reminders)" },
      { name: "invoice_list_html", desc: "HTML table of invoices (email reminders)" },
      { name: "days_overdue", desc: "Days past due date (reminders)" },
    ],
  },
  {
    title: "Company Variables",
    icon: "🏢",
    color: "text-orange-600",
    variables: [
      { name: "company_name", desc: "Your company name (from Settings)" },
    ],
  },
];

export default function VariableHelpModal({ onClose }) {
  const [copied, setCopied] = useState(null);

  const copyVar = (name) => {
    navigator.clipboard.writeText(`{{${name}}}`);
    setCopied(name);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl shadow-xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <Info className="h-4 w-4 text-primary" /> Template Variables
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Use these in workflow step messages, SMS templates, and email templates. Click any variable to copy it.
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {VARIABLE_GROUPS.map((group) => (
            <div key={group.title}>
              <h3 className={`text-xs font-semibold mb-2 flex items-center gap-1.5 ${group.color}`}>
                <span>{group.icon}</span> {group.title}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {group.variables.map((v) => (
                  <button
                    key={v.name}
                    onClick={() => copyVar(v.name)}
                    className="flex items-center gap-2 text-left rounded-lg border border-border bg-background px-2.5 py-2 hover:bg-muted transition-colors group"
                    title={`Copy {{${v.name}}}`}
                  >
                    <code className="text-xs font-mono text-primary flex-shrink-0">
                      {`{{${v.name}}}`}
                    </code>
                    <span className="text-xs text-muted-foreground flex-1 truncate">{v.desc}</span>
                    {copied === v.name ? (
                      <Check className="h-3.5 w-3.5 text-green-500 flex-shrink-0" />
                    ) : (
                      <Copy className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
            <p className="text-xs text-foreground">
              <strong className="text-blue-600 dark:text-blue-400">Tip:</strong> Variables are replaced automatically when a message is sent. Unpopulated variables (e.g. no linked asset) are left blank. Use the <em>Refresh</em> button in the ticket composer to re-populate after editing.
            </p>
          </div>
        </div>

        <div className="p-4 border-t border-border flex justify-end">
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  );
}