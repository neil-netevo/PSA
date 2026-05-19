import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Mail, Loader2, CheckCircle2, XCircle, UserPlus, Info, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROLES, ROLE_DEFAULTS } from "./RolePermissionsMatrix";

const ROLE_DESCRIPTIONS = {
  "Super Admin": "Unrestricted access to everything — highest privilege level",
  Admin: "Full access to all modules and settings",
  Manager: "Access to most modules, no settings or security",
  Technician: "Clients, tickets, assets, RMM and security",
  Billing: "Financial modules: invoices, quotes, EPOS",
  ReadOnly: "View-only access to most modules",
  EPOS: "EPOS terminal access only",
};

const ROLE_COLORS = {
  "Super Admin": "bg-yellow-500/10 text-yellow-600 border-yellow-500/20",
  Admin: "bg-red-500/10 text-red-600 border-red-500/20",
  Manager: "bg-purple-500/10 text-purple-600 border-purple-500/20",
  Technician: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  Billing: "bg-green-500/10 text-green-600 border-green-500/20",
  ReadOnly: "bg-slate-500/10 text-slate-600 border-slate-500/20",
  EPOS: "bg-orange-500/10 text-orange-600 border-orange-500/20",
};

export { ROLE_COLORS };

export default function InviteUserPanel({ onInvited }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Technician");
  const [passwordPolicy, setPasswordPolicy] = useState("must_change"); // "must_change" | "fixed"
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);
  const [msg, setMsg] = useState("");

  const handleInvite = async () => {
    if (!email) return;
    setLoading(true);
    setStatus(null);
    try {
      await base44.users.inviteUser(email, (role === "Admin" || role === "Super Admin") ? "admin" : "user");
      await base44.entities.UserPermission.create({
        user_email: email,
        role,
        permissions: ROLE_DEFAULTS[role] || {},
        password_policy: passwordPolicy,
      });
      setStatus("success");
      setMsg(`Invitation sent to ${email}${passwordPolicy === "must_change" ? " — they will be asked to set their own password" : ""}`);
      setEmail("");
      setRole("Technician");
      setPasswordPolicy("must_change");
      onInvited?.();
    } catch (err) {
      setStatus("error");
      setMsg(err.message || "Failed to send invitation");
    }
    setLoading(false);
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-6 space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-xl bg-blue-500/10 flex items-center justify-center">
          <UserPlus className="h-5 w-5 text-blue-500" />
        </div>
        <div>
          <h3 className="font-semibold text-foreground text-sm">Invite Team Member</h3>
          <p className="text-xs text-muted-foreground">They'll receive an email to join NexusOps</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Input
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="colleague@company.com"
          className="flex-1"
          onKeyDown={e => e.key === "Enter" && handleInvite()}
        />
        <select
          value={role}
          onChange={e => setRole(e.target.value)}
          className="rounded-lg bg-background border border-input text-foreground text-sm px-3 py-2 min-w-36"
        >
          {ROLES.map(r => <option key={r} value={r}>{r}</option>)}

        </select>
        <Button onClick={handleInvite} disabled={loading || !email} className="bg-blue-600 hover:bg-blue-700 gap-2">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Mail className="h-4 w-4" /> Send Invite</>}
        </Button>
      </div>

      {/* Password policy + role hint row */}
      <div className="flex flex-col sm:flex-row gap-3">
        {/* Password policy */}
        <div className="flex items-center gap-2 bg-muted/40 rounded-lg px-3 py-2.5 flex-1">
          <KeyRound className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
          <span className="text-xs text-muted-foreground font-medium mr-1">Password:</span>
          <div className="flex gap-2">
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="radio"
                name="passwordPolicy"
                value="must_change"
                checked={passwordPolicy === "must_change"}
                onChange={() => setPasswordPolicy("must_change")}
                className="accent-blue-500"
              />
              <span className={passwordPolicy === "must_change" ? "text-foreground font-medium" : "text-muted-foreground"}>User sets own password</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="radio"
                name="passwordPolicy"
                value="fixed"
                checked={passwordPolicy === "fixed"}
                onChange={() => setPasswordPolicy("fixed")}
                className="accent-blue-500"
              />
              <span className={passwordPolicy === "fixed" ? "text-foreground font-medium" : "text-muted-foreground"}>Fixed (admin-set)</span>
            </label>
          </div>
        </div>

        {/* Role description hint */}
        <div className="flex items-start gap-2 bg-muted/40 rounded-lg px-3 py-2.5 flex-1">
          <Info className="h-3.5 w-3.5 text-muted-foreground mt-0.5 flex-shrink-0" />
          <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{role}:</span> {ROLE_DESCRIPTIONS[role]}</p>
        </div>
      </div>

      {status && (
        <div className={`flex items-center gap-2 p-3 rounded-xl text-sm font-medium ${status === "success" ? "bg-green-500/10 text-green-600" : "bg-red-500/10 text-red-600"}`}>
          {status === "success" ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
          {msg}
        </div>
      )}
    </div>
  );
}