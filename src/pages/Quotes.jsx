import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Search, FileText, Clock, CheckCircle2, Send, Building2, Copy, Trash2, ChevronDown, Download, BarChart2 } from "lucide-react";
import { format } from "date-fns";
import QuoteStatusBadge from "@/components/quotes/QuoteStatusBadge";
import CloneQuoteDialog from "@/components/quotes/CloneQuoteDialog";
import QuoteAnalytics from "@/components/quotes/QuoteAnalytics";
import { toast } from "sonner";
import { getClientDisplayName } from "@/components/clients/ClientSearchPicker";

const ALL_STATUSES = ["draft", "sent", "viewed", "approved", "rejected", "expired", "fulfilled"];
const STATUS_LABELS = { draft: "Draft", sent: "Sent", viewed: "Viewed", approved: "Approved", rejected: "Rejected", expired: "Expired", fulfilled: "Fulfilled" };

const TABS = [
  { key: "active", label: "In Progress", match: ["draft", "sent", "viewed"] },
  { key: "approved", label: "Approved", match: ["approved"] },
  { key: "fulfilled", label: "Fulfilled", match: ["fulfilled"] },
  { key: "rejected", label: "Rejected / Expired", match: ["rejected", "expired"] },
  { key: "analytics", label: "Analytics", match: [] },
];

function StatsCard({ label, value, icon: Icon, color }) {
  const colors = { blue: "bg-blue-50 text-blue-600", green: "bg-green-50 text-green-600", amber: "bg-amber-50 text-amber-600", cyan: "bg-cyan-50 text-cyan-600" };
  return (
    <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
          <p className="text-3xl font-bold text-foreground mt-2">{value}</p>
        </div>
        {Icon && <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${colors[color] || colors.blue}`}><Icon className="w-5 h-5" /></div>}
      </div>
    </div>
  );
}

export default function QuotesDashboard() {
  const _sf = (() => { try { return JSON.parse(sessionStorage.getItem("quotes_filters") || "{}"); } catch { return {}; } })();
  const [search, setSearch] = useState(_sf.search || "");
  const [activeTab, setActiveTab] = useState(_sf.activeTab || "active");

  useEffect(() => {
    sessionStorage.setItem("quotes_filters", JSON.stringify({ search, activeTab }));
  }, [search, activeTab]);
  const [cloningQuote, setCloningQuote] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [statusMenuOpen, setStatusMenuOpen] = useState(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const queryClient = useQueryClient();

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ["quotes"],
    queryFn: () => base44.entities.Quote.list("-created_date", 2000),
    staleTime: 60_000,
  });

  const { data: clients = [], isLoading: clientsLoading } = useQuery({
    queryKey: ["clients-for-quotes"],
    queryFn: () => base44.entities.Client.list("created_date", 5000),
    staleTime: 5 * 60_000,
  });

  const { data: feedback = [] } = useQuery({
    queryKey: ["quote-feedback"],
    queryFn: () => base44.entities.QuoteFeedback.list("-created_date", 500),
    staleTime: 60_000,
  });
  const clientMap = Object.fromEntries(clients.map(c => [c.id, c]));

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }) => base44.entities.Quote.update(id, { status }),
    onSuccess: () => queryClient.invalidateQueries(["quotes"]),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Quote.delete(id),
    onSuccess: () => { queryClient.invalidateQueries(["quotes"]); toast.success("Quote deleted!"); setDeletingId(null); },
    onError: () => toast.error("Failed to delete quote"),
  });

  const currentTab = TABS.find(t => t.key === activeTab);
  const tabFiltered = quotes.filter(q => currentTab?.match?.includes(q.status));
  const filtered = tabFiltered.filter(q => {
    const c = clientMap[q.client_id];
    const clientName = getClientDisplayName(c);
    return clientName.toLowerCase().includes(search.toLowerCase()) ||
      (c?.email || "").toLowerCase().includes(search.toLowerCase()) ||
      (q.quote_number || "").toLowerCase().includes(search.toLowerCase());
  });

  const stats = {
    total: quotes.length,
    active: quotes.filter(q => ["sent", "viewed"].includes(q.status)).length,
    approved: quotes.filter(q => q.status === "approved").length,
    draft: quotes.filter(q => q.status === "draft").length,
  };

  const exportCSV = () => {
    const headers = ["quote_number", "client", "status", "quote_date", "valid_until", "subtotal", "vat_amount", "total", "notes"];
    const escape = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map(q => [
      escape(q.quote_number),
      escape(getClientDisplayName(clientMap[q.client_id])),
      escape(q.status),
      escape(q.quote_date),
      escape(q.valid_until),
      escape(q.subtotal),
      escape(q.vat_amount),
      escape(q.total),
      escape(q.notes),
    ].join(","));
    const blob = new Blob([headers.join(",") + "\n" + rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "quotes.csv"; a.click();
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="bg-slate-800 px-6 py-8 md:px-10">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-white">Quote Dashboard</h1>
            <p className="text-slate-400 mt-1 text-sm">Manage and track all customer quotations</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={exportCSV} className="gap-2 bg-white/10 border-white/20 text-white hover:bg-white/20">
              <Download className="w-4 h-4" /> Export CSV
            </Button>
            <Link to="/new-quote">
              <Button className="bg-blue-600 hover:bg-blue-700 text-white gap-2 px-6 rounded-xl font-semibold">
                <Plus className="w-4 h-4" /> New Quotation
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 md:px-10 py-8">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatsCard label="Total Quotes" value={stats.total} icon={FileText} color="blue" />
          <StatsCard label="Sent / Active" value={stats.active} icon={Send} color="cyan" />
          <StatsCard label="Approved" value={stats.approved} icon={CheckCircle2} color="green" />
          <StatsCard label="Drafts" value={stats.draft} icon={Clock} color="amber" />
        </div>

        {/* Tabs — always visible */}
        <div className="flex gap-1 mb-6 bg-muted/50 p-1 rounded-xl border border-border overflow-x-auto">
          {TABS.map(tab => {
            const count = quotes.filter(q => tab.match.includes(q.status)).length;
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === tab.key ? "bg-card text-foreground shadow-sm border border-border" : "text-muted-foreground hover:text-foreground"
                }`}>
                {tab.label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === tab.key ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{count}</span>
              </button>
            );
          })}
        </div>

        {/* Analytics content */}
        {activeTab === "analytics" && (
          <QuoteAnalytics quotes={quotes} feedback={feedback} clientMap={clientMap} />
        )}

        {/* Search + Table (hidden on analytics tab) */}
        {activeTab !== "analytics" && <>
        <div className="relative mb-4">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search by company or quote number..." className="pl-10 h-11 bg-card rounded-xl"
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Quote #</th>
                  <th className="text-left px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Company</th>
                  <th className="text-left px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden md:table-cell">Created</th>
                  <th className="text-left px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden lg:table-cell">Valid Until</th>
                  <th className="text-left px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total</th>
                  <th className="text-left px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="text-right px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading || clientsLoading ? (
                  Array(4).fill(0).map((_, i) => (
                    <tr key={i}>{Array(7).fill(0).map((_, j) => <td key={j} className="px-6 py-4"><div className="h-4 bg-muted rounded animate-pulse" /></td>)}</tr>
                  ))
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={7} className="px-6 py-16 text-center">
                    <FileText className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-muted-foreground font-medium">No quotations found</p>
                  </td></tr>
                ) : filtered.map(quote => (
                  <tr key={quote.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-sm font-medium text-primary">{quote.quote_number || "—"}</span>
                        {quote.revision > 1 && (
                          <span className="text-xs font-bold bg-amber-100 text-amber-700 border border-amber-300 rounded-full px-1.5 py-0.5">R{quote.revision}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                          <Building2 className="w-4 h-4 text-primary" />
                        </div>
                        <div>
                         <p className="font-semibold text-sm">{clientMap[quote.client_id] ? getClientDisplayName(clientMap[quote.client_id]) : quote.client_id ? "Loading..." : "—"}</p>
                         {clientMap[quote.client_id]?.client_ref && (
                           <p className="text-xs text-muted-foreground font-mono">#{clientMap[quote.client_id].client_ref}</p>
                         )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 hidden md:table-cell"><span className="text-sm text-muted-foreground">{quote.created_date ? format(new Date(quote.created_date), "dd MMM yyyy") : "—"}</span></td>
                    <td className="px-6 py-4 hidden lg:table-cell"><span className="text-sm text-muted-foreground">{quote.valid_until ? format(new Date(quote.valid_until), "dd MMM yyyy") : "—"}</span></td>
                    <td className="px-6 py-4"><span className="font-semibold text-sm">{quote.total != null ? `£${Number(quote.total).toLocaleString("en-GB", { minimumFractionDigits: 2 })}` : "—"}</span></td>
                    <td className="px-6 py-4">
                      <div className="relative">
                        <button onClick={e => {
                           const rect = e.currentTarget.getBoundingClientRect();
                           const menuHeight = ALL_STATUSES.length * 36 + 8;
                           const spaceBelow = window.innerHeight - rect.bottom;
                           const top = spaceBelow < menuHeight ? rect.top - menuHeight - 4 : rect.bottom + 4;
                           setMenuPos({ top, left: rect.left });
                           setStatusMenuOpen(statusMenuOpen === quote.id ? null : quote.id);
                         }} className="flex items-center gap-1.5 hover:opacity-80 transition-opacity">
                          <QuoteStatusBadge status={quote.status} />
                          <ChevronDown className="w-3 h-3 text-muted-foreground" />
                        </button>
                        {statusMenuOpen === quote.id && (
                          <div className="fixed z-50 bg-card border border-border rounded-xl shadow-xl py-1 min-w-[140px]"
                            style={{ top: menuPos.top, left: menuPos.left }}>
                            {ALL_STATUSES.map(s => (
                              <button key={s} onClick={() => { updateStatusMutation.mutate({ id: quote.id, status: s }); setStatusMenuOpen(null); }}
                                className={`w-full text-left px-3 py-2 text-sm hover:bg-muted transition-colors ${s === quote.status ? "font-semibold text-primary" : ""}`}>
                                {STATUS_LABELS[s]}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Link to={`/quote/${quote.id}`}>
                          <Button variant="ghost" size="sm" className="text-primary hover:text-primary hover:bg-primary/10 rounded-lg">View</Button>
                        </Link>
                        <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground rounded-lg"
                          onClick={() => setCloningQuote(quote)}>
                          <Copy className="w-3.5 h-3.5" />
                        </Button>
                        {deletingId === quote.id ? (
                          <>
                            <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 rounded-lg text-xs"
                              onClick={() => deleteMutation.mutate(quote.id)} disabled={deleteMutation.isPending}>Confirm</Button>
                            <Button variant="ghost" size="sm" className="rounded-lg text-xs" onClick={() => setDeletingId(null)}>Cancel</Button>
                          </>
                        ) : (
                          <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                            onClick={() => setDeletingId(quote.id)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>}

      </div>

      {cloningQuote && <CloneQuoteDialog quote={cloningQuote} open={!!cloningQuote} onClose={() => setCloningQuote(null)} />}
      {statusMenuOpen && <div className="fixed inset-0 z-10" onClick={() => setStatusMenuOpen(null)} />}
    </div>
  );
}