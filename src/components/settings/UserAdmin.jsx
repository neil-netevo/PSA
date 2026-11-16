import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { UserPlus, Shield, Trash2, Mail, CheckCircle2, XCircle, Loader2, ChevronDown, ChevronUp, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ROLES = ["Admin", "Technician", "Manager", "Billing", "ReadOnly", "EPOS"];

// Chat is a separate permission outside the MODULES array
const MODULES = [
  { key: "dashboard", label: "Dashboard" },
  { key: "clients", label: "Clients" },
  { key: "tickets", label: "Tickets" },
  { key: "assets", label: "Assets" },
  { key: "rmm", label: "RMM" },
  { key: "products", label: "Products" },
  { key: "epos", label: "EPOS" },
  { key: "quotes", label: "Quotes" },
  { key: "invoices", label: "Invoices" },
  { key: "contracts", label: "Contracts" },
  { key: "parts_orders", label: "Parts Orders" },
  { key: "crm", label: "CRM" },
  { key: "recurring", label: "Recurring" },
  { key: "reports", label: "Reports" },
  { key: "calendar", label: "Calendar" },
  { key: "vendors", label: "Vendors" },
  { key: "campaigns", label: "Campaigns" },
  { key: "security", label: "Security / Vault" },
  { key: "users", label: "Users" },
  { key: "settings", label: "Settings" },
  { key: "missed_calls", label: "Missed Calls" },
  { key: "notifications", label: "Notifications" },
  { key: "ai_analyst", label: "AI Analyst" },
  { key: "security_posture", label: "Security Posture" },
];

const ROLE_DEFAULTS = {
  Admin:      { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:true, epos:true, quotes:true, invoices:true, contracts:true, parts_orders:true, crm:true, recurring:true, reports:true, calendar:true, vendors:true, campaigns:true, security:true, users:true, settings:true, missed_calls:true, notifications:true, ai_analyst:true, security_posture:true },
  Manager:    { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:true, epos:false, quotes:true, invoices:true, contracts:true, parts_orders:true, crm:true, recurring:true, reports:true, calendar:true, vendors:true, campaigns:true, security:false, users:false, settings:false, missed_calls:true, notifications:true, ai_analyst:true, security_posture:true },
  Technician: { dashboard:true, clients:true, tickets:true, assets:true, rmm:true, products:false, epos:false, quotes:false, invoices:false, contracts:false, parts_orders:false, crm:false, recurring:false, reports:false, calendar:true, vendors:false, campaigns:false, security:true, users:false, settings:false, missed_calls:true, notifications:true, ai_analyst:false, security_posture:true },
  Billing:    { dashboard:true, clients:true, tickets:false, assets:false, rmm:false, products:true, epos:true, quotes:true, invoices:true, contracts:true, parts_orders:true, crm:false, recurring:true, reports:true, calendar:false, vendors:true, campaigns:false, security:false, users:false, settings:false, missed_calls:false, notifications:false, ai_analyst:true, security_posture:false },
  ReadOnly:   { dashboard:true, clients:true, tickets:true, assets:true, rmm:false, products:true, epos:false, quotes:true, invoices:true, contracts:true, parts_orders:false, crm:true, recurring:true, reports:true, calendar:true, vendors:false, campaigns:false, security:false, users:false, settings:false, missed_calls:false, notifications:false, ai_analyst:false, security_posture:false },
  EPOS:       { dashboard:false, clients:false, tickets:false, assets:false, rmm:false, products:false, epos:true, quotes:false, invoices:false, contracts:false, parts_orders:false, crm:false, recurring:false, reports:false, calendar:false, vendors:false, campaigns:false, security:false, users:false, settings:false, missed_calls:false, notifications:false, ai_analyst:false, security_posture:false },
};

const ROLE_COLORS = {
  Admin: "bg-red-500/20 text-red-600 border-red-500/30",
  Manager: "bg-purple-500/20 text-purple-600 border-purple-500/30",
  Technician: "bg-blue-500/20 text-blue-600 border-blue-500/30",
  Billing: "bg-green-500/20 text-green-600 border-green-500/30",
  ReadOnly: "bg-slate-500/20 text-slate-600 border-slate-500/30",
  EPOS: "bg-orange-500/20 text-orange-600 border-orange-500/30",
};

export default function UserAdmin() {
  const [users, setUsers] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("Technician");
  const [inviting, setInviting] = useState(false);
  const [inviteStatus, setInviteStatus] = useState(null); // null | "success" | "error"
  const [inviteMsg, setInviteMsg] = useState("");
  const [expandedUser, setExpandedUser] = useState(null);

  const [unauthorized, setUnauthorized] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const user = await base44.auth.me();
      // Admins can always access user management
      if (user?.role !== "admin") {
        setUnauthorized(true);
        setLoading(false);
        return;
      }
      const [u, p] = await Promise.all([
        base44.entities.User.list(),
        base44.entities.UserPermission.list(),
      ]);
      setUsers(u);
      setPermissions(p);
    } catch (err) {
      // Allow admins through even if data load fails
      const user = await base44.auth.me().catch(() => null);
      if (user?.role !== "admin") {
        setUnauthorized(true);
      }
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const getPermission = (email) => permissions.find(p => p.user_email === email);

  const handleRoleChange = async (user, newRole) => {
    const perm = getPermission(user.email);
    const modulePerms = ROLE_DEFAULTS[newRole] || {};
    if (perm?.id) {
      await base44.entities.UserPermission.update(perm.id, { role: newRole, permissions: modulePerms });
    } else {
      await base44.entities.UserPermission.create({ user_email: user.email, role: newRole, permissions: modulePerms });
    }
    const p = await base44.entities.UserPermission.list();
    setPermissions(p);
  };

  const handleModuleToggle = async (user, moduleKey, value) => {
    const perm = getPermission(user.email);
    const currentPerms = perm?.permissions || {};
    const updated = { ...currentPerms, [moduleKey]: value };
    if (perm?.id) {
      await base44.entities.UserPermission.update(perm.id, { permissions: updated });
    } else {
      await base44.entities.UserPermission.create({ user_email: user.email, role: "Technician", permissions: updated });
    }
    const p = await base44.entities.UserPermission.list();
    setPermissions(p);
  };

  const handleInvite = async () => {
    if (!inviteEmail) return;
    setInviting(true);
    setInviteStatus(null);
    try {
      await base44.users.inviteUser(inviteEmail, inviteRole === "Admin" ? "admin" : "user");
      // Store role in UserPermission
      await base44.entities.UserPermission.create({
        user_email: inviteEmail,
        role: inviteRole,
        permissions: ROLE_DEFAULTS[inviteRole] || {},
      });
      setInviteStatus("success");
      setInviteMsg(`Invitation sent to ${inviteEmail}`);
      setInviteEmail("");
      setInviteRole("Technician");
      load();
    } catch (err) {
      setInviteStatus("error");
      setInviteMsg(err.message || "Failed to send invitation");
    }
    setInviting(false);
  };

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
    </div>
  );

  if (unauthorized) return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Shield className="h-10 w-10 text-muted-foreground mb-3" />
      <p className="text-foreground font-semibold">Access Restricted</p>
      <p className="text-sm text-muted-foreground mt-1">Only administrators can manage users and permissions.</p>
    </div>
  );

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1">
          <Shield className="h-5 w-5 text-primary" /> User Administration
        </h2>
        <p className="text-sm text-muted-foreground">Manage team members, roles, and module access permissions.</p>
      </div>

      {/* Invite User */}
      <div className="bg-card border border-border rounded-xl p-5">
        <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2"><UserPlus className="h-4 w-4 text-primary" /> Invite New User</h3>
        <div className="flex gap-3 flex-wrap">
          <Input
            value={inviteEmail}
            onChange={e => setInviteEmail(e.target.value)}
            placeholder="email@company.com"
            className="flex-1 min-w-48"
            onKeyDown={e => e.key === "Enter" && handleInvite()}
          />
          <select
            value={inviteRole}
            onChange={e => setInviteRole(e.target.value)}
            className="rounded-md bg-background border border-input text-foreground text-sm px-3 py-2"
          >
            {ROLES.map(r => <option key={r}>{r}</option>)}
          </select>
          <Button onClick={handleInvite} disabled={inviting || !inviteEmail} className="bg-primary hover:bg-primary/90">
            {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Mail className="h-4 w-4 mr-1" /> Send Invite</>}
          </Button>
        </div>
        {inviteStatus && (
          <div className={`flex items-center gap-2 mt-3 p-2 rounded-lg text-sm ${inviteStatus === "success" ? "bg-green-500/20 text-green-400" : "bg-red-500/20 text-red-400"}`}>
            {inviteStatus === "success" ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            {inviteMsg}
          </div>
        )}
      </div>

      {/* Role Legend */}
      <div className="flex flex-wrap gap-2">
        {ROLES.map(r => (
          <span key={r} className={`px-2 py-1 rounded-full text-xs border font-medium ${ROLE_COLORS[r]}`}>{r}</span>
        ))}
      </div>

      {/* Users List */}
      <div className="space-y-2">
        {users.map(user => {
          const perm = getPermission(user.email);
          const role = perm?.role || user.role || "Technician";
          const modulePerms = perm?.permissions || ROLE_DEFAULTS[role] || {};
          const isExpanded = expandedUser === user.id;

          return (
            <div key={user.id} className="bg-card border border-border rounded-xl overflow-hidden">
              <div className="flex items-center gap-4 p-4">
                <div className="h-9 w-9 rounded-full bg-primary/20 flex items-center justify-center text-primary font-semibold text-sm flex-shrink-0">
                  {(user.full_name || user.email || "?")[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground truncate">{user.full_name || "—"}</p>
                  <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                </div>
                <select
                  value={role}
                  onChange={e => handleRoleChange(user, e.target.value)}
                  className={`rounded-lg text-xs font-medium px-2 py-1 border cursor-pointer ${ROLE_COLORS[role] || "bg-muted text-muted-foreground border-border"} bg-transparent`}
                >
                  {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                <button
                  onClick={() => setExpandedUser(isExpanded ? null : user.id)}
                  className="text-muted-foreground hover:text-foreground p-1 rounded"
                >
                  {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
              </div>

              {isExpanded && (
                <div className="border-t border-border px-4 py-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-1">
                    <Lock className="h-3 w-3" /> Module Access
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {MODULES.map(mod => {
                      const allowed = modulePerms[mod.key] ?? (ROLE_DEFAULTS[role]?.[mod.key] ?? false);
                      return (
                        <label key={mod.key} className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer border text-xs font-medium transition-colors ${allowed ? "bg-primary/10 border-primary/30 text-primary" : "bg-muted border-border text-muted-foreground"}`}>
                          <input
                            type="checkbox"
                            checked={allowed}
                            onChange={e => handleModuleToggle(user, mod.key, e.target.checked)}
                            className="hidden"
                          />
                          <div className={`h-3 w-3 rounded-sm border flex items-center justify-center flex-shrink-0 ${allowed ? "bg-primary border-primary" : "border-border"}`}>
                            {allowed && <div className="h-1.5 w-1.5 bg-white rounded-sm" />}
                          </div>
                          {mod.label}
                        </label>
                      );
                    })}
                  </div>
                  {/* Chat Permission */}
                  <div className="mt-3 pt-3 border-t border-border">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Chat Access</p>
                    <label className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer border text-xs font-medium transition-colors w-fit ${perm?.chat_enabled !== false ? "bg-primary/10 border-primary/30 text-primary" : "bg-muted border-border text-muted-foreground"}`}
                      onClick={async () => {
                        const newVal = perm?.chat_enabled === false ? true : false;
                        if (perm?.id) {
                          await base44.entities.UserPermission.update(perm.id, { chat_enabled: newVal });
                        } else {
                          await base44.entities.UserPermission.create({ user_email: user.email, role, chat_enabled: newVal });
                        }
                        const p = await base44.entities.UserPermission.list();
                        setPermissions(p);
                      }}>
                      <div className={`h-3 w-3 rounded-sm border flex items-center justify-center flex-shrink-0 ${perm?.chat_enabled !== false ? "bg-primary border-primary" : "border-border"}`}>
                        {perm?.chat_enabled !== false && <div className="h-1.5 w-1.5 bg-white rounded-sm" />}
                      </div>
                      Internal Chat Enabled
                    </label>
                  </div>

                  <div className="flex gap-2 mt-3">
                    <Button size="sm" variant="outline" className="text-xs"
                      onClick={async () => {
                        const newPerms = {};
                        MODULES.forEach(mod => newPerms[mod.key] = true);
                        const perm = getPermission(user.email);
                        if (perm?.id) {
                          await base44.entities.UserPermission.update(perm.id, { permissions: newPerms });
                        } else {
                          await base44.entities.UserPermission.create({ user_email: user.email, role, permissions: newPerms });
                        }
                        const p = await base44.entities.UserPermission.list();
                        setPermissions(p);
                      }}>
                      Grant All
                    </Button>
                    <Button size="sm" variant="outline" className="text-xs"
                      onClick={async () => {
                        const newPerms = {};
                        MODULES.forEach(mod => newPerms[mod.key] = false);
                        const perm = getPermission(user.email);
                        if (perm?.id) {
                          await base44.entities.UserPermission.update(perm.id, { permissions: newPerms });
                        } else {
                          await base44.entities.UserPermission.create({ user_email: user.email, role, permissions: newPerms });
                        }
                        const p = await base44.entities.UserPermission.list();
                        setPermissions(p);
                      }}>
                      Revoke All
                    </Button>
                    <Button size="sm" variant="outline" className="text-xs"
                      onClick={() => handleRoleChange(user, role)}>
                      Reset to Role Defaults
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}