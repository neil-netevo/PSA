import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Shield, Save, Lock, Clock, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULTS = {
  session_timeout_minutes: 60,
  max_login_attempts: 5,
  lockout_duration_minutes: 15,
  require_strong_password: true,
  min_password_length: 8,
  password_expiry_days: 0,
  idle_logout_minutes: 30,
  require_2fa_admin: false,
  allow_remember_device: true,
  login_banner: "",
};

export default function SecuritySettings() {
  const [cfg, setCfg] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [settingId, setSettingId] = useState(null);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "security_policy" }).then(rows => {
      if (rows[0]) {
        setSettingId(rows[0].id);
        try { setCfg({ ...DEFAULTS, ...JSON.parse(rows[0].value) }); } catch (_) {}
      }
      setLoading(false);
    });
  }, []);

  const set = (field, value) => setCfg(prev => ({ ...prev, [field]: value }));

  const save = async () => {
    setSaving(true);
    const val = JSON.stringify(cfg);
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, { value: val });
    } else {
      const r = await base44.entities.AppSetting.create({ key: "security_policy", category: "security", value: val });
      setSettingId(r.id);
    }
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  if (loading) return <div className="flex justify-center py-8"><div className="h-6 w-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Login Security &amp; Policy</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Configure password rules, session timeouts and access controls.</p>
        </div>
        <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white gap-2">
          <Save className="h-4 w-4" />
          {saved ? "Saved!" : saving ? "Saving..." : "Save Policy"}
        </Button>
      </div>

      {/* Session Security */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <Clock className="h-4 w-4 text-blue-500" />
          <h3 className="text-sm font-semibold text-foreground">Session &amp; Timeout</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Session Timeout (mins)</label>
            <Input type="number" min={5} value={cfg.session_timeout_minutes} onChange={e => set("session_timeout_minutes", parseInt(e.target.value))} className="text-sm" />
            <p className="text-xs text-muted-foreground mt-1">0 = no timeout</p>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Idle Auto-Logout (mins)</label>
            <Input type="number" min={0} value={cfg.idle_logout_minutes} onChange={e => set("idle_logout_minutes", parseInt(e.target.value))} className="text-sm" />
            <p className="text-xs text-muted-foreground mt-1">0 = disabled</p>
          </div>
          <div className="flex flex-col justify-center">
            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input type="checkbox" checked={cfg.allow_remember_device} onChange={e => set("allow_remember_device", e.target.checked)} />
              Allow "Remember this device"
            </label>
          </div>
        </div>
      </div>

      {/* Password Policy */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <Lock className="h-4 w-4 text-blue-500" />
          <h3 className="text-sm font-semibold text-foreground">Password Policy</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Min Password Length</label>
            <Input type="number" min={6} max={32} value={cfg.min_password_length} onChange={e => set("min_password_length", parseInt(e.target.value))} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Password Expiry (days)</label>
            <Input type="number" min={0} value={cfg.password_expiry_days} onChange={e => set("password_expiry_days", parseInt(e.target.value))} className="text-sm" />
            <p className="text-xs text-muted-foreground mt-1">0 = never expires</p>
          </div>
          <div className="flex flex-col justify-center gap-2">
            <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
              <input type="checkbox" checked={cfg.require_strong_password} onChange={e => set("require_strong_password", e.target.checked)} />
              Require strong password
            </label>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Strong passwords require uppercase, lowercase, number and symbol.</p>
      </div>

      {/* Account Lockout */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <AlertTriangle className="h-4 w-4 text-yellow-500" />
          <h3 className="text-sm font-semibold text-foreground">Account Lockout</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Max Failed Login Attempts</label>
            <Input type="number" min={1} max={20} value={cfg.max_login_attempts} onChange={e => set("max_login_attempts", parseInt(e.target.value))} className="text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Lockout Duration (mins)</label>
            <Input type="number" min={1} value={cfg.lockout_duration_minutes} onChange={e => set("lockout_duration_minutes", parseInt(e.target.value))} className="text-sm" />
          </div>
        </div>
      </div>

      {/* 2FA */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Shield className="h-4 w-4 text-blue-500" />
          <h3 className="text-sm font-semibold text-foreground">Two-Factor Authentication</h3>
        </div>
        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input type="checkbox" checked={cfg.require_2fa_admin} onChange={e => set("require_2fa_admin", e.target.checked)} />
          Require 2FA for Admin accounts
        </label>
      </div>

      {/* Login Banner */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Login Banner / Notice</h3>
        <textarea
          value={cfg.login_banner}
          onChange={e => set("login_banner", e.target.value)}
          placeholder="Optional message shown on the login screen (e.g. 'Authorised users only')"
          rows={3}
          className="w-full rounded-md border border-input bg-background text-sm px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>
    </div>
  );
}