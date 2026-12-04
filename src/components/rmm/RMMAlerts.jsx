import { myAssigneeName } from "@/lib/assignee";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Check, Trash2, RotateCcw, Ticket, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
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

  const deletedView = filters.read === "deleted";
  const params = useCallback((extra = {}) => ({
    pageSize: 50, hidden: filters.read === "deleted",
    severity: filters.severity, type: filters.type, tenantId: filters.tenantId,
    read: ["any", "deleted"].includes(filters.read) ? undefined : filters.read, search: filters.search.trim() || undefined, ...extra,
  }), [filters]);
  const [allMatching, setAllMatching] = useState(false); // every alert matching the filters is selected, not just the loaded ones
  const [busy, setBusy] = useState(null);                // { label, done, total }

  const load = useCallback(async (more = false) => {
    setLoading(true); setError(null);
    try {
      const r = await nlGet("/v1/events", params(more && cursor ? { cursor } : {}));
      setRows((prev) => (more ? [...prev, ...(r?.items || [])] : (r?.items || [])));
      setCursor(r?.nextCursor || null); setHasMore(!!r?.hasMore);
      if (!more) { setSelected(new Set()); setAllMatching(false); }
    } catch (e) { setError(e); }
    setLoading(false);
  }, [params, cursor]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => load(false), filters.search ? 400 : 0); return () => clearTimeout(t); }, [filters]);

  // Every id matching the current filters, across all pages (NetLock gives no total, so page through).
  const allIds = async () => {
    const out = [];
    let cur = null;
    for (let i = 0; i < 100; i++) {
      const r = await nlGet("/v1/events", params({ pageSize: 200, fields: "id", ...(cur ? { cursor: cur } : {}) }));
      out.push(...(r?.items || []).map((x) => x.id));
      setBusy({ label: "Finding alerts", done: out.length, total: 0 });
      if (!r?.hasMore || !r?.nextCursor) break;
      cur = r.nextCursor;
    }
    return out;
  };

  const selectAllMatching = async () => {
    setResult(null);
    try { const ids = await allIds(); setSelected(new Set(ids)); setAllMatching(true); }
    catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(null);
  };

  // read / unread / hide (delete) / unhide (restore). Read goes in batches of 500; the rest one by one, a few at a time.
  const mark = async (ids, verb) => {
    setResult(null);
    const label = { read: "Acknowledging", unread: "Marking unread", hide: "Deleting", unhide: "Restoring" }[verb];
    let done = 0, failed = 0;
    setBusy({ label, done: 0, total: ids.length });
    try {
      if (verb === "read" && ids.length > 1) {
        for (let i = 0; i < ids.length; i += 500) {
          const chunk = ids.slice(i, i + 500);
          const r = await nlPost("/v1/events/bulk/read", { ids: chunk });
          failed += (r?.results || r?.items || []).filter((x) => x && (x.ok === false || x.success === false || (x.status && /fail|error|not_found/i.test(String(x.status))))).length;
          done += chunk.length; setBusy({ label, done, total: ids.length });
        }
      } else {
        let next = 0;
        const worker = async () => {
          while (next < ids.length) {
            const id = ids[next++];
            try { await nlPost(`/v1/events/${id}/${verb}`); } catch { failed++; }
            done++; setBusy({ label, done, total: ids.length });
          }
        };
        await Promise.all(Array.from({ length: Math.min(6, ids.length) }, worker));
      }
      const gone = (verb === "hide" && !deletedView) || (verb === "unhide" && deletedView) || (verb === "read" && filters.read === "false") || (verb === "unread" && filters.read === "true");
      setRows((rs) => (gone ? rs.filter((r) => !ids.includes(r.id))
        : rs.map((r) => (ids.includes(r.id) ? { ...r, read: verb === "read" ? true : verb === "unread" ? false : r.read } : r))));
      setSelected(new Set()); setAllMatching(false);
      if (ids.length > 1) setResult({ ok: !failed, text: `${{ read: "Acknowledged", unread: "Marked unread", hide: "Deleted", unhide: "Restored" }[verb]} ${ids.length - failed} alert${ids.length - failed === 1 ? "" : "s"}${failed ? `; ${failed} failed` : ""}.` });
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(null);
  };

  const confirmDelete = (ids) => {
    if (!confirm(`Delete ${ids.length} alert${ids.length === 1 ? "" : "s"}?\n\nNetLock doesn't allow alerts to be erased, so they're hidden from the list and kept in NetLock's history. You can bring them back from "Deleted".`)) return;
    mark(ids, "hide");
  };

  const createTicket = async (e) => {
    setResult(null);
    try {
      const client = clients.find((c) => String(c.netlock_tenant_id) === String(e.tenantId));
      let asset = null;
      try { asset = (await base44.entities.Asset.filter({ rmm_node_id: `nl_${e.deviceId}` }))[0]; } catch { /* optional */ }
      const num = await base44.functions.invoke("getNextTicketNumber", {}).catch(() => null);
      const ticket = await base44.entities.Ticket.create({
        assigned_to: await myAssigneeName(),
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
        <Select value={filters.read} onChange={(v) => set("read", v)} options={[["false", "Unread"], ["true", "Acknowledged"], ["any", "All"], ["deleted", "Deleted"]]} />
        <Select value={filters.severity} onChange={(v) => set("severity", v)} options={[["all", "Any severity"], ["critical", "Critical"], ["high", "High"], ["moderate", "Moderate"], ["low", "Low"]]} />
        <Select value={filters.type} onChange={(v) => set("type", v)} options={typeOpts} />
        <Select value={filters.tenantId} onChange={(v) => set("tenantId", v)} options={tenantOpts} />
      </div>
      {/* Select all: the loaded page, then everything matching the filters */}
      {rows.length > 0 && (
        <div className="flex items-center gap-2 mb-2 px-3 text-sm">
          <input type="checkbox" className="h-4 w-4"
            checked={rows.length > 0 && rows.every((r) => selected.has(r.id))}
            ref={(el) => { if (el) el.indeterminate = selected.size > 0 && !rows.every((r) => selected.has(r.id)); }}
            onChange={(ev) => { setAllMatching(false); setSelected(ev.target.checked ? new Set(rows.map((r) => r.id)) : new Set()); }} />
          <span className="text-muted-foreground">
            {allMatching ? <>All <b className="text-foreground">{selected.size}</b> alerts matching these filters are selected.</>
              : selected.size ? `${selected.size} selected` : `Select all ${rows.length} shown`}
          </span>
          {!allMatching && rows.every((r) => selected.has(r.id)) && hasMore && (
            <button className="text-primary hover:underline" disabled={!!busy} onClick={selectAllMatching}>Select every alert matching these filters</button>
          )}
          {selected.size > 0 && <button className="text-muted-foreground hover:text-foreground ml-1" onClick={() => { setSelected(new Set()); setAllMatching(false); }}>Clear</button>}
        </div>
      )}
      {ids.length > 0 && !busy && (
        <div className="flex flex-wrap items-center gap-2 mb-3 rounded-lg border border-blue-500/30 bg-blue-500/5 px-3 py-2">
          <span className="text-sm font-medium mr-2">{ids.length} selected</span>
          {deletedView ? (
            <Button size="sm" variant="outline" onClick={() => mark(ids, "unhide")}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Restore</Button>
          ) : (
            <>
              {filters.read !== "true" && <Button size="sm" variant="outline" onClick={() => mark(ids, "read")}><Check className="h-3.5 w-3.5 mr-1" /> Acknowledge</Button>}
              {filters.read === "true" && <Button size="sm" variant="outline" onClick={() => mark(ids, "unread")}>Mark unread</Button>}
              <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" onClick={() => confirmDelete(ids)}><Trash2 className="h-3.5 w-3.5 mr-1" /> Delete</Button>
            </>
          )}
        </div>
      )}
      {busy && (
        <div className="flex items-center gap-2 mb-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" /> {busy.label}{busy.total ? ` ${busy.done} of ${busy.total}` : busy.done ? ` (${busy.done} so far)` : ""}…
          {busy.total > 0 && <div className="flex-1 h-1.5 bg-muted rounded overflow-hidden ml-2"><div className="h-full bg-primary" style={{ width: `${Math.round((busy.done / busy.total) * 100)}%` }} /></div>}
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
                  const n = new Set(selected); ev.target.checked ? n.add(e.id) : n.delete(e.id); setSelected(n); setAllMatching(false);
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
                    {deletedView ? (
                      <Button size="sm" variant="outline" onClick={() => mark([e.id], "unhide")}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Restore</Button>
                    ) : (
                      <>
                        <Button size="sm" variant="outline" onClick={() => mark([e.id], e.read ? "unread" : "read")}>{e.read ? "Mark unread" : "Acknowledge"}</Button>
                        <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" onClick={() => confirmDelete([e.id])}><Trash2 className="h-3.5 w-3.5 mr-1" /> Delete</Button>
                      </>
                    )}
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
