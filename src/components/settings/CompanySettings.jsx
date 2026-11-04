import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Save, Building2, Calendar } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";
import { DEFAULT_FY_CONFIG, formatFinancialYearLabel } from "@/lib/financialYear";
import { clearCompanyCache, DEFAULT_CUTOVER, LEGACY_DEFAULTS } from "@/lib/company";
import { Upload, History } from "lucide-react";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const FY_FIELDS = [
  { key: "financial_year_start_month", label: "FY Start Month", type: "select", options: MONTHS, valueMap: (i) => i + 1 },
  { key: "financial_year_start_day", label: "FY Start Day", type: "number", placeholder: "1" },
  { key: "financial_year_end_month", label: "FY End Month", type: "select", options: MONTHS, valueMap: (i) => i + 1 },
  { key: "financial_year_end_day", label: "FY End Day", type: "number", placeholder: "28" },
];

const FIELDS = [
  { key: "company_name", label: "Company Name (legal name on invoices)", placeholder: "e.g. Netevo" },
  { key: "company_trading_name", label: "Trading / Short Name (emails, SMS, app title)", placeholder: "e.g. Netevo" },
  { key: "company_tagline", label: "Tagline", placeholder: "e.g. IT Support. Simply done." },
  { key: "company_address", label: "Address (multi-line)", placeholder: "e.g. 1 High Street\nHixon\nStafford", multiline: true },
  { key: "company_postcode", label: "Postcode", placeholder: "e.g. ST18 0AA" },
  { key: "company_phone", label: "Phone Number", placeholder: "e.g. 07508 396656" },
  { key: "company_email", label: "General Email Address", placeholder: "e.g. contact@netevo.co.uk" },
  { key: "company_support_email", label: "Support Email Address", placeholder: "e.g. support@netevo.co.uk" },
  { key: "company_sales_email", label: "Sales / Quotes Email Address", placeholder: "e.g. contact@netevo.co.uk" },
  { key: "company_website", label: "Website", placeholder: "e.g. www.netevo.co.uk" },
  { key: "company_facebook", label: "Facebook URL", placeholder: "e.g. https://facebook.com/netevo" },
  { key: "company_linkedin", label: "LinkedIn URL", placeholder: "e.g. https://linkedin.com/company/netevo" },
  { key: "company_google_review_link", label: "Google Review Link", placeholder: "https://g.page/r/.../review" },
  { key: "company_reg_number", label: "Company No.", placeholder: "Leave blank if not a limited company" },
  { key: "company_vat_number", label: "VAT Ref", placeholder: "Leave blank if not VAT registered" },
  { key: "company_logo_url", label: "Logo (for PDFs, emails and the portal)", placeholder: "Upload a logo or paste a URL", logo: true },
];

const BANK_FIELDS = [
  { key: "bank_name", label: "Bank Name", placeholder: "e.g. Starling Bank" },
  { key: "bank_account_name", label: "Account Name", placeholder: "e.g. Netevo" },
  { key: "bank_account_number", label: "Account Number", placeholder: "e.g. 12345678" },
  { key: "bank_sort_code", label: "Sort Code", placeholder: "e.g. 60-83-71" },
  { key: "bank_swift_bic", label: "SWIFT/BIC", placeholder: "optional" },
  { key: "bank_iban", label: "IBAN", placeholder: "optional" },
  { key: "payment_link", label: "GoCardless / Payment Link", placeholder: "https://pay.gocardless.com/..." },
];

const CUTOVER_FIELD = { key: "brand_cutover_date", label: "Documents dated before this use the previous company's details", placeholder: DEFAULT_CUTOVER };

const OTHER_FIELDS = [
  { key: "invoice_disclaimer", label: "Invoice Disclaimer", placeholder: "e.g. Cleared payment for all hardware is required prior to the placement of any orders.", richtext: true },
  { key: "invoice_queries_text", label: "Queries / Footer Text", placeholder: "e.g. Any queries to be raised within 5 days of invoice...", richtext: true },
];

export default function CompanySettings() {
  // "company" = the current business; "company_legacy" = ClickIT Group Ltd, used for
  // reprints of documents dated before the cutover.
  const [profile, setProfile] = useState("company");
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const isLegacy = profile === "company_legacy";

  const allFields = isLegacy
    ? [...FIELDS, ...BANK_FIELDS, ...OTHER_FIELDS]
    : [...FIELDS, ...BANK_FIELDS, ...OTHER_FIELDS, ...FY_FIELDS, CUTOVER_FIELD];

  useEffect(() => {
    setValues({});
    base44.entities.AppSetting.filter({ category: profile }).then(settings => {
      const map = isLegacy ? { ...LEGACY_DEFAULTS } : {};
      settings.forEach(s => { if (!isLegacy || s.value) map[s.key] = s.value; });
      setValues(map);
    }).catch(() => {});
  }, [profile]);

  const uploadLogo = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setValues(v => ({ ...v, company_logo_url: file_url }));
    } catch (e) {
      alert("Logo upload failed: " + (e.message || e));
    }
    setUploading(false);
  };

  const handleSave = async () => {
    setSaving(true);
    const existing = await base44.entities.AppSetting.filter({ category: profile });
    const existingMap = {};
    existing.forEach(s => { existingMap[s.key] = s; });

    for (const field of allFields) {
      const val = values[field.key] || "";
      if (existingMap[field.key]) {
        await base44.entities.AppSetting.update(existingMap[field.key].id, { value: val });
      } else {
        await base44.entities.AppSetting.create({ key: field.key, value: val, category: profile });
      }
    }
    clearCompanyCache();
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
      ) : f.logo ? (
        <div className="flex items-center gap-3">
          {values[f.key] ? <img src={values[f.key]} alt="" className="h-12 w-auto max-w-[120px] object-contain rounded border border-border bg-white p-1" /> : null}
          <Input
            value={values[f.key] || ""}
            onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
            placeholder={f.placeholder}
            className="bg-background flex-1"
          />
          <label className="inline-flex items-center gap-1.5 text-xs px-3 h-9 rounded-md border border-input cursor-pointer hover:bg-accent whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" /> {uploading ? "Uploading…" : "Upload"}
            <input type="file" accept="image/*" className="hidden" onChange={e => uploadLogo(e.target.files?.[0])} />
          </label>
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
        <p className="text-sm text-muted-foreground mb-3">
          Used in invoices, quotes, contracts, tickets, receipts, reports, emails and SMS messages sent to customers.
        </p>
        <div className="inline-flex rounded-lg border border-border p-0.5 text-sm">
          <button type="button" onClick={() => setProfile("company")}
            className={`px-3 py-1.5 rounded-md ${!isLegacy ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            Current company
          </button>
          <button type="button" onClick={() => setProfile("company_legacy")}
            className={`px-3 py-1.5 rounded-md flex items-center gap-1.5 ${isLegacy ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            <History className="h-3.5 w-3.5" /> Previous company
          </button>
        </div>
        {isLegacy && (
          <p className="text-xs text-muted-foreground mt-3">
            ClickIT Group Ltd details. Only used when reprinting or re-sending invoices, quotes, contracts and tickets
            dated before the cutover date, so old documents still show who issued them. Check them once and leave them.
          </p>
        )}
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
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Invoice Text</p>
        <p className="text-xs text-muted-foreground -mt-2">
          Printed at the bottom of every invoice. Leave blank to use the standard wording.
        </p>
        {OTHER_FIELDS.map(renderField)}
      </div>

      {!isLegacy && (
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Brand Cutover</p>
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1 block">{CUTOVER_FIELD.label}</label>
          <Input type="date" value={values.brand_cutover_date || DEFAULT_CUTOVER}
            onChange={e => setValues(v => ({ ...v, brand_cutover_date: e.target.value }))} className="bg-background w-44" />
        </div>
      </div>
      )}

      {!isLegacy && (
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /> Financial Year</p>
        <p className="text-xs text-muted-foreground -mt-2">
          Used for "This Financial Year" and "Last Financial Year" filters in invoice listings and reports.
          Currently: <span className="font-medium text-foreground">{formatFinancialYearLabel({
            startMonth: parseInt(values.financial_year_start_month) || DEFAULT_FY_CONFIG.startMonth,
            startDay: parseInt(values.financial_year_start_day) || DEFAULT_FY_CONFIG.startDay,
            endMonth: parseInt(values.financial_year_end_month) || DEFAULT_FY_CONFIG.endMonth,
            endDay: parseInt(values.financial_year_end_day) || DEFAULT_FY_CONFIG.endDay,
          })}</span>
        </p>
        <div className="grid grid-cols-2 gap-3">
          {FY_FIELDS.map(f => {
            const val = values[f.key] || (f.type === "select" ? "1" : "");
            return (
              <div key={f.key}>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">{f.label}</label>
                {f.type === "select" ? (
                  <select value={val} onChange={e => setValues(v => ({ ...v, [f.key]: String(f.valueMap(MONTHS.indexOf(e.target.value))) }))}
                    className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 h-9">
                    {MONTHS.map((m, i) => <option key={m} value={m}>{m}</option>)}
                  </select>
                ) : (
                  <Input type="number" min={1} max={31} value={val} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} placeholder={f.placeholder} className="bg-background" />
                )}
              </div>
            );
          })}
        </div>
      </div>
      )}

      <Button onClick={handleSave} disabled={saving} className="gap-1.5">
        <Save className="h-4 w-4" />
        {saving ? "Saving..." : saved ? "Saved ✓" : isLegacy ? "Save Previous Company Details" : "Save Company Details"}
      </Button>
    </div>
  );
}