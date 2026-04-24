import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Save, User, Palette, Layout, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const THEMES = [
  { key: "default", label: "Blue (Default)", primary: "217 91% 50%", bg: "210 20% 98%" },
  { key: "slate", label: "Slate", primary: "215 25% 35%", bg: "210 20% 98%" },
  { key: "green", label: "Green", primary: "142 76% 36%", bg: "138 10% 98%" },
  { key: "purple", label: "Purple", primary: "270 76% 55%", bg: "270 10% 98%" },
  { key: "rose", label: "Rose", primary: "347 77% 50%", bg: "350 10% 98%" },
  { key: "orange", label: "Orange", primary: "24 95% 50%", bg: "24 10% 98%" },
  { key: "dark", label: "Dark Mode", primary: "217 91% 60%", bg: "222 47% 4%", dark: true },
];

const FONT_SIZES = [
  { key: "sm", label: "Small", base: "13px" },
  { key: "md", label: "Medium (Default)", base: "14px" },
  { key: "lg", label: "Large", base: "16px" },
  { key: "xl", label: "Extra Large", base: "18px" },
];

const DASHBOARD_VIEWS = [
  { key: "full", label: "Full Dashboard", desc: "All widgets visible" },
  { key: "compact", label: "Compact Dashboard", desc: "Condensed layout" },
];

function applyTheme(themeKey) {
  const theme = THEMES.find(t => t.key === themeKey) || THEMES[0];
  const root = document.documentElement;
  root.style.setProperty("--primary", theme.primary);
  root.style.setProperty("--ring", theme.primary);
  if (theme.dark) {
    root.classList.add("dark");
    root.style.setProperty("--background", theme.bg);
    root.style.setProperty("--foreground", "210 40% 98%");
    root.style.setProperty("--card", "222 47% 7%");
    root.style.setProperty("--card-foreground", "210 40% 98%");
    root.style.setProperty("--muted", "217 33% 17%");
    root.style.setProperty("--muted-foreground", "215 20% 65%");
    root.style.setProperty("--border", "217 33% 17%");
  } else {
    root.classList.remove("dark");
    root.style.setProperty("--background", theme.bg);
    root.style.setProperty("--foreground", "222 47% 11%");
    root.style.setProperty("--card", "0 0% 100%");
    root.style.setProperty("--card-foreground", "222 47% 11%");
    root.style.setProperty("--muted", "210 20% 92%");
    root.style.setProperty("--muted-foreground", "215 16% 47%");
    root.style.setProperty("--border", "214 32% 85%");
  }
}

function applyFontSize(sizeKey) {
  const size = FONT_SIZES.find(f => f.key === sizeKey) || FONT_SIZES[1];
  document.documentElement.style.fontSize = size.base;
}

// Call on app boot to restore saved preferences
export function restoreUserPreferences() {
  const theme = localStorage.getItem("userTheme") || "default";
  const fontSize = localStorage.getItem("userFontSize") || "md";
  applyTheme(theme);
  applyFontSize(fontSize);
}

export default function UserProfileSettings() {
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({ full_name: "", email: "" });
  const [theme, setTheme] = useState(() => localStorage.getItem("userTheme") || "default");
  const [fontSize, setFontSize] = useState(() => localStorage.getItem("userFontSize") || "md");
  const [dashView, setDashView] = useState(() => localStorage.getItem("dashboardCompactView") === "true" ? "compact" : "full");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    base44.auth.me().then(u => {
      setUser(u);
      setForm({ full_name: u?.full_name || "", email: u?.email || "" });
    });
  }, []);

  const handleThemeChange = (key) => {
    setTheme(key);
    localStorage.setItem("userTheme", key);
    applyTheme(key);
  };

  const handleFontSizeChange = (key) => {
    setFontSize(key);
    localStorage.setItem("userFontSize", key);
    applyFontSize(key);
  };

  const handleDashViewChange = (key) => {
    setDashView(key);
    localStorage.setItem("dashboardCompactView", key === "compact" ? "true" : "false");
  };

  const saveProfile = async () => {
    setSaving(true);
    await base44.auth.updateMe({ full_name: form.full_name });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h2 className="text-lg font-semibold text-foreground">My Profile & Preferences</h2>

      {/* Profile Details */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <User className="h-4 w-4 text-blue-500" />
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
        <Button onClick={saveProfile} disabled={saving} className="mt-4 bg-blue-600 hover:bg-blue-700 text-white gap-2">
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : saved ? "Saved!" : "Save Profile"}
        </Button>
      </section>

      {/* Dashboard Default View */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Layout className="h-4 w-4 text-blue-500" />
          <h3 className="font-medium text-foreground">Default Dashboard View</h3>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {DASHBOARD_VIEWS.map(v => (
            <button key={v.key} onClick={() => handleDashViewChange(v.key)}
              className={`flex flex-col items-start p-4 rounded-xl border-2 transition-colors text-left ${dashView === v.key ? "border-blue-600 bg-blue-50 dark:bg-blue-900/20" : "border-border bg-background hover:bg-muted"}`}>
              <span className={`font-medium text-sm ${dashView === v.key ? "text-blue-600" : "text-foreground"}`}>{v.label}</span>
              <span className="text-xs text-muted-foreground mt-0.5">{v.desc}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">Takes effect immediately when you next visit the dashboard.</p>
      </section>

      {/* Colour Theme */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Palette className="h-4 w-4 text-blue-500" />
          <h3 className="font-medium text-foreground">Colour Theme</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {THEMES.map(t => {
            const [h, s, l] = t.primary.split(" ");
            const swatch = `hsl(${h}, ${s}, ${l})`;
            return (
              <button key={t.key} onClick={() => handleThemeChange(t.key)}
                className={`flex items-center gap-3 p-3 rounded-xl border-2 transition-colors ${theme === t.key ? "border-blue-600 bg-blue-50 dark:bg-blue-900/20" : "border-border bg-background hover:bg-muted"}`}>
                <div className="w-6 h-6 rounded-full flex-shrink-0 ring-2 ring-border" style={{ background: swatch }} />
                <span className={`text-sm font-medium ${theme === t.key ? "text-blue-600" : "text-foreground"}`}>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Font Size */}
      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Type className="h-4 w-4 text-blue-500" />
          <h3 className="font-medium text-foreground">Font Size</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {FONT_SIZES.map(f => (
            <button key={f.key} onClick={() => handleFontSizeChange(f.key)}
              className={`flex flex-col items-center p-3 rounded-xl border-2 transition-colors ${fontSize === f.key ? "border-blue-600 bg-blue-50 dark:bg-blue-900/20" : "border-border bg-background hover:bg-muted"}`}>
              <span style={{ fontSize: f.base, lineHeight: 1 }} className="font-semibold text-foreground mb-1">Aa</span>
              <span className={`text-xs font-medium mt-1 ${fontSize === f.key ? "text-blue-600" : "text-muted-foreground"}`}>{f.label}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}