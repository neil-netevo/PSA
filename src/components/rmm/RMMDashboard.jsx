import { useMemo } from "react";
import { PageHeader, Panel, Stat, Loading, SevBadge, OnlineDot, Empty, useLoad, ErrorNote } from "./rmmUi";
import { nlGet, items, timeAgo, platformLabel, EVENT_TYPES, tenantName } from "@/lib/netlock";

export default function RMMDashboard({ overview, devices, tenants, loading, onNavigate, onSelectDevice }) {
  const recent = useLoad(() => nlGet("/v1/events", { pageSize: 12, hidden: false }).then(items), []);
  const counts = overview?.counts || {};
  const c = overview?.compliance;
  const unread = overview?.unread || {};

  const byTenant = useMemo(() => {
    const m = new Map();
    for (const d of devices) {
      const k = d.tenantId;
      const row = m.get(k) || { id: k, name: d.tenantName || tenantName(tenants.find((t) => t.id === k)), total: 0, online: 0, reboot: 0, updates: 0 };
      row.total++; if (d.online) row.online++; if (d.rebootRequired) row.reboot++; if (d.updatePending) row.updates++;
      m.set(k, row);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [devices, tenants]);

  const attention = useMemo(() => devices
    .filter((d) => d.rebootRequired || !d.authorized || (d.online && ((d.cpuUsage ?? 0) > 90 || (d.ramUsage ?? 0) > 90)))
    .slice(0, 10), [devices]);

  const stale = useMemo(() => devices.filter((d) => !d.online)
    .sort((a, b) => new Date(a.lastAccess || 0) - new Date(b.lastAccess || 0)).slice(0, 8), [devices]);

  if (loading && !overview) return <Loading />;

  return (
    <div className="space-y-5">
      <PageHeader title="Dashboard" subtitle="Live from NetLock RMM" />
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat label="Devices" value={counts.total} onClick={() => onNavigate("devices")} />
        <Stat label="Online" value={counts.online} tone="good" hint={counts.total ? `${Math.round((counts.online / counts.total) * 100)}% of devices` : null} onClick={() => onNavigate("devices")} />
        <Stat label="Critical / high alerts" value={(unread.critical || 0) + (unread.high || 0)} tone={(unread.critical || 0) + (unread.high || 0) ? "bad" : "good"} hint="unread" onClick={() => onNavigate("alerts")} />
        <Stat label="Patch compliance" value={c ? `${c.compliancePct}%` : "—"} tone={c && c.compliancePct < 90 ? "warn" : "good"} hint={c ? `${c.devicesCompliant} of ${c.devicesTotal} devices` : null} onClick={() => onNavigate("patching")} />
        <Stat label="Security compliance" value={c ? `${c.securityCompliancePct}%` : "—"} tone={c && c.securityCompliancePct < 100 ? "warn" : "good"} hint={c ? `${c.devicesMissingCritical} missing critical` : null} onClick={() => onNavigate("patching")} />
        <Stat label="Reboot needed" value={counts.reboot_required} tone={counts.reboot_required ? "warn" : "default"} onClick={() => onNavigate("devices")} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Recent alerts" actions={<button className="text-xs text-blue-600" onClick={() => onNavigate("alerts")}>All alerts</button>} bodyClass="p-0">
          <ErrorNote error={recent.error} />
          {recent.loading && !recent.data ? <Loading /> : !recent.data?.length ? <Empty>No alerts.</Empty> : (
            <div className="divide-y divide-border">
              {recent.data.map((e) => (
                <div key={e.id} className="px-4 py-2 flex items-start gap-3">
                  <SevBadge severity={e.severity} />
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm truncate ${e.read ? "text-muted-foreground" : "font-medium"}`}>{e.title}</div>
                    <div className="text-xs text-muted-foreground truncate">{e.deviceName} · {e.tenantName} · {EVENT_TYPES[e.type] || e.reportedBy}</div>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">{timeAgo(e.date)}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Needs attention" bodyClass="p-0">
          {!attention.length ? <Empty>Nothing needs attention.</Empty> : (
            <div className="divide-y divide-border">
              {attention.map((d) => (
                <button key={d.id} onClick={() => onSelectDevice(d)} className="w-full text-left px-4 py-2 flex items-center gap-3 hover:bg-muted/50">
                  <OnlineDot online={d.online} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{d.deviceName}</div>
                    <div className="text-xs text-muted-foreground truncate">{d.tenantName}</div>
                  </div>
                  <div className="text-xs text-right space-x-1">
                    {d.rebootRequired && <span className="text-amber-600">Reboot needed</span>}
                    {!d.authorized && <span className="text-red-600">Not authorised</span>}
                    {d.online && (d.cpuUsage ?? 0) > 90 && <span className="text-red-600">CPU {d.cpuUsage}%</span>}
                    {d.online && (d.ramUsage ?? 0) > 90 && <span className="text-red-600">RAM {d.ramUsage}%</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Tenants" bodyClass="p-0">
          {!byTenant.length ? <Empty>No devices yet.</Empty> : (
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-muted-foreground text-left border-b border-border">
                <th className="px-4 py-2 font-medium">Tenant</th><th className="px-2 py-2 font-medium">Devices</th><th className="px-2 py-2 font-medium">Online</th><th className="px-2 py-2 font-medium">Updates pending</th><th className="px-2 py-2 font-medium">Reboot</th>
              </tr></thead>
              <tbody>{byTenant.map((t) => (
                <tr key={t.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-1.5">{t.name}</td><td className="px-2">{t.total}</td>
                  <td className="px-2 text-emerald-600">{t.online}</td><td className="px-2">{t.updates || "—"}</td><td className="px-2">{t.reboot || "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Panel>

        <Panel title="Longest offline" bodyClass="p-0">
          {!stale.length ? <Empty>Every device is online.</Empty> : (
            <div className="divide-y divide-border">
              {stale.map((d) => (
                <button key={d.id} onClick={() => onSelectDevice(d)} className="w-full text-left px-4 py-2 flex items-center gap-3 hover:bg-muted/50">
                  <OnlineDot online={false} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm truncate">{d.deviceName}</div>
                    <div className="text-xs text-muted-foreground truncate">{d.tenantName} · {platformLabel(d.platform)}</div>
                  </div>
                  <span className="text-xs text-muted-foreground">{timeAgo(d.lastAccess)}</span>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
