import {
  Bell, User, MessageSquare, Ticket, FileText, Receipt,
  Monitor, RefreshCw, CalendarDays, ScrollText, Building, ShieldCheck, Megaphone, Layers, FolderOpen, KeyRound, Target,
} from "lucide-react";

export const CLIENT_SECTION_DEFINITIONS = [
  { id: "client_sales", title: "Sales", description: "Prospect details, sales stage, Mark as won / Lost", icon: Target, color: "text-violet-600", defaultOpen: true },
  { id: "client_reminders", title: "Reminders", description: "Follow-up reminders for this client", icon: Bell, color: "text-yellow-500", defaultOpen: false },
  { id: "client_contacts", title: "Contacts", description: "Client contact persons", icon: User, color: "text-blue-500", defaultOpen: false },
  { id: "client_comms", title: "Communications", description: "Communication log", icon: MessageSquare, color: "text-cyan-500", defaultOpen: false },
  { id: "client_appointments", title: "Appointments", description: "Scheduled appointments", icon: CalendarDays, color: "text-rose-500", defaultOpen: false },
  { id: "client_tickets", title: "Tickets", description: "Support tickets", icon: Ticket, color: "text-purple-500", defaultOpen: false },
  { id: "client_invoices", title: "Invoices", description: "Client invoices", icon: FileText, color: "text-green-500", defaultOpen: false },
  { id: "client_quotes", title: "Quotes", description: "Quotes sent to client", icon: Receipt, color: "text-violet-500", defaultOpen: false },
  { id: "client_services", title: "Managed Services", description: "Service plans, setup checklist and agent installs", icon: Layers, color: "text-primary", defaultOpen: true },
  { id: "client_security", title: "Security", description: "Security score, protection, patching and vulnerabilities", icon: ShieldCheck, color: "text-emerald-600", defaultOpen: false },
  { id: "client_assets", title: "Assets", description: "Client assets and devices", icon: Monitor, color: "text-orange-500", defaultOpen: false },
  { id: "client_vault", title: "Vault", description: "Client passwords: email accounts, portals, Wi-Fi and supplier logins", icon: KeyRound, color: "text-amber-600", defaultOpen: false },
  { id: "client_recurring", title: "Recurring Schedules", description: "Recurring billing and service schedules", icon: RefreshCw, color: "text-teal-500", defaultOpen: false },
  { id: "client_marketing", title: "Marketing", description: "Marketing consent and campaign emails opened and clicked", icon: Megaphone, color: "text-pink-500", defaultOpen: false },
  { id: "client_documents", title: "Documents", description: "Reports and documents saved for this client", icon: FolderOpen, color: "text-sky-600", defaultOpen: false },
  { id: "client_contracts", title: "Contracts", description: "Active contracts", icon: ScrollText, color: "text-indigo-500", defaultOpen: false },
  { id: "client_details", title: "Client Details", description: "Full client information", icon: Building, color: "text-blue-600", defaultOpen: true },
];

export const ALL_CLIENT_SECTION_IDS = CLIENT_SECTION_DEFINITIONS.map(s => s.id);

export const CLIENT_SECTION_CONFIG_MAP = Object.fromEntries(
  CLIENT_SECTION_DEFINITIONS.map(s => [s.id, s])
);

export const DEFAULT_CLIENT_SECTION_ORDER = ALL_CLIENT_SECTION_IDS;