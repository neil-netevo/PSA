import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, Building2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";

const FIELDS = [
  { key: "company_name", label: "Company Name", placeholder: "e.g. ClickIT Group Ltd" },
  { key: "company_address", label: "Address (multi-line)", placeholder: "e.g. 11 Brook Square\nRugeley\nStaffs", multiline: true },
  { key: "company_postcode", label: "Postcode", placeholder: "e.g. WS15 2DU" },
  { key: "company_phone", label: "Phone Number", placeholder: "e.g. 01234 567890" },
  { key: "company_email", label: "General Email Address", placeholder: "e.g. info@clickit.co.uk" },
  { key: "company_support_email", label: "Support Email Address", placeholder: "e.g. support@clickit.co.uk" },
  { key: "company_website", label: "Website", placeholder: "e.g. www.clickit.co.uk" },
  { key: "company_facebook", label: "Facebook URL", placeholder: "e.g. https://facebook.com/clickitgroup" },
  { key: "company_linkedin", label: "LinkedIn URL", placeholder: "e.g. https://linkedin.com/company/clickitgroup" },
  { key: "company_reg_number", label: "Company No.", placeholder: "e.g. 13934056" },
  { key: "company_vat_number", label: "VAT Ref", placeholder: "e.g. GB314337722" },
  { key: "company_logo_url", label: "Logo URL (for PDF)", placeholder: "https://..." },
];

const BANK_FIELDS = [
  { key: "bank_name", label: "Bank Name", placeholder: "e.g. Barclays Bank" },
  { key: "bank_account_name", label: "Account Name", placeholder: "e.g. Click IT Group Ltd" },
  { key: "bank_account_number", label: "Account Number", placeholder: "e.g. 23904121" },
  { key: "bank_sort_code", label: "Sort Code", placeholder: "e.g. 20-84-13" },
  { key: "bank_swift_bic", label: "SWIFT/BIC", placeholder: "e.g. BUKBGB22" },
  { key: "bank_iban", label: "IBAN", placeholder: "e.g. GB48 BUKB 2084 1323 9041 21" },
  { key: "payment_link", label: "GoCardless / Payment Link", placeholder: "https://pay.gocardless.com/..." },
];

const OTHER_FIELDS = [
  { key: "invoice_disclaimer", label: "Invoice Disclaimer", placeholder: "e.g. Cleared payment for all hardware is required prior to the placement of any orders.", richtext: true },
  { key: "invoice_queries_text", label: "Queries / Footer Text", placeholder: "e.g. Any queries to be raised within 5 days of invoice...", richtext: true },
];

export default function CompanySettings() {
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const allFields = [...FIELDS, ...BANK_FIELDS, ...OTHER_FIELDS];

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

    for (const field of allFields) {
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

  const QUILL_MODULES = { toolbar: [['bold', 'italic', 'underline'], [{ list: 'ordered' }, { list: 'bullet' }], ['clean']] };
  const QUILL_FORMATS = ['bold', 'italic', 'underline', 'list', 'bullet'];

  const renderField = (f) => (
    <div key={f.key}>
      <label className="text-xs font-medium text-muted-foreground mb-1 block">{f.label}</label>
      {f.richtext ? (
        <div className="bg-background rounded-md border border-input">
          <ReactQuill
            value={values[f.key] || ""}
            onChange={val => setValues(v => ({ ...v, [f.key]: val }))}
            modules={QUILL_MODULES}
            formats={QUILL_FORMATS}
            placeholder={f.placeholder}
            theme="snow"
          />
        </div>
      ) : f.multiline ? (
        <Textarea
          value={values[f.key] || ""}
          onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
          placeholder={f.placeholder}
          className="bg-background text-sm min-h-[70px]"
          rows={3}
        />
      ) : (
        <Input
          value={values[f.key] || ""}
          onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
          placeholder={f.placeholder}
          className="bg-background"
        />
      )}
    </div>
  );

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-1 flex items-center gap-2">
          <Building2 className="h-5 w-5 text-primary" /> Company Details
        </h2>
        <p className="text-sm text-muted-foreground mb-5">
          Used in invoices, PDFs, emails and SMS messages sent to customers.
        </p>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Company Info</p>
        {FIELDS.map(renderField)}
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Bank / Payment Details</p>
        {BANK_FIELDS.map(renderField)}
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Invoice Footer Text</p>
        {OTHER_FIELDS.map(renderField)}
      </div>

      <Button onClick={handleSave} disabled={saving} className="gap-1.5">
        <Save className="h-4 w-4" />
        {saving ? "Saving..." : saved ? "Saved ✓" : "Save Company Details"}
      </Button>
    </div>
  );
}