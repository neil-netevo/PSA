import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useModules } from "@/lib/modules";
import { useTheme } from "@/lib/ThemeContext";
import { Save, User, Palette, Layout, Type, Home, MessageSquare, Monitor, Lock, Loader2, CheckCircle2 } from "lucide-react";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const COLORS = [
  { key: "blue", label: "Blue", light: "217 91% 50%", dark: "217 91% 60%" },
  { key: "purple", label: "Purple", light: "259 89% 50%", dark: "259 89% 60%" },
  { key: "green", label: "Green", light: "142 76% 36%", dark: "142 76% 46%" },
  { key: "red", label: "Red", light: "0 84% 60%", dark: "0 84% 70%" },
  { key: "orange", label: "Orange", light: "29 89% 43%", dark: "29 89% 53%" },
  { key: "pink", label: "Pink", light: "330 81% 60%", dark: "330 81% 70%" },
  { key: "cyan", label: "Cyan", light: "188 94% 40%", dark: "188 94% 50%" },
];

export const FONT_SIZES = [
  { key: "xxs", label: "Smallest", base: "11px" },
  { key: "xs", label: "Extra Small", base: "12px" },
  { key: "sm", label: "Small", base: "13px" },
  { key: "md", label: "Medium (Default)", base: "14px" },
  { key: "lg", label: "Large", base: "16px" },
  { key: "xl", label: "Extra Large", base: "18px" },
];

const DEFAULT_SCREENS = [
  { path: "/", label: "Dashboard" },
  { path: "/tickets", label: "Tickets" },
  { path: "/clients", label: "Clients" },
  { path: "/calendar", label: "Calendar" },
  { path: "/invoices", label: "Invoices" },
  { path: "/quotes", label: "Quotes" },
  { path: "/assets", label: "Assets" },
  { path: "/rmm", label: "RMM" },
  { path: "/crm", label: "CRM" },
  { path: "/reports", label: "Reports" },
  { path: "/products", label: "Products" },
  { path: "/epos", label: "EPOS" },
];

const PANEL_FONT_SIZES = [
  { label: '10"', key: "xs" },
  { label: '14"', key: "sm" },
  { label: '15"', key: "md" },
  { label: '17"', key: "lg" },
  { label: '24"', key: "xl" },
  { label: '27"', key: "2xl" },
];

const DASHBOARD_VIEWS = [
  { key: "full", label: "Full Dashboard", desc: "All widgets visible" },
  { key: "compact", label: "Compact Dashboard", desc: "Condensed layout" },
];

export function applyFontSize(sizeKey) {
  const size = FONT_SIZES.find(f => f.key === sizeKey) || FONT_SIZES.find(f => f.key === "md");
  document.documentElement.style.fontSize = size.base;
}

/** Text size for this device (saved in this browser only, so phone and PC can differ). */
export function setDeviceFontSize(sizeKey) {
  try { localStorage.setItem("userFontSize", sizeKey); } catch { /* private mode */ }
  applyFontSize(sizeKey);
  window.dispatchEvent(new Event("userFontSize"));
}

export function restoreUserPreferences() {
  const fontSize = localStorage.getItem("userFontSize") || "md";
  applyFontSize(fontSize);
}

export default function UserProfileSettings() {
  const { theme, changeTheme, color, changeColor } = useTheme();
  const { pathOn } = useModules();
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({ full_name: "", email: "" });
  const [fontSize, setFontSize] = useState(() => localStorage.getItem("userFontSize") || "md");
  const [dashView, setDashView] = useState(() => localStorage.getItem("dashboardCompactView") === "true" ? "compact" : "full");
  const [defaultScreen, setDefaultScreen] = useState("/");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [chatColor, setChatColor] = useState("#3b82f6");
  const [permRecord, setPermRecord] = useState(null);
  const [userEmail, setUserEmail] = useState(() => null);
  const { prefs: ripPrefs, setPrefs: setRipPrefs } = useUserPreferences("rip_prefs", userEmail, { fontSize: "sm" });

  // Change password state
  const [pwForm, setPwForm] = useState({ current: "", next: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState(false);

  const CHAT_COLORS = [
    { hex: "#3b82f6", label: "Blue" },
    { hex: "#8b5cf6", label: "Purple" },
    { hex: "#10b981", label: "Green" },
    { hex: "#ef4444", label: "Red" },
    { hex: "#f97316", label: "Orange" },
    { hex: "#ec4899", label: "Pink" },
    { hex: "#06b6d4", label: "Cyan" },
    { hex: "#84cc16", label: "Lime" },
    { hex: "#f59e0b", label: "Amber" },
    { hex: "#6366f1", label: "Indigo" },
  ];

  useEffect(() => {
    base44.auth.me().then(async u => {
      setUser(u);
      setUserEmail(u?.email || null);
      setForm({ full_name: u?.full_name || "", email: u?.email || "" });
      setDefaultScreen(u?.default_screen || "/");
      if (u?.email) {
        const perms = await base44.entities.UserPermission.filter({ user_email: u.email }).catch(() => []);
        if (perms[0]) {
          setPermRecord(perms[0]);
          if (perms[0].chat_color) setChatColor(perms[0].chat_color);
        }
      }
    });
  }, []);

  const handleThemeChange = (themeMode) => {
    changeTheme(themeMode);
  };

  const handleColorChange = (colorName) => {
    changeColor(colorName);
  };

  const handleFontSizeChange = (key) => {
    setFontSize(key);
    setDeviceFontSize(key);
  };

  const handleDashViewChange = (key) => {
    setDashView(key);
    localStorage.setItem("dashboardCompactView", key === "compact" ? "true" : "false");
  };

  const handleDefaultScreenChange = (path) => {
    setDefaultScreen(path);
  };

  const handleChatColorChange = async (hex) => {
    setChatColor(hex);
    if (!user?.email) return;
    if (permRecord?.id) {
      await base44.entities.UserPermission.update(permRecord.id, { chat_color: hex }).catch(() => {});
    } else {
      const created = await base44.entities.UserPermission.create({ user_email: user.email, role: "Technician", chat_color: hex }).catch(() => null);
      if (created) setPermRecord(created);
    }
  };

  const saveChatPosition = async () => {
    if (!user?.email) return;
    const posData = localStorage.getItem("chatPosition");
    if (!posData) return;
    if (permRecord?.id) {
      await base44.entities.UserPermission.update(permRecord.id, { chat_position: posData }).catch(() => {});
    } else {
      const created = await base44.entities.UserPermission.create({ user_email: user.email, role: "Technician", chat_position: posData }).catch(() => null);
      if (created) setPermRecord(created);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    await base44.auth.updateMe({ full_name: form.full_name, default_screen: defaultScreen });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const changePassword = async () => {
    setPwError("");
    setPwSuccess(false);
    if (!pwForm.current || !pwForm.next || !pwForm.confirm) {
      setPwError("Please fill in all fields.");
      return;
    }
    if (pwForm.next.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }
    if (pwForm.next !== pwForm.confirm) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    if (!user?.id) {
      setPwError("Unable to identify your account. Please re-login and try again.");
      return;
    }
    setPwSaving(true);
    try {
      await base44.auth.changePassword({
        userId: user.id,
        currentPassword: pwForm.current,
        newPassword: pwForm.next,
      });
      setPwForm({ current: "", next: "", confirm: "" });
      setPwSuccess(true);
      setTimeout(() => setPwSuccess(false), 4000);
    } catch (err) {
      setPwError(err?.message || "Failed to change password. Please check your current password.");
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h2 className="text-lg font-semibold text-foreground">My Profile & Preferences</h2>

      {/* Profile Details */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <User className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Profile Details</h3>
        </div>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Display Name</label>
            <Input value={form.full_name} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} placeholder="Your name" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Email</label>
            <Input value={form.email} disabled className="opacity-60 cursor-not-allowed" />
            <p className="text-xs text-muted-foreground mt-1">Email cannot be changed here.</p>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Role</label>
            <Input value={user?.role || ""} disabled className="opacity-60 cursor-not-allowed" />
          </div>
        </div>
        <Button onClick={saveProfile} disabled={saving} className="mt-4 gap-2">
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : saved ? "Saved!" : "Save Profile"}
        </Button>
      </section>

      {/* Change Password */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Lock className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Change Password</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-3">Update the password you use to log in. You'll need to enter your current password to confirm.</p>
        <div className="space-y-3 max-w-md">
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Current Password</label>
            <Input type="password" value={pwForm.current} onChange={e => setPwForm(f => ({ ...f, current: e.target.value }))} placeholder="Enter current password" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">New Password</label>
            <Input type="password" value={pwForm.next} onChange={e => setPwForm(f => ({ ...f, next: e.target.value }))} placeholder="At least 8 characters" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground block mb-1">Confirm New Password</label>
            <Input type="password" value={pwForm.confirm} onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))} placeholder="Re-enter new password" />
          </div>
          {pwError && <p className="text-xs text-red-500">{pwError}</p>}
          {pwSuccess && <p className="text-xs text-green-600 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Password changed successfully.</p>}
          <Button onClick={changePassword} disabled={pwSaving} className="gap-2">
            {pwSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            {pwSaving ? "Updating..." : "Update Password"}
          </Button>
        </div>
      </section>

      {/* Light / Dark Mode */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Palette className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Light / Dark Mode</h3>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => handleThemeChange('light')}
            className={`flex flex-col items-center p-4 rounded-xl border-2 transition-colors ${theme === 'light' ? "border-primary bg-primary/10" : "border-border bg-background hover:bg-muted"}`}>
            <span className={`text-2xl mb-2 ${theme === 'light' ? '' : 'opacity-50'}`}>☀️</span>
            <span className={`text-sm font-medium ${theme === 'light' ? "text-primary" : "text-foreground"}`}>Light Mode</span>
          </button>
          <button onClick={() => handleThemeChange('dark')}
            className={`flex flex-col items-center p-4 rounded-xl border-2 transition-colors ${theme === 'dark' ? "border-primary bg-primary/10" : "border-border bg-background hover:bg-muted"}`}>
            <span className={`text-2xl mb-2 ${theme === 'dark' ? '' : 'opacity-50'}`}>🌙</span>
            <span className={`text-sm font-medium ${theme === 'dark' ? "text-primary" : "text-foreground"}`}>Dark Mode</span>
          </button>
        </div>
      </section>

      {/* Primary Color */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Palette className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Primary Accent Color</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-3">This color is used for all buttons, links, and highlights throughout the app</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {COLORS.map(c => {
            const swatchColor = theme === 'dark' ? c.dark : c.light;
            return (
              <button key={c.key} onClick={() => handleColorChange(c.key)}
                className={`flex flex-col items-center p-3 rounded-xl border-2 transition-all ${color === c.key ? "border-current ring-2 ring-offset-2" : "border-border bg-background hover:bg-muted"}`}
                style={color === c.key ? { borderColor: `hsl(${swatchColor})`, ringColor: `hsl(${swatchColor})` } : {}}>
                <div className="w-8 h-8 rounded-full mb-2 ring-2 ring-border" style={{ backgroundColor: `hsl(${swatchColor})` }} />
                <span className={`text-xs font-medium ${color === c.key ? "text-primary" : "text-muted-foreground"}`}>{c.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Default Screen */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Home className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Default Screen on Login</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-3">Choose which page opens automatically when you log in.</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {DEFAULT_SCREENS.filter(s => pathOn(s.path)).map(s => (
            <button key={s.path} onClick={() => handleDefaultScreenChange(s.path)}
              className={`flex items-center px-3 py-2 rounded-lg border-2 text-sm transition-colors text-left ${defaultScreen === s.path ? "border-primary bg-primary/10 text-primary font-medium" : "border-border bg-background hover:bg-muted text-foreground"}`}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">Saved with your profile. Takes effect on next login.</p>
      </section>

      {/* Dashboard Default View */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Layout className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Default Dashboard View</h3>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {DASHBOARD_VIEWS.map(v => (
            <button key={v.key} onClick={() => handleDashViewChange(v.key)}
              className={`flex flex-col items-start p-4 rounded-xl border-2 transition-colors text-left ${dashView === v.key ? "border-primary bg-primary/10" : "border-border bg-background hover:bg-muted"}`}>
              <span className={`font-medium text-sm ${dashView === v.key ? "text-primary" : "text-foreground"}`}>{v.label}</span>
              <span className="text-xs text-muted-foreground mt-0.5">{v.desc}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">Takes effect immediately when you next visit the dashboard.</p>
      </section>

      {/* Chat Colour */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <MessageSquare className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">My Chat Bubble Colour</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-3">This colour is used to identify your messages in the team chat.</p>
        <div className="flex flex-wrap gap-3">
          {CHAT_COLORS.map(c => (
            <button
              key={c.hex}
              onClick={() => handleChatColorChange(c.hex)}
              title={c.label}
              className={`w-9 h-9 rounded-full border-4 transition-all hover:scale-110 ${chatColor === c.hex ? "border-foreground scale-110" : "border-transparent"}`}
              style={{ backgroundColor: c.hex }}
            />
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">Saved automatically when you click a colour.</p>
      </section>

      {/* Chat Position */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <MessageSquare className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Save Current Chat Position</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-3">Save your current chat widget position and size to sync across all devices.</p>
        <Button onClick={saveChatPosition} variant="outline" className="gap-2">
          <Save className="h-4 w-4" />
          Save Current Position
        </Button>
        <p className="text-xs text-muted-foreground mt-2">Position syncs across all your devices automatically.</p>
      </section>

      {/* Info Panel Screen Size */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Monitor className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Info Panel Text Size</h3>
        </div>
        <p className="text-xs text-muted-foreground mb-3">Match to your monitor size so the right-hand info panel text is readable.</p>
        <div className="flex flex-wrap gap-2">
          {PANEL_FONT_SIZES.map(f => (
            <button key={f.key} onClick={() => setRipPrefs({ fontSize: f.key })}
              className={`px-4 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${(ripPrefs.fontSize ?? "sm") === f.key ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-muted text-foreground"}`}>
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">Saved automatically.</p>
      </section>

      {/* Font Size */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Type className="h-4 w-4 text-primary" />
          <h3 className="font-medium text-foreground">Text Size <span className="text-xs font-normal text-muted-foreground">(this device only)</span></h3>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {FONT_SIZES.map(f => (
            <button key={f.key} onClick={() => handleFontSizeChange(f.key)}
              className={`flex flex-col items-center p-3 rounded-xl border-2 transition-colors ${fontSize === f.key ? "border-primary bg-primary/10" : "border-border bg-background hover:bg-muted"}`}>
              <span style={{ fontSize: f.base, lineHeight: 1 }} className="font-semibold text-foreground mb-1">Aa</span>
              <span className={`text-xs font-medium mt-1 ${fontSize === f.key ? "text-primary" : "text-muted-foreground"}`}>{f.label}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}