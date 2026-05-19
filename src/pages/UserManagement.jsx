import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Users, Shield, Loader2, RefreshCw, Table, LayoutGrid, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import InviteUserPanel from "@/components/usermgmt/InviteUserPanel";
import UserCard from "@/components/usermgmt/UserCard";
import RolePermissionsMatrix from "@/components/usermgmt/RolePermissionsMatrix";
import { ROLES } from "@/components/usermgmt/RolePermissionsMatrix";
import { ROLE_COLORS } from "@/components/usermgmt/InviteUserPanel";

const ROLE_STATS_CONFIG = [
  { role: "Super Admin", color: "text-yellow-600", bg: "bg-yellow-500/10", border: "border-yellow-500/20" },
  { role: "Admin",      color: "text-red-600",    bg: "bg-red-500/10",    border: "border-red-500/20" },
  { role: "Manager",    color: "text-purple-600",  bg: "bg-purple-500/10", border: "border-purple-500/20" },
  { role: "Technician", color: "text-blue-600",    bg: "bg-blue-500/10",   border: "border-blue-500/20" },
  { role: "Billing",    color: "text-green-600",   bg: "bg-green-500/10",  border: "border-green-500/20" },
  { role: "ReadOnly",   color: "text-slate-600",   bg: "bg-slate-500/10",  border: "border-slate-500/20" },
  { role: "EPOS",       color: "text-orange-600",  bg: "bg-orange-500/10", border: "border-orange-500/20" },
];

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);
  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState("All");
  const [activeTab, setActiveTab] = useState("users"); // users | matrix
  const [currentUser, setCurrentUser] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const me = await base44.auth.me();
      setCurrentUser(me);
      const platformRole = (me?.role || "").toLowerCase();

      // Fetch permissions first so we can check the app-level role
      const p = await base44.entities.UserPermission.list();
      setPermissions(p);

      const myPerm = p.find(x => x.user_email === me?.email);
      const appRole = (myPerm?.role || "").toLowerCase();

      // Allow access if platform admin OR app role is Admin/Super Admin
      const allowed = platformRole === "admin" || appRole === "admin" || appRole === "super admin";
      if (!allowed) {
        setUnauthorized(true);
        setLoading(false);
        return;
      }

      const u = await base44.entities.User.list();
      setUsers(u);
    } catch {
      setUsers([]);
      setPermissions([]);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const getPermission = (email) => permissions.find(p => p.user_email === email);

  const getRoleForUser = (user) => {
    const perm = getPermission(user.email);
    return perm?.role || user.role || "Technician";
  };

  const filteredUsers = users.filter(u => {
    const matchSearch = !search || (u.full_name?.toLowerCase().includes(search.toLowerCase()) || u.email?.toLowerCase().includes(search.toLowerCase()));
    const matchRole = filterRole === "All" || getRoleForUser(u) === filterRole;
    return matchSearch && matchRole;
  });

  // Stats
  const roleCounts = {};
  ROLES.forEach(r => { roleCounts[r] = users.filter(u => getRoleForUser(u) === r).length; });

  if (unauthorized) return (
    <div className="flex flex-col items-center justify-center h-full py-24 text-center">
      <div className="h-16 w-16 rounded-2xl bg-red-500/10 flex items-center justify-center mb-4">
        <Shield className="h-8 w-8 text-red-500" />
      </div>
      <h2 className="text-lg font-semibold text-foreground">Access Restricted</h2>
      <p className="text-sm text-muted-foreground mt-1">Only administrators can manage users and permissions.</p>
    </div>
  );

  return (
    <div className="flex flex-col h-screen bg-background pb-[38px]">
      {/* Header */}
      <div className="border-b border-border bg-card px-6 py-5 flex-shrink-0">
        <div className="max-w-6xl mx-auto flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-primary to-primary flex items-center justify-center shadow-lg shadow-primary/20">
              <Users className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">User Management</h1>
              <p className="text-sm text-muted-foreground">{users.length} team member{users.length !== 1 ? "s" : ""} · Role-based access control</p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="gap-2" onClick={load} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        {/* Role stats strip */}
        <div className="grid grid-cols-3 sm:grid-cols-7 gap-3">
          {ROLE_STATS_CONFIG.map(({ role, color, bg, border }) => (
            <button
              key={role}
              onClick={() => setFilterRole(filterRole === role ? "All" : role)}
              className={`rounded-xl p-3 border text-center transition-all ${filterRole === role ? `${bg} ${border}` : "bg-card border-border hover:border-muted-foreground/30"}`}
            >
              <p className={`text-2xl font-bold ${filterRole === role ? color : "text-foreground"}`}>{roleCounts[role]}</p>
              <p className={`text-xs mt-0.5 font-medium ${filterRole === role ? color : "text-muted-foreground"}`}>{role}</p>
            </button>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-muted/50 p-1 rounded-xl w-fit">
          {[
            { id: "users", label: "Team Members", icon: LayoutGrid },
            { id: "matrix", label: "Permissions Matrix", icon: Table },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === id ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {activeTab === "users" && (
          <div className="space-y-5">
            {/* Invite panel */}
            <InviteUserPanel onInvited={load} />

            {/* Search + filter */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or email…" className="pl-9" />
              </div>
              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={() => setFilterRole("All")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${filterRole === "All" ? "bg-foreground text-background border-foreground" : "bg-card border-border text-muted-foreground hover:text-foreground"}`}
                >
                  All ({users.length})
                </button>
                {ROLES.map(r => roleCounts[r] > 0 && (
                  <button
                    key={r}
                    onClick={() => setFilterRole(filterRole === r ? "All" : r)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${filterRole === r ? ROLE_COLORS[r] : "bg-card border-border text-muted-foreground hover:text-foreground"}`}
                  >
                    {r} ({roleCounts[r]})
                  </button>
                ))}
              </div>
            </div>

            {/* Users list */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Users className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">No users found</p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredUsers.map(user => (
                  <UserCard
                    key={user.id}
                    user={user}
                    permission={getPermission(user.email)}
                    onRefresh={async () => {
                      const p = await base44.entities.UserPermission.list();
                      setPermissions(p);
                    }}
                    currentUserEmail={currentUser?.email}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "matrix" && (
          <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="font-semibold text-foreground text-sm">Role Permissions Matrix</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Default access granted per role. Individual permissions can be customised per user.</p>
            </div>
            <RolePermissionsMatrix />
          </div>
        )}
        </div>
      </div>
    </div>
  );
}