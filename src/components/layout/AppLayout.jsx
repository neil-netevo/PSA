import { useState, useEffect } from "react";
import { Link, useLocation, Outlet } from "react-router-dom";
import {
  LayoutDashboard, Users, Package, Ticket, Monitor, FileText,
  Receipt, ClipboardList, Settings, ShieldCheck, BarChart2,
  ChevronLeft, ChevronRight, Bell, Search, LogOut, Zap, ShoppingCart, Building2, Sun, Moon
} from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";

const navItems = [
  { path: "/", icon: LayoutDashboard, label: "Dashboard" },
  { path: "/clients", icon: Building2, label: "Clients" },
  { path: "/tickets", icon: Ticket, label: "Tickets" },
  { path: "/assets", icon: Monitor, label: "Assets" },
  { path: "/rmm", icon: Zap, label: "RMM" },
  { path: "/products", icon: Package, label: "Products" },
  { path: "/epos", icon: ShoppingCart, label: "EPOS" },
  { path: "/quotes", icon: ClipboardList, label: "Quotes" },
  { path: "/invoices", icon: Receipt, label: "Invoices" },
  { path: "/contracts", icon: FileText, label: "Contracts" },
  { path: "/reports", icon: BarChart2, label: "Reports" },
  { path: "/security", icon: ShieldCheck, label: "Security" },
  { path: "/settings", icon: Settings, label: "Settings" },
];

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") || "dark");
  const location = useLocation();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") {
      root.classList.add("light");
    } else {
      root.classList.remove("light");
    }
    localStorage.setItem("theme", theme);
  }, [theme]);

  return (
    <div className="flex h-screen bg-slate-950 text-white overflow-hidden">
      {/* Sidebar */}
      <aside className={`flex flex-col bg-slate-900 border-r border-slate-800 transition-all duration-300 ${collapsed ? "w-16" : "w-56"}`}>
        <div className="flex items-center justify-between px-3 py-4 border-b border-slate-800">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 bg-blue-600 rounded flex items-center justify-center text-xs font-bold">CI</div>
              <span className="text-sm font-semibold text-white">ClickIT PSA</span>
            </div>
          )}
          <Button variant="ghost" size="icon" className="h-7 w-7 text-slate-400 hover:text-white" onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        <nav className="flex-1 py-2 overflow-y-auto">
          {navItems.map(({ path, icon: Icon, label }) => {
            const active = location.pathname === path || (path !== "/" && location.pathname.startsWith(path));
            return (
              <Link key={path} to={path}
                className={`flex items-center gap-3 px-3 py-2 mx-1 rounded-md text-sm transition-colors ${active ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white hover:bg-slate-800"}`}>
                <Icon className="h-4 w-4 flex-shrink-0" />
                {!collapsed && <span>{label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-2">
          <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-slate-400 hover:text-white"
            onClick={() => base44.auth.logout()}>
            <LogOut className="h-4 w-4" />
            {!collapsed && "Logout"}
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-slate-900 border-b border-slate-800 px-4 py-2 flex items-center gap-3">
          <div className="flex-1 flex items-center gap-2 bg-slate-800 rounded-md px-3 py-1.5 max-w-md">
            <Search className="h-4 w-4 text-slate-400" />
            <input placeholder="Search tickets, clients, assets..." className="bg-transparent text-sm text-white placeholder-slate-500 outline-none flex-1" />
          </div>
          <Button variant="ghost" size="icon" className="text-slate-400 hover:text-white" onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" className="text-slate-400 hover:text-white relative">
            <Bell className="h-4 w-4" />
          </Button>
        </header>
        <main className="flex-1 overflow-auto bg-slate-950">
          <Outlet />
        </main>
      </div>
    </div>
  );
}