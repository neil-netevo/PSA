import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, Building2 } from "lucide-react";

const FIELDS = [
  { key: "company_name", label: "Company Name", placeholder: "e.g. clickIT" },
  { key: "company_phone", label: "Phone Number", placeholder: "e.g. 01234 567890" },
  { key: "company_email", label: "Email Address", placeholder: "e.g. info@clickit.co.uk" },
  { key: "company_website", label: "Website", placeholder: "e.g. www.clickit.co.uk" },
  { key: "company_address", label: "Address", placeholder: "e.g. 123 High Street, Town" },
];

export default function CompanySettings() {
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "company" }).then(settings => {
      const map = {};
      settings.forEach(s => { map[s.key] = s.value; });
      setValues(map);
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    const existing = await base44.entities.AppSetting.filter({ category: "company" });
    const existingMap = {};
    existing.forEach(s => { existingMap[s.key] = s; });

    for (const field of FIELDS) {
      const val = values[field.key] || "";
      if (existingMap[field.key]) {
        await base44.entities.AppSetting.update(existingMap[field.key].id, { value: val });
      } else {
        await base44.entities.AppSetting.create({ key: field.key, value: val, category: "company" });
      }
    }
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div>
      <h2 className="text-lg font-semibold text-foreground mb-1 flex items-center gap-2">
        <Building2 className="h-5 w-5 text-primary" /> Company Details
      </h2>
      <p className="text-sm text-muted-foreground mb-5">
        These details are used in automated SMS messages sent to customers (e.g. new ticket welcome SMS).
      </p>
      <div className="bg-card border border-border rounded-xl p-5 space-y-4 max-w-lg">
        {FIELDS.map(f => (
          <div key={f.key}>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">{f.label}</label>
            <Input
              value={values[f.key] || ""}
              onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
              placeholder={f.placeholder}
              className="bg-background"
            />
          </div>
        ))}
        <Button onClick={handleSave} disabled={saving} className="gap-1.5">
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : saved ? "Saved ✓" : "Save Company Details"}
        </Button>
      </div>
    </div>
  );
}