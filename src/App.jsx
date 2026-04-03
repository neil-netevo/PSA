import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/toaster";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AppLayout from "@/components/layout/AppLayout";
import Dashboard from "@/pages/Dashboard";
import Clients from "@/pages/Clients";
import Tickets from "@/pages/Tickets";
import Assets from "@/pages/Assets";
import RMM from "@/pages/RMM";
import Products from "@/pages/Products";
import EPOS from "@/pages/EPOS";
import Quotes from "@/pages/Quotes";
import Invoices from "@/pages/Invoices";
import Contracts from "@/pages/Contracts";
import RecurringSchedules from "@/pages/RecurringSchedules";
import NetLockRMM from "@/pages/NetLockRMM";
import Reports from "@/pages/Reports";
import Security from "@/pages/Security";
import Settings from "@/pages/Settings";

const queryClient = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/clients/:id" element={<Clients />} />
            <Route path="/tickets" element={<Tickets />} />
            <Route path="/tickets/:id" element={<Tickets />} />
            <Route path="/assets" element={<Assets />} />
            <Route path="/rmm" element={<RMM />} />
            <Route path="/products" element={<Products />} />
            <Route path="/epos" element={<EPOS />} />
            <Route path="/quotes" element={<Quotes />} />
            <Route path="/invoices" element={<Invoices />} />
            <Route path="/contracts" element={<Contracts />} />
            <Route path="/recurring" element={<RecurringSchedules />} />
            <Route path="/netlock" element={<NetLockRMM />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/security" element={<Security />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Routes>
        <Toaster />
      </Router>
    </QueryClientProvider>
  );
}