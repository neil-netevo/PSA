export const TICKET_SECTION_DEFINITIONS = [
  { id: "ticket_timer", title: "Time Tracker", description: "Track time spent working on the ticket" },
  { id: "ticket_reminders", title: "Reminders", description: "Set follow-up reminders and alerts" },
  { id: "ticket_quote", title: "Quote", description: "Create and link quotes, order parts, raise invoices from approved quotes" },
  { id: "ticket_parts", title: "Parts & Services", description: "Add parts, services, and third-party repairs" },
  { id: "ticket_supplier_orders", title: "Supplier Parts Orders", description: "Manage supplier purchase orders linked to invoices" },
  { id: "ticket_build_test", title: "Build & Test", description: "Track build phases and testing checklist" },
  { id: "ticket_accessories", title: "Items Left with Asset", description: "Record accessories/items left with the device" },
  { id: "ticket_intake", title: "Customer Intake Form", description: "Digital intake form with customer signature" },
  { id: "ticket_comms", title: "Communications & Notes", description: "SMS, email, public and private notes" },
  { id: "ticket_ai", title: "AI Recommendations", description: "AI-powered diagnosis and resolution steps" },
  { id: "ticket_attachments", title: "Attachments", description: "File attachments and photos" },
  { id: "ticket_vault", title: "Vault", description: "Secure credential storage for this client/ticket" },
];

export const ALL_SECTION_IDS = TICKET_SECTION_DEFINITIONS.map(s => s.id);

export const DEFAULT_SECTION_ORDER = [
  "ticket_timer", "ticket_reminders", "ticket_quote", "ticket_parts",
  "ticket_supplier_orders", "ticket_build_test", "ticket_accessories",
  "ticket_intake", "ticket_comms", "ticket_ai", "ticket_attachments", "ticket_vault",
];