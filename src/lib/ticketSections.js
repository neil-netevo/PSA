import {
  Clock, Bell, FileText, Package, CheckCircle2, Monitor,
  ClipboardList, MessageSquare, Zap, Paperclip, Lock, ShieldAlert,
  ShoppingCart, Calendar, Link2,
} from "lucide-react";

export const TICKET_SECTION_DEFINITIONS = [
  { id: "ticket_timer", title: "Time Tracker", description: "Track time spent working on the ticket", icon: Clock, color: "text-teal-500", defaultOpen: false },
  { id: "ticket_linked", title: "Linked Tickets", description: "Link related tickets and raise groups to an incident", icon: Link2, color: "text-cyan-500", defaultOpen: false },
  { id: "ticket_reminders", title: "Reminders", description: "Set follow-up reminders and alerts", icon: Bell, color: "text-yellow-500", defaultOpen: false },
  { id: "ticket_purchase", title: "Purchase from Customer", description: "Record item purchased from client, refurbish costs, and resale details", icon: ShoppingCart, color: "text-amber-500", defaultOpen: false },
  { id: "ticket_quote", title: "Quote", description: "Create and link quotes, order parts, raise invoices from approved quotes", icon: FileText, color: "text-blue-500", defaultOpen: false },
  { id: "ticket_parts", title: "Parts & Services", description: "Add parts, services, and third-party repairs", icon: Package, color: "text-orange-500", defaultOpen: false },
  { id: "ticket_supplier_orders", title: "Supplier Parts Orders", description: "Manage supplier purchase orders linked to invoices", icon: Package, color: "text-orange-600", defaultOpen: false },
  { id: "ticket_build_test", title: "Build & Test", description: "Track build phases and testing checklist", icon: CheckCircle2, color: "text-purple-500", defaultOpen: false },
  { id: "ticket_accessories", title: "Items Left with Asset", description: "Record accessories/items left with the device", icon: Monitor, color: "text-blue-500", defaultOpen: false },
  { id: "ticket_intake", title: "Customer Intake Form", description: "Digital intake form with customer signature", icon: ClipboardList, color: "text-green-600", defaultOpen: false },
  { id: "ticket_comms", title: "Communications & Notes", description: "SMS, email, public and private notes", icon: MessageSquare, color: "text-green-500", defaultOpen: false },
  { id: "ticket_ai", title: "AI Recommendations", description: "Resolution plan from the ticket, its notes and attached logs", icon: Zap, color: "text-purple-500", defaultOpen: false },
  { id: "ticket_attachments", title: "Attachments", description: "File attachments and photos", icon: Paperclip, color: "text-purple-500", defaultOpen: false },
  { id: "ticket_vault", title: "Vault", description: "Secure credential storage for this client/ticket", icon: Lock, color: "text-amber-600", defaultOpen: false },
  { id: "ticket_nis2", title: "NIS2 Reporting", description: "NIS2 Article 23 incident reporting deadlines and tracking", icon: ShieldAlert, color: "text-red-500", defaultOpen: false },
  { id: "ticket_appointments", title: "Appointments", description: "Schedule and manage site visits and remote sessions", icon: Calendar, color: "text-indigo-500", defaultOpen: false },
];

export const ALL_SECTION_IDS = TICKET_SECTION_DEFINITIONS.map(s => s.id);

export const SECTION_CONFIG_MAP = Object.fromEntries(
  TICKET_SECTION_DEFINITIONS.map(s => [s.id, s])
);

export const DEFAULT_SECTION_ORDER = ALL_SECTION_IDS;