import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Check, EyeOff, Ticket, ChevronDown, ChevronRight } from "lucide-react";
import { PageHeader, SearchBox, Select, SevBadge, Loading, ErrorNote, Empty, Result } from "./rmmUi";
import { nlGet, nlPost, EVENT_TYPES, fmtDate, timeAgo, tenantName } from "@/lib/netlock";

const PRIORITY = { critical: "Critical", high: "High", moderate: "Normal", low: "Low" };

export default function RMMAlerts({ tenants, clients, devices }) {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ severity: "all", type: "all", tenantId: "all", read: "false", search: "" });
  const [rows, setRows] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [result, setResult] = useState(null);
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  const params = useCallback((extra = {}) => ({
    pageSize: 50, hidden: false,
    severity: filters.severity, type: filters.type, tenantId: filters.tenantId,
    read: filters.read === "any" ? undefined : filters.read, search: filters.search.trim() || undefined, ...extra,
  }), [filters]);

  const load = useCallback(async (more = false) => {
    setLoading(true); setError(null);
    try {
      const r = await nlGet("/v1/events", params(more && cursor ? { cursor } : {}));
      setRows((prev) => (more ? [...prev, ...(r?.items || [])] : (r?.items || [])));
      setCursor(r?.nextCursor || null); setHasMore(!!r?.hasMore);
      if (!more) setSelected(new Set());
    } catch (e) { setError(e); }
    setLoading(false);
  }, [params, cursor]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => load(false), filters.search ? 400 : 0); return () => clearTimeout(t); }, [filters]);

  const mark = async (ids, verb) => {
    setResult(null);
    try {
      if (verb === "read" && ids.length > 1) await nlPost("/v1/events/bulk/read", { ids });
      else for (const id of ids) await nlPost(`/v1/events/${id}/${verb}`);
      setRows((rs) => (verb === "hide" || (verb === "read" && filters.read === "false")
        ? rs.filter((r) => !ids.includes(r.id))
        : rs.map((r) => (ids.includes(r.id) ? { ...r, read: verb === "read" ? true : verb === "unread" ? false : r.read } : r))));
      setSelected(new Set());
    } catch (e) { setResult({ ok: false, text: e.message }); }
  };

  const createTicket = async (e) => {
    setResult(null);
    try {
      const client = clients.find((c) => String(c.netlock_tenant_id) === String(e.tenantId));
      let asset = null;
      try { asset = (await base44.entities.Asset.filter({ rmm_node_id: `nl_${e.deviceId}` }))[0]; } catch { /* optional */ }
      const num = await base44.functions.invoke("getNextTicketNumber", {}).catch(() => null);
      const ticket = await base44.entities.Ticket.create({
        ticket_number: num?.data?.ticket_number || String(Date.now()),
        title: `${e.deviceName}: ${e.title}`.slice(0, 200),
        description: `${e.description || e.title}\n\nRaised by NetLock RMM (${EVENT_TYPES[e.type] || e.reportedBy}) on ${fmtDate(e.date)}.\nDevice: ${e.deviceName} · ${e.tenantName} / ${e.locationName}`,
        ticket_type: "Managed Services", status: "New", priority: PRIORITY[e.severity] || "Normal",
        client_id: client?.id || "", asset_id: asset?.id || "",
        tags: ["rmm", "netlock", `nl-event-${e.id}`],
      });
      await nlPost(`/v1/events/${e.id}/read`).catch(() => {});
      setResult({ ok: true, text: `Ticket ${ticket.ticket_number || ""} created${client ? ` for ${client.company_name}` : " (no client is linked to this tenant yet)"}.`, ticketId: ticket.id });
      setRows((rs) => rs.map((r) => (r.id === e.id ? { ...r, read: true } : r)));
    } catch (err) { setResult({ ok: false, text: err.message }); }
  };

  const tenantOpts = [["all", "All tenants"], ...tenants.map((t) => [String(t.id), tenantName(t)])];
  const typeOpts = [["all", "All types"], ...Object.entries(EVENT_TYPES)];
  const ids = [...selected];

  return (
    <div>
      <PageHeader title="Alerts" subtitle="Events raised by NetLock sensors, jobs, antivirus and patching." />
      <div className="flex flex-wrap gap-2 mb-3">
        <SearchBox value={filters.search} onChange={(v) => set("search", v)} className="w-64" />
        <Select value={filters.read} onChange={(v) => set("read", v)} options={[["false", "Unread"], ["true", "Read"], ["any", "Read and unread"]]} />
        <Select value={filters.severity} onChange={(v) => set("severity", v)} options={[["all", "Any severity"], ["critical", "Critical"], ["high", "High"], ["moderate", "Moderate"], ["low", "Low"]]} />
        <Select value={filters.type} onChange={(v) => set("type", v)} options={typeOpts} />
        <Select value={filters.tenantId} onChange={(v) => set("tenantId", v)} options={tenantOpts} />
      </div>
      {ids.length > 0 && (
        <div className="flex items-center gap-2 mb-3 rounded-lg border border-blue-500/30 bg-blue-500/5 px-3 py-2">
          <span className="text-sm font-medium mr-2">{ids.length} selected</span>
          <Button size="sm" variant="outline" onClick={() => mark(ids, "read")}><Check className="h-3.5 w-3.5 mr-1" /> Mark read</Button>
          <Button size="sm" variant="outline" onClick={() => mark(ids, "hide")}><EyeOff className="h-3.5 w-3.5 mr-1" /> Hide</Button>
        </div>
      )}
      {result && (
        <div className="mb-3 flex items-center gap-3">
          <div className="flex-1"><Result result={result} /></div>
          {result.ticketId && <Button size="sm" variant="outline" onClick={() => navigate(`/tickets/${result.ticketId}`)}>Open ticket</Button>}
        </div>
      )}
      <ErrorNote error={error} onRetry={() => load(false)} />
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {loading && !rows.length ? <Loading /> : !rows.length ? <Empty>No alerts match.</Empty> : rows.map((e) => {
          const isOpen = open === e.id;
          const device = devices.find((d) => d.id === e.deviceId);
          return (
            <div key={e.id}>
              <div className="flex items-start gap-3 px-3 py-2">
                <input type="checkbox" className="mt-1" checked={selected.has(e.id)} onChange={(ev) => {
                  const n = new Set(selected); ev.target.checked ? n.add(e.id) : n.delete(e.id); setSelected(n);
                }} />
                <button className="mt-0.5 text-muted-foreground" onClick={() => setOpen(isOpen ? null : e.id)}>
                  {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <SevBadge severity={e.severity} />
                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setOpen(isOpen ? null : e.id)}>
                  <div className={`text-sm ${e.read ? "text-muted-foreground" : "font-medium"}`}>{e.title}</div>
                  <div className="text-xs text-muted-foreground">{e.deviceName} · {e.tenantName} / {e.locationName} · {EVENT_TYPES[e.type] || "Other"} · {e.reportedBy}</div>
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap" title={fmtDate(e.date)}>{timeAgo(e.date)}</span>
              </div>
              {isOpen && (
                <div className="px-12 pb-3 space-y-2">
                  <pre className="text-xs whitespace-pre-wrap text-muted-foreground bg-muted/40 rounded p-2">{e.description}</pre>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => createTicket(e)}><Ticket className="h-3.5 w-3.5 mr-1" /> Create ticket</Button>
                    <Button size="sm" variant="outline" onClick={() => mark([e.id], e.read ? "unread" : "read")}>{e.read ? "Mark unread" : "Mark read"}</Button>
                    <Button size="sm" variant="outline" onClick={() => mark([e.id], "hide")}>Hide</Button>
                    {device && <span className="text-xs text-muted-foreground self-center">Device is {device.online ? "online" : "offline"}</span>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {hasMore && <div className="flex justify-center mt-3"><Button variant="outline" size="sm" disabled={loading} onClick={() => load(true)}>{loading ? "Loading…" : "Load more"}</Button></div>}
    </div>
  );
}
