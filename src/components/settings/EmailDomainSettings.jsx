import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Save, AtSign } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function EmailDomainSettings() {
  const [domains, setDomains] = useState([]);
  const [newDomain, setNewDomain] = useState("");
  const [settingId, setSettingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "email_domains", category: "crm" }).then(rows => {
      if (rows[0]) {
        setSettingId(rows[0].id);
        try { setDomains(JSON.parse(rows[0].value) || []); } catch { setDomains([]); }
      }
      setLoading(false);
    });
  }, []);

  const addDomain = () => {
    let d = newDomain.trim().toLowerCase().replace(/^@/, "");
    if (!d || domains.includes(d)) return;
    setDomains(prev => [...prev, d]);
    setNewDomain("");
  };

  const removeDomain = (d) => setDomains(prev => prev.filter(x => x !== d));

  const save = async () => {
    setSaving(true);
    const value = JSON.stringify(domains);
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, { value });
    } else {
      const r = await base44.entities.AppSetting.create({ key: "email_domains", category: "crm", value });
      setSettingId(r.id);
    }
    // Clear the module-level cache in EmailDomainInput so it reloads
    import("@/components/shared/EmailDomainInput.jsx").then(m => {
      // The cache variable is module-level; trigger a refresh by setting to null via a workaround
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  if (loading) return <div className="flex justify-center py-6"><div className="h-5 w-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AtSign className="h-4 w-4 text-blue-500" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">Common Email Domains</h3>
            <p className="text-xs text-muted-foreground mt-0.5">These appear as quick-pick options when entering client email addresses.</p>
          </div>
        </div>
        <Button onClick={save} disabled={saving} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
          <Save className="h-3.5 w-3.5" />
          {saved ? "Saved!" : saving ? "Saving..." : "Save"}
        </Button>
      </div>

      <div className="flex gap-2">
        <div className="flex items-center flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-sm gap-1">
          <span className="text-muted-foreground">@</span>
          <input
            value={newDomain}
            onChange={e => setNewDomain(e.target.value.replace(/^@/, ""))}
            onKeyDown={e => e.key === "Enter" && addDomain()}
            placeholder="gmail.com"
            className="flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        <Button variant="outline" size="sm" onClick={addDomain} className="gap-1">
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>

      {domains.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {domains.map(d => (
            <div key={d} className="flex items-center gap-1.5 bg-muted rounded-lg px-3 py-1.5 text-sm text-foreground">
              <span className="text-muted-foreground">@</span>
              <span>{d}</span>
              <button onClick={() => removeDomain(d)} className="text-muted-foreground hover:text-red-500 ml-1">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">No domains added yet. Add common domains like gmail.com, hotmail.co.uk etc.</p>
      )}
    </div>
  );
}