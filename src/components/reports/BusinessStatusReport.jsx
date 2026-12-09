import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Building2, Search, Loader2, CheckCircle2, XCircle, RefreshCw, ChevronDown, ChevronRight, Users, PoundSterling, UserCheck, AlertTriangle, ExternalLink } from "lucide-react";
import { fetchAll } from "@/lib/fetchAll";

export default function BusinessStatusReport() {
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);
  const [checks, setChecks] = useState({});
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState({});
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
  const [expandedRows, setExpandedRows] = useState({});
  const [filter, setFilter] = useState("all"); // all | operating | dissolved | notchecked

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [allClients, allChecks] = await Promise.all([
        fetchAll("Client", "-company_name"),
        base44.entities.BusinessCheck.list("-last_checked", 500),
      ]);
      // Only business-type clients (Business or Both), exclude walk-in/till registers
      const businessClients = allClients.filter(c => {
        const name = (c.company_name || "").toLowerCase();
        if (name.includes("till") && name.includes("register")) return false;
        if (/^till\d*\s*register$/i.test(name.trim())) return false;
        if (c.archived) return false;
        if (c.status === "Prospect") return false; // prospects aren't clients yet
        return c.client_category === "Business" || c.client_category === "Both" ||
          (!c.client_category && c.company_name && c.company_number);
      });
      setClients(businessClients);
      // Index checks by client_id (most recent per client)
      const checkMap = {};
      allChecks.forEach(c => {
        if (!checkMap[c.client_id] || new Date(c.last_checked) > new Date(checkMap[c.client_id].last_checked)) {
          checkMap[c.client_id] = c;
        }
      });
      setChecks(checkMap);
    } catch (err) {
      console.error("Failed to load business check data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const checkClient = async (clientId) => {
    setChecking(prev => ({ ...prev, [clientId]: true }));
    try {
      const res = await base44.functions.invoke("checkBusinessDetails", { client_id: clientId });
      if (res.data?.check_status === "completed") {
        setChecks(prev => ({ ...prev, [clientId]: res.data }));
      } else if (res.data?.error) {
        console.error("Check failed:", res.data.error);
      }
      return res.data;
    } catch (err) {
      console.error("Check failed:", err);
      return null;
    } finally {
      setChecking(prev => { const n = { ...prev }; delete n[clientId]; return n; });
    }
  };

  const checkAll = async () => {
    const toCheck = filteredClients.filter(c => !checking[c.id]);
    setBulkRunning(true);
    setBulkProgress({ done: 0, total: toCheck.length });
    for (let i = 0; i < toCheck.length; i++) {
      await checkClient(toCheck[i].id);
      setBulkProgress(prev => ({ ...prev, done: i + 1 }));
      // Small delay between checks to avoid rate limits
      if (i < toCheck.length - 1) await new Promise(r => setTimeout(r, 1500));
    }
    setBulkRunning(false);
    setBulkProgress({ done: 0, total: 0 });
  };

  const toggleRow = (id) => {
    setExpandedRows(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredClients = clients.filter(c => {
    const check = checks[c.id];
    if (filter === "operating") return check?.is_operating === true;
    if (filter === "dissolved") return check?.is_operating === false;
    if (filter === "notchecked") return !check || check.check_status !== "completed";
    return true;
  });

  const stats = {
    total: clients.length,
    operating: Object.values(checks).filter(c => c.is_operating === true).length,
    dissolved: Object.values(checks).filter(c => c.is_operating === false).length,
    notChecked: clients.filter(c => !checks[c.id] || checks[c.id].check_status !== "completed").length,
  };

  const formatTurnover = (val) => {
    if (!val && val !== 0) return "—";
    if (val >= 1000000) return `£${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `£${(val / 1000).toFixed(0)}K`;
    return `£${val.toLocaleString()}`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="animate-spin h-8 w-8 border-b-2 border-primary rounded-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Total Businesses", value: stats.total, icon: Building2, color: "blue" },
          { label: "Operating", value: stats.operating, icon: CheckCircle2, color: "green" },
          { label: "Dissolved/Inactive", value: stats.dissolved, icon: XCircle, color: "red" },
          { label: "Not Yet Checked", value: stats.notChecked, icon: AlertTriangle, color: "amber" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-3">
            <div className="flex items-center gap-2">
              <Icon className={`h-4 w-4 text-${color}-500`} />
              <p className="text-muted-foreground text-xs">{label}</p>
            </div>
            <p className={`text-lg font-bold mt-1 text-${color}-500`}>{value}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="rounded-lg bg-muted border border-border text-foreground text-sm px-3 py-1.5 h-9"
          >
            <option value="all">All Businesses</option>
            <option value="operating">Operating Only</option>
            <option value="dissolved">Dissolved/Inactive Only</option>
            <option value="notchecked">Not Yet Checked</option>
          </select>
          <span className="text-xs text-muted-foreground">{filteredClients.length} clients</span>
        </div>
        <button
          onClick={checkAll}
          disabled={bulkRunning || filteredClients.length === 0}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          {bulkRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {bulkRunning ? `Checking ${bulkProgress.done}/${bulkProgress.total}...` : "Check All Businesses"}
        </button>
      </div>

      {/* Results table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="px-3 py-3 text-left text-xs text-muted-foreground w-8"></th>
                <th className="px-4 py-3 text-left text-xs text-muted-foreground">Company Name</th>
                <th className="px-4 py-3 text-left text-xs text-muted-foreground">Status</th>
                <th className="px-4 py-3 text-left text-xs text-muted-foreground">Company #</th>
                <th className="px-4 py-3 text-right text-xs text-muted-foreground">
                  <span className="flex items-center justify-end gap-1"><Users className="h-3 w-3" /> Employees</span>
                </th>
                <th className="px-4 py-3 text-right text-xs text-muted-foreground">
                  <span className="flex items-center justify-end gap-1"><PoundSterling className="h-3 w-3" /> Turnover</span>
                </th>
                <th className="px-4 py-3 text-center text-xs text-muted-foreground">
                  <span className="flex items-center justify-center gap-1"><UserCheck className="h-3 w-3" /> Directors</span>
                </th>
                <th className="px-4 py-3 text-left text-xs text-muted-foreground">Last Checked</th>
                <th className="px-4 py-3 text-right text-xs text-muted-foreground">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.length === 0 ? (
                <tr><td colSpan={9} className="text-center py-12 text-muted-foreground">No business clients found</td></tr>
              ) : filteredClients.map(c => {
                const check = checks[c.id];
                const isChecking = checking[c.id];
                const isExpanded = expandedRows[c.id];
                const hasCheck = check && check.check_status === "completed";
                const hasError = check && check.check_status === "failed";

                return (
                  <>
                    <tr
                      key={c.id}
                      className={`border-b border-border hover:bg-muted/30 cursor-pointer ${hasCheck ? "" : ""}`}
                      onClick={() => hasCheck && toggleRow(c.id)}
                    >
                      <td className="px-3 py-3 text-muted-foreground">
                        {hasCheck ? (
                          isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
                        ) : null}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        <div className="flex flex-col">
                          <span>{c.company_name}</span>
                          {check?.sic_description && (
                            <span className="text-xs text-muted-foreground mt-0.5">{check.sic_description}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {isChecking ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> :
                         hasError ? <span className="text-xs text-red-500">Failed</span> :
                         !hasCheck ? <span className="text-xs text-muted-foreground">Not checked</span> :
                         check.is_operating ?
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900/20 text-green-700 dark:text-green-400 text-xs font-medium">
                            <CheckCircle2 className="h-3 w-3" /> {check.company_status || "Active"}
                          </span> :
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/20 text-red-700 dark:text-red-400 text-xs font-medium">
                            <XCircle className="h-3 w-3" /> {check.company_status || "Dissolved"}
                          </span>
                        }
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground font-mono">
                        {c.company_number || (check?.company_number) || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {hasCheck ? (check.employee_count || check.employee_count_range || "—") : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {hasCheck ? formatTurnover(check.turnover) : "—"}
                        {check?.turnover_year && <span className="text-xs text-muted-foreground ml-1">({check.turnover_year})</span>}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {hasCheck ? (check.directors?.length || 0) : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {check?.last_checked ? new Date(check.last_checked).toLocaleDateString("en-GB") : "—"}
                      </td>
                      <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => checkClient(c.id)}
                          disabled={isChecking || bulkRunning}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium transition-colors disabled:opacity-50"
                          title={hasCheck ? "Re-check" : "Check now"}
                        >
                          {isChecking ? <Loader2 className="h-3 w-3 animate-spin" /> : hasCheck ? <RefreshCw className="h-3 w-3" /> : <Search className="h-3 w-3" />}
                          {hasCheck ? "Re-check" : "Check"}
                        </button>
                      </td>
                    </tr>
                    {isExpanded && hasCheck && (
                      <tr key={`${c.id}-detail`} className="border-b border-border bg-muted/20">
                        <td colSpan={9} className="px-8 py-4">
                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            {/* Company Details */}
                            <div>
                              <h4 className="text-xs font-semibold text-foreground mb-3">Company Details</h4>
                              <div className="space-y-1.5 text-xs">
                                <div className="flex justify-between"><span className="text-muted-foreground">Type:</span><span className="font-medium">{check.company_type || "—"}</span></div>
                                <div className="flex justify-between"><span className="text-muted-foreground">Incorporated:</span><span className="font-medium">{check.incorporation_date || "—"}</span></div>
                                <div className="flex justify-between"><span className="text-muted-foreground">Last Accounts:</span><span className="font-medium">{check.accounts_last_made_up_to || "—"}</span></div>
                                <div className="flex justify-between"><span className="text-muted-foreground">Next Accounts Due:</span><span className="font-medium">{check.accounts_next_due || "—"}</span></div>
                                {check.sic_codes?.length > 0 && (
                                  <div className="flex justify-between gap-2"><span className="text-muted-foreground">SIC Codes:</span><span className="font-medium text-right">{check.sic_codes.join(", ")}</span></div>
                                )}
                                {check.registered_address && (
                                  <div className="pt-1.5 border-t border-border mt-1.5">
                                    <span className="text-muted-foreground">Registered Address:</span>
                                    <p className="font-medium mt-0.5">{check.registered_address}</p>
                                  </div>
                                )}
                                <div className="flex justify-between pt-1.5"><span className="text-muted-foreground">Data Source:</span><span className="font-medium">{check.data_source || "—"}</span></div>
                              </div>
                              {c.company_number && (
                                <a
                                  href={`https://find-and-update.company-information.service.gov.uk/company/${c.company_number}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 mt-3 text-xs text-primary hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" /> View on Companies House
                                </a>
                              )}
                            </div>
                            {/* Directors */}
                            <div>
                              <h4 className="text-xs font-semibold text-foreground mb-3">Directors & Officers</h4>
                              {check.directors?.length > 0 ? (
                                <div className="space-y-2">
                                  {check.directors.map((d, i) => (
                                    <div key={i} className="flex items-start gap-2 text-xs">
                                      <UserCheck className="h-3.5 w-3.5 text-muted-foreground mt-0.5 flex-shrink-0" />
                                      <div>
                                        <p className="font-medium text-foreground">{d.name}</p>
                                        <p className="text-muted-foreground">
                                          {d.role || "Director"}
                                          {d.appointed_on && ` · Appointed ${d.appointed_on}`}
                                          {d.nationality && ` · ${d.nationality}`}
                                          {d.resigned_on && ` · Resigned ${d.resigned_on}`}
                                        </p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-xs text-muted-foreground">No director data available</p>
                              )}
                            </div>
                            {/* Financial Overview */}
                            <div>
                              <h4 className="text-xs font-semibold text-foreground mb-3">Financial Overview</h4>
                              <div className="space-y-2">
                                <div className="bg-muted rounded-lg p-2.5">
                                  <div className="flex items-center gap-1.5 mb-1">
                                    <Users className="h-3.5 w-3.5 text-muted-foreground" />
                                    <span className="text-xs text-muted-foreground">Employees</span>
                                  </div>
                                  <p className="text-sm font-bold text-foreground">
                                    {check.employee_count ? check.employee_count.toLocaleString() : check.employee_count_range || "Unknown"}
                                  </p>
                                </div>
                                <div className="bg-muted rounded-lg p-2.5">
                                  <div className="flex items-center gap-1.5 mb-1">
                                    <PoundSterling className="h-3.5 w-3.5 text-muted-foreground" />
                                    <span className="text-xs text-muted-foreground">Turnover{check.turnover_year ? ` (${check.turnover_year})` : ""}</span>
                                  </div>
                                  <p className="text-sm font-bold text-foreground">
                                    {check.turnover ? formatTurnover(check.turnover) : "Unknown"}
                                  </p>
                                </div>
                              </div>
                              {check.error && (
                                <div className="mt-3 bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                                  <p className="text-xs text-red-600">{check.error}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {filteredClients.length > 0 && (
        <p className="text-xs text-muted-foreground text-center">
          Data sourced from Companies House API and public web search. Employee and turnover figures are approximate and from public sources.
        </p>
      )}
    </div>
  );
}