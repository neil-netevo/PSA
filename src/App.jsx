import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { ThemeProvider } from '@/lib/ThemeContext';
import { base44 } from '@/api/base44Client';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import { Toaster } from "@/components/ui/toaster";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClientInstance as queryClient } from "@/lib/query-client";
import AppLayout from "@/components/layout/AppLayout";
import Dashboard from "@/pages/Dashboard";
import Clients from "@/pages/Clients";
import Tickets from "@/pages/Tickets";
import Assets from "@/pages/Assets";
import RMM from "@/pages/RMM";
import Products from "@/pages/Products";
import ProductDetail from "@/pages/ProductDetail";
import EPOS from "@/pages/EPOS";
import ModuleGate from "@/components/ModuleGate";
import Quotes from "@/pages/Quotes";
import NewQuote from "@/pages/NewQuote";
import QuoteEditor from "@/pages/QuoteEditor";
import CustomerView from "@/pages/CustomerView";
import Invoices from "@/pages/Invoices";
import Contracts from "@/pages/Contracts";
import RecurringSchedules from "@/pages/RecurringSchedules";
import Reports from "@/pages/Reports";
import Security from "@/pages/Security";
import SecurityPosture from "@/pages/SecurityPosture";
import ServiceStatus from "@/pages/ServiceStatus";
import Briefing from "@/pages/Briefing";
import MsUpdates from "@/pages/MsUpdates";
import ManagedServices from "@/pages/ManagedServices";
import NetworkTools from "@/pages/NetworkTools";
import ClientChats from "@/pages/ClientChats";
import DiskRecoveryLogs from "@/pages/DiskRecoveryLogs";
import LogViewer from "@/pages/LogViewer";
import SecurityReportReview from "@/pages/SecurityReportReview";
import Settings from "@/pages/Settings";
import ClientDetail from "@/pages/ClientDetail";
import TicketDetail from "@/pages/TicketDetail";
import InvoiceDetail from "@/pages/InvoiceDetail";
import ClientPortal from "@/pages/ClientPortal";
import CRM from "@/pages/CRM";
import Pipeline from "@/pages/Pipeline";
import LeadFinder from "@/pages/LeadFinder";
import UserManagement from "@/pages/UserManagement";
import CLIReceive from "@/pages/CLIReceive";
import Vendors from "@/pages/Vendors";
import PartsOrders from "@/pages/PartsOrders";
import Calendar from "@/pages/Calendar";
import MissedCalls from "@/pages/MissedCalls";
import Campaigns from "@/pages/Campaigns";
import CampaignPost from "@/pages/CampaignPost";
import PortalArticle from "@/pages/PortalArticle";
import ContractSign from "@/pages/ContractSign";
import NewInvoice from "@/pages/NewInvoice";
import Notifications from "@/pages/Notifications";
import AIAnalyst from "@/pages/AIAnalyst";
import StockControl from "@/pages/StockControl";
import DonorParts from "@/pages/DonorParts";
import BookingIn from "@/pages/BookingIn";
import BookingOut from "@/pages/BookingOut";
import BookingsList from "@/pages/BookingsList";
import BookingApproval from "@/pages/BookingApproval";
import TicketStatus from "@/pages/TicketStatus";
import AuthGuard from "@/components/AuthGuard";
import ITHealthCheck from "@/pages/ITHealthCheck";
import CyberEssentialsCheck from "@/pages/CyberEssentialsCheck";
import ITHealthCheckAdmin from "@/pages/ITHealthCheckAdmin";
import ErrorBoundary from "@/components/ErrorBoundary";


function AuthenticatedApp() {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Truly public routes — no auth required (customer-facing only)
  const path = window.location.pathname;
  const isPublicRoute = path.startsWith('/portal') || path.startsWith('/ticket-status') || path.startsWith('/view-quote') || path.startsWith('/it-health-check') || path.startsWith('/cyber-essentials-check');
  if (isPublicRoute) {
    return (
      <Routes>
        <Route path="/portal" element={<ClientPortal />} />
        <Route path="/portal/article/:slug" element={<PortalArticle />} />
        <Route path="/portal/contract/:token" element={<ContractSign />} />
        <Route path="/view-quote/:id" element={<CustomerView />} />
        <Route path="/ticket-status/:id" element={<TicketStatus />} />
        <Route path="/it-health-check" element={<ITHealthCheck />} />
        <Route path="/cyber-essentials-check" element={<CyberEssentialsCheck />} />
      </Routes>
    );
  }

  // Always show spinner while loading — never render app shell unauthenticated
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
    // All other errors (auth_required, unknown, 403, etc.) → redirect to login immediately
    base44.auth.redirectToLogin();
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }



  return (
    <Routes>
      {/* Full-page reader for a stored log (opened in its own tab, so no menu) */}
      <Route path="/log-viewer" element={<LogViewer />} />
      <Route element={<AppLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/clients" element={<Clients />} />
        <Route path="/clients/:id" element={<ClientDetail />} />
        <Route path="/tickets" element={<Tickets />} />
        <Route path="/tickets/:id" element={<TicketDetail />} />
        <Route path="/assets" element={<Assets />} />
        <Route path="/rmm" element={<RMM />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/new" element={<ProductDetail />} />
        <Route path="/products/:id" element={<ProductDetail />} />
        <Route path="/epos" element={<ModuleGate module="epos"><EPOS /></ModuleGate>} />
        <Route path="/quotes" element={<Quotes />} />
        <Route path="/new-quote" element={<NewQuote />} />
        <Route path="/quote/:id" element={<QuoteEditor />} />
        <Route path="/invoices" element={<Invoices />} />
        <Route path="/invoices/new" element={<NewInvoice />} />
        <Route path="/invoices/:id" element={<InvoiceDetail />} />
        <Route path="/contracts" element={<Contracts />} />
        <Route path="/crm" element={<CRM />} />
        <Route path="/pipeline" element={<Pipeline />} />
        <Route path="/lead-finder" element={<LeadFinder />} />
        <Route path="/recurring" element={<RecurringSchedules />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/security" element={<Security />} />
        <Route path="/security-posture" element={<SecurityPosture />} />
        <Route path="/service-status" element={<ServiceStatus />} />
        <Route path="/briefing" element={<Briefing />} />
        <Route path="/ms-updates" element={<MsUpdates />} />
        <Route path="/managed-services" element={<ManagedServices />} />
        <Route path="/network-tools" element={<NetworkTools />} />
        <Route path="/client-chats" element={<ClientChats />} />
        <Route path="/disk-recovery" element={<DiskRecoveryLogs />} />
        <Route path="/security-reports/:id" element={<SecurityReportReview />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/users" element={<UserManagement />} />
        <Route path="/vendors" element={<Vendors />} />
        <Route path="/parts-orders" element={<PartsOrders />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/missed-calls" element={<MissedCalls />} />
        <Route path="/campaigns" element={<Campaigns />} />
        <Route path="/campaigns/posts/:id" element={<CampaignPost />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/ai-analyst" element={<AIAnalyst />} />
        <Route path="/stock-control" element={<ModuleGate module="stock_control"><StockControl /></ModuleGate>} />
        <Route path="/donor-parts" element={<ModuleGate module="donor_parts"><DonorParts /></ModuleGate>} />
        <Route path="/bookings" element={<BookingsList />} />
        <Route path="/bookings/:id" element={<BookingApproval />} />
        <Route path="/health-check-leads" element={<ITHealthCheckAdmin />} />

      </Route>
      <Route path="/booking-in" element={<AuthGuard><BookingIn /></AuthGuard>} />
      <Route path="/booking-out" element={<AuthGuard><BookingOut /></AuthGuard>} />
      <Route path="/cli-receive" element={<AuthGuard><CLIReceive /></AuthGuard>} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <Router>
            <ErrorBoundary>
              <AuthenticatedApp />
            </ErrorBoundary>
          </Router>
          <Toaster />
        </QueryClientProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}