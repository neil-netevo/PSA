import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronDown, ChevronUp, Lock, RotateCcw, CheckSquare, Square, Pencil, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MODULES, ROLES, ROLE_DEFAULTS } from "./RolePermissionsMatrix";
import { ROLE_COLORS } from "./InviteUserPanel";

const ROLE_ICONS = {
  Admin: "👑",
  Manager: "🔷",
  Technician: "🔧",
  Billing: "💳",
  ReadOnly: "👁️",
  EPOS: "🏪",
};

export default function UserCard({ user, permission, onRefresh, currentUserEmail }) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingUsername, setEditingUsername] = useState(false);
  const [usernameVal, setUsernameVal] = useState(user.username || "");

  const saveUsername = async () => {
    setSaving(true);
    await base44.entities.User.update(user.id, { username: usernameVal.trim() });
    setEditingUsername(false);
    await onRefresh();
    setSaving(false);
  };

  const role = permission?.role || user.role || "Technician";
  const modulePerms = permission?.permissions || ROLE_DEFAULTS[role] || {};
  const isSelf = user.email === currentUserEmail;

  const updatePermission = async (data) => {
    setSaving(true);
    if (permission?.id) {
      await base44.entities.UserPermission.update(permission.id, data);
    } else {
      await base44.entities.UserPermission.create({ user_email: user.email, role, permissions: ROLE_DEFAULTS[role] || {}, ...data });
    }
    await onRefresh();
    setSaving(false);
  };

  const handleRoleChange = async (newRole) => {
    await updatePermission({ role: newRole, permissions: ROLE_DEFAULTS[newRole] || {} });
  };

  const handleModuleToggle = async (key, value) => {
    await updatePermission({ permissions: { ...modulePerms, [key]: value } });
  };

  const handleGrantAll = async () => {
    const all = {};
    MODULES.forEach(m => { all[m.key] = true; });
    await updatePermission({ permissions: all });
  };

  const handleRevokeAll = async () => {
    const none = {};
    MODULES.forEach(m => { none[m.key] = false; });
    await updatePermission({ permissions: none });
  };

  const handleResetDefaults = async () => {
    await updatePermission({ permissions: ROLE_DEFAULTS[role] || {} });
  };

  const allowedCount = MODULES.filter(m => modulePerms[m.key]).length;

  const avatarColors = ["bg-blue-500", "bg-purple-500", "bg-green-500", "bg-orange-500", "bg-pink-500", "bg-cyan-500"];
  const avatarColor = avatarColors[user.email?.charCodeAt(0) % avatarColors.length] || "bg-blue-500";
  const initials = (user.full_name || user.email || "?").slice(0, 2).toUpperCase();

  return (
    <div className={`bg-card border rounded-2xl overflow-hidden transition-all ${saving ? "opacity-60 pointer-events-none" : ""} ${expanded ? "border-blue-500/30 shadow-md shadow-blue-500/5" : "border-border"}`}>
      {/* Header row */}
      <div className="flex items-center gap-4 p-4">
        <div className={`h-10 w-10 rounded-xl ${avatarColor}/20 flex items-center justify-center text-sm font-bold flex-shrink-0`}
          style={{ color: `var(--tw-ring-color)` }}>
          <span className={`${avatarColor} bg-opacity-0 text-white w-full h-full flex items-center justify-center rounded-xl ${avatarColor.replace('bg-', 'bg-')}`}
            style={{ background: 'transparent' }}>
            <span className={`font-semibold text-sm ${avatarColor.replace('bg-', 'text-')}`}>{initials}</span>
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-foreground text-sm truncate">{user.full_name || "Unnamed User"}</p>
            {isSelf && <span className="text-xs bg-blue-500/10 text-blue-500 px-1.5 py-0.5 rounded font-medium">You</span>}
          </div>
          <p className="text-xs text-muted-foreground truncate">{user.email}</p>
          <div className="flex items-center gap-1 mt-0.5">
            {editingUsername ? (
              <>
                <Input
                  value={usernameVal}
                  onChange={e => setUsernameVal(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") saveUsername(); if (e.key === "Escape") setEditingUsername(false); }}
                  placeholder="Display name (e.g. Neil)"
                  className="h-6 text-xs px-2 w-32"
                  autoFocus
                />
                <button onClick={saveUsername} className="text-green-500 hover:text-green-600"><Check className="h-3.5 w-3.5" /></button>
                <button onClick={() => { setEditingUsername(false); setUsernameVal(user.username || ""); }} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
              </>
            ) : (
              <button onClick={() => setEditingUsername(true)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
                <Pencil className="h-3 w-3" />
                <span>{user.username ? `"${user.username}"` : "Set display name"}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-xs text-muted-foreground hidden sm:block">{allowedCount}/{MODULES.length} modules</span>
          <select
            value={role}
            onChange={e => handleRoleChange(e.target.value)}
            className={`rounded-lg text-xs font-medium px-2 py-1.5 border cursor-pointer ${ROLE_COLORS[role] || "bg-muted text-muted-foreground border-border"}`}
          >
            {ROLES.map(r => <option key={r} value={r}>{ROLE_ICONS[r]} {r}</option>)}
          </select>
          <button
            onClick={() => setExpanded(p => !p)}
            className="h-7 w-7 rounded-lg bg-muted hover:bg-muted/80 flex items-center justify-center text-muted-foreground transition-colors"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Module permissions panel */}
      {expanded && (
        <div className="border-t border-border bg-muted/20 px-4 py-4 space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Lock className="h-3 w-3" /> Module Access
            </p>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1" onClick={handleGrantAll}>
                <CheckSquare className="h-3 w-3" /> All
              </Button>
              <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1" onClick={handleRevokeAll}>
                <Square className="h-3 w-3" /> None
              </Button>
              <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1" onClick={handleResetDefaults}>
                <RotateCcw className="h-3 w-3" /> Reset
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
            {MODULES.map(mod => {
              const allowed = modulePerms[mod.key] ?? (ROLE_DEFAULTS[role]?.[mod.key] ?? false);
              return (
                <button
                  key={mod.key}
                  onClick={() => handleModuleToggle(mod.key, !allowed)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition-all text-left ${
                    allowed
                      ? "bg-blue-500/10 border-blue-500/30 text-blue-600 hover:bg-blue-500/20"
                      : "bg-background border-border text-muted-foreground hover:border-muted-foreground/40"
                  }`}
                >
                  <div className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${allowed ? "bg-blue-500" : "bg-muted-foreground/30"}`} />
                  {mod.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}