import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronDown, ChevronUp, Lock, RotateCcw, CheckSquare, Square, Pencil, Check, X, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MODULES, ROLES, ROLE_DEFAULTS } from "@/components/usermgmt/RolePermissionsMatrix";
import { ROLE_COLORS } from "@/components/usermgmt/InviteUserPanel";

const ROLE_ICONS = {
  "Super Admin": "⭐",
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
  const [editingInfo, setEditingInfo] = useState(false);
  const [expandedSubModules, setExpandedSubModules] = useState(null); // key of module whose sub-modules are shown
  const [infoVals, setInfoVals] = useState({
    full_name: user.full_name || "",
    username: user.username || "",
  });

  const saveInfo = async () => {
    setSaving(true);
    const updates = {};
    if (infoVals.full_name.trim()) updates.full_name = infoVals.full_name.trim();
    if (infoVals.username.trim()) updates.username = infoVals.username.trim();
    if (Object.keys(updates).length > 0) {
      await base44.entities.User.update(user.id, updates);
      Object.assign(user, updates);
    }
    setEditingInfo(false);
    await onRefresh();
    setSaving(false);
  };

  const cancelInfo = () => {
    setInfoVals({ full_name: user.full_name || "", username: user.username || "" });
    setEditingInfo(false);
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

  const handleSubModuleToggle = async (subKey, value) => {
    await updatePermission({ permissions: { ...modulePerms, [subKey]: value } });
  };

  const handleGrantAllSubModules = async (subModules) => {
    const updates = {};
    subModules.forEach(s => { updates[s.key] = true; });
    await updatePermission({ permissions: { ...modulePerms, ...updates } });
  };

  const handleRevokeAllSubModules = async (subModules) => {
    const updates = {};
    subModules.forEach(s => { updates[s.key] = false; });
    await updatePermission({ permissions: { ...modulePerms, ...updates } });
  };

  const avatarColors = ["bg-blue-500", "bg-purple-500", "bg-green-500", "bg-orange-500", "bg-pink-500", "bg-cyan-500"];
  const avatarColor = avatarColors[user.email?.charCodeAt(0) % avatarColors.length] || "bg-blue-500";
  const displayName = user.full_name || user.username || user.email || "?";
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <div className={`bg-card border rounded-2xl overflow-hidden transition-all ${saving ? "opacity-60 pointer-events-none" : ""} ${expanded ? "border-blue-500/30 shadow-md shadow-blue-500/5" : "border-border"}`}>
      {/* Header row */}
      <div className="flex items-center gap-4 p-4">
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0 ${avatarColor}`}>
          <span className="font-semibold text-sm text-white">{initials}</span>
        </div>

        <div className="flex-1 min-w-0">
          {editingInfo ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Input
                  value={infoVals.full_name}
                  onChange={e => setInfoVals(v => ({ ...v, full_name: e.target.value }))}
                  placeholder="Full name"
                  className="h-7 text-xs px-2 w-36"
                  autoFocus
                />
                <Input
                  value={infoVals.username}
                  onChange={e => setInfoVals(v => ({ ...v, username: e.target.value }))}
                  placeholder="Display name (e.g. Charlie)"
                  className="h-7 text-xs px-2 w-36"
                  onKeyDown={e => { if (e.key === "Enter") saveInfo(); if (e.key === "Escape") cancelInfo(); }}
                />
                <button onClick={saveInfo} className="text-green-500 hover:text-green-600 flex-shrink-0"><Check className="h-4 w-4" /></button>
                <button onClick={cancelInfo} className="text-muted-foreground hover:text-foreground flex-shrink-0"><X className="h-4 w-4" /></button>
              </div>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <p className="font-semibold text-foreground text-sm truncate">{user.full_name || <span className="text-muted-foreground italic">No name set</span>}</p>
                {isSelf && <span className="text-xs bg-blue-500/10 text-blue-500 px-1.5 py-0.5 rounded font-medium">You</span>}
              </div>
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
              <div className="flex items-center gap-1 mt-0.5">
                <button
                  onClick={() => setEditingInfo(true)}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Pencil className="h-3 w-3" />
                  <span>{user.username ? `"${user.username}"` : "Set display name"}</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <label
            className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg border ${user.role === "admin" || permission?.campaign_reviewer ? "bg-primary/10 border-primary/30 text-primary" : "border-border text-muted-foreground"} ${user.role === "admin" ? "cursor-default" : "cursor-pointer"}`}
            title={user.role === "admin" ? "Admins always review campaign posts" : "Can approve campaign posts and is notified when one is sent for review"}
          >
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-current"
              checked={user.role === "admin" || !!permission?.campaign_reviewer}
              disabled={user.role === "admin"}
              onChange={e => updatePermission({ campaign_reviewer: e.target.checked })}
            />
            Campaign reviewer
          </label>
          <span className="text-xs text-muted-foreground hidden sm:block">{allowedCount}/{MODULES.length} modules</span>
          <select
            value={role}
            onChange={e => handleRoleChange(e.target.value)}
            className={`rounded-lg text-xs font-medium px-2 py-1.5 border cursor-pointer ${ROLE_COLORS[role] || "bg-muted text-muted-foreground border-border"}`}
          >
            {ROLES.map(r => <option key={r} value={r}>{(ROLE_ICONS[r] ? ROLE_ICONS[r] + " " : "") + r}</option>)}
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
              const hasSubModules = mod.subModules && mod.subModules.length > 0;
              const isSubExpanded = expandedSubModules === mod.key;
              return (
                <div key={mod.key} className={hasSubModules && isSubExpanded ? "col-span-2 sm:col-span-3 lg:col-span-4 xl:col-span-5" : ""}>
                  <button
                    onClick={() => handleModuleToggle(mod.key, !allowed)}
                    onDoubleClick={() => hasSubModules && setExpandedSubModules(isSubExpanded ? null : mod.key)}
                    title={hasSubModules ? "Click to toggle · Double-click to manage sub-modules" : undefined}
                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition-all text-left ${
                      allowed
                        ? "bg-blue-500/10 border-blue-500/30 text-blue-600 hover:bg-blue-500/20"
                        : "bg-background border-border text-muted-foreground hover:border-muted-foreground/40"
                    } ${isSubExpanded ? "rounded-b-none border-b-0" : ""}`}
                  >
                    <div className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${allowed ? "bg-blue-500" : "bg-muted-foreground/30"}`} />
                    <span className="flex-1">{mod.label}</span>
                    {hasSubModules && (
                      <ChevronRight className={`h-3 w-3 flex-shrink-0 opacity-50 transition-transform ${isSubExpanded ? "rotate-90" : ""}`} />
                    )}
                  </button>

                  {hasSubModules && isSubExpanded && (
                    <div className="border border-blue-500/30 border-t-0 rounded-xl rounded-tl-none rounded-tr-none bg-blue-500/5 p-3 space-y-2">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider">{mod.label} — Sub-modules</p>
                        <div className="flex gap-1">
                          <button onClick={() => handleGrantAllSubModules(mod.subModules)} className="text-xs px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 border border-blue-500/20">All</button>
                          <button onClick={() => handleRevokeAllSubModules(mod.subModules)} className="text-xs px-2 py-0.5 rounded bg-background text-muted-foreground hover:bg-muted border border-border">None</button>
                          <button onClick={() => setExpandedSubModules(null)} className="text-xs px-2 py-0.5 rounded bg-background text-muted-foreground hover:bg-muted border border-border">Close</button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-1.5">
                        {mod.subModules.map(sub => {
                          const subAllowed = modulePerms[sub.key] ?? true;
                          return (
                            <button
                              key={sub.key}
                              onClick={() => handleSubModuleToggle(sub.key, !subAllowed)}
                              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all text-left ${
                                subAllowed
                                  ? "bg-blue-500/10 border-blue-500/30 text-blue-600 hover:bg-blue-500/20"
                                  : "bg-background border-border text-muted-foreground hover:border-muted-foreground/40"
                              }`}
                            >
                              <div className={`h-2 w-2 rounded-full flex-shrink-0 ${subAllowed ? "bg-blue-500" : "bg-muted-foreground/30"}`} />
                              {sub.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}