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
  { key: "company_logo_url", label: "Logo (for PDFs, emails and the portal)", placeholder: "Upload a logo or paste a URL", logo: true },
];

// VAT is off unless the company is registered: then every new invoice, quote, product price
// and receipt adds it (src/lib/vat.js).
const VAT_FIELDS = [
  { key: "company_vat_registered" },
  { key: "company_vat_number" },
  { key: "company_vat_rate" },
  { key: "company_vat_from" },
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

function VatCleanup() {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const run = async (action) => {
    setBusy(true); setErr(null);
    try { const r = await base44.functions.invoke("vatCleanup", { action }); setRes(r.data); }
    catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy(false);
  };
  const fix = res?.fixed_or_fixable || [];
  const paid = res?.needs_credit_note || [];
  const accepted = res?.accepted_quotes || [];
  const gbp = (n) => `£${Number(n || 0).toFixed(2)}`;
  return (
    <div className="border-t border-border pt-3 space-y-2">
      <p className="text-xs text-muted-foreground">Invoices and quotes made since the cutover that still charge VAT can be corrected here.</p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => run("check")}>{busy && !res ? "Checking…" : "Check documents"}</Button>
        {res && !res.applied && fix.length > 0 && (
          <Button type="button" size="sm" disabled={busy} onClick={() => run("apply")}>Remove VAT from {fix.length} document{fix.length === 1 ? "" : "s"}</Button>
        )}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {res && (
        <div className="text-xs space-y-1.5">
          {res.applied && <p className="text-emerald-600 font-medium">VAT removed from {fix.length} document{fix.length === 1 ? "" : "s"}.</p>}
          {!res.applied && !fix.length && !paid.length && !accepted.length && <p className="text-emerald-600">Nothing to correct: no VAT on documents since the cutover.</p>}
          {fix.length > 0 && <ul className="list-disc pl-4 text-muted-foreground">{fix.map(d => <li key={d.id}>{d.kind} {d.number} ({d.date}, {d.status}) — VAT {gbp(d.vat)}{res.applied ? " removed" : ""}</li>)}</ul>}
          {paid.length > 0 && (
            <div className="text-amber-700">
              <p className="font-medium">Paid or part-paid, so left as they are (issue a credit note or refund the VAT):</p>
              <ul className="list-disc pl-4">{paid.map(d => <li key={d.id}>invoice {d.number} ({d.date}) — VAT {gbp(d.vat)}</li>)}</ul>
            </div>
          )}
          {accepted.length > 0 && (
            <div className="text-amber-700">
              <p className="font-medium">Accepted quotes, left as agreed with the customer:</p>
              <ul className="list-disc pl-4">{accepted.map(d => <li key={d.id}>quote {d.number} ({d.date}) — VAT {gbp(d.vat)}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ProductVatPrices({ registered }) {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(null);
  const run = async (action) => {
    setBusy(true); setErr(null);
    try {
      const r = await base44.functions.invoke("productVatPrices", { action });
      if (action === "check") setRes(r.data); else { setDone(r.data); setRes(null); }
    } catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy(false);
  };
  const gbp = (n) => `£${Number(n || 0).toFixed(2)}`;
  return (
    <div className="border-t border-border pt-3 space-y-2">
      <p className="text-sm font-medium text-foreground">Product prices</p>
      {registered ? (
        <>
          <p className="text-xs text-muted-foreground">
            Products whose prices were set to include VAT while you weren't registered need the VAT taken back out,
            otherwise VAT gets added on top of it.
          </p>
          <ConfirmTwice disabled={busy} label="Take VAT out of product prices" onConfirm={() => run("undo")} />
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            You can't reclaim supplier VAT, so it's part of your cost. This adds each product's VAT rate to its cost
            and sell price once, so customers pay what they did before (20% for most items, nothing for zero-rated ones).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => run("check")}>{busy && !res ? "Checking…" : "Preview"}</Button>
            {res && res.will_change > 0 && <ConfirmTwice disabled={busy} label={`Add VAT to ${res.will_change} product price${res.will_change === 1 ? "" : "s"}`} onConfirm={() => run("apply")} />}
          </div>
        </>
      )}
      {err && <p className="text-xs text-red-600">{err}</p>}
      {res && (
        <div className="text-xs space-y-1">
          <p className="text-muted-foreground">
            {res.will_change} of {res.total} products will change{res.already_done ? `; ${res.already_done} already include VAT and are skipped` : ""}{res.unchanged ? `; ${res.unchanged} have no price or are zero-rated` : ""}.
          </p>
          {res.examples?.length > 0 && (
            <table className="w-full">
              <thead><tr className="text-muted-foreground text-left"><th className="font-medium">Product</th><th className="font-medium">Cost</th><th className="font-medium">Price</th></tr></thead>
              <tbody>{res.examples.map((x, i) => (
                <tr key={i}><td className="pr-2 truncate max-w-[200px]">{x.name}</td><td>{gbp(x.cost_from)} → {gbp(x.cost_to)}</td><td>{gbp(x.sell_from)} → {gbp(x.sell_to)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
      {done && (
        <p className="text-xs text-emerald-600 font-medium">
          {done.action === "apply" ? `Done: ${done.changed_price} product prices now include VAT.` : `Done: VAT taken out of ${done.restored} products.`}
        </p>
      )}
    </div>
  );
}

function RecurringVatPrices({ registered }) {
  // Recurring invoice schedules: same idea as ProductVatPrices (see recurringVatPrices).
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(null);
  const run = async (action) => {
    setBusy(true); setErr(null);
    try {
      const r = await base44.functions.invoke("recurringVatPrices", { action });
      if (action === "check") setRes(r.data); else { setDone(r.data); setRes(null); }
    } catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy(false);
  };
  const gbp = (n) => `£${Number(n || 0).toFixed(2)}`;
  return (
    <div className="border-t border-border pt-3 space-y-2">
      <p className="text-sm font-medium text-foreground">Recurring invoice prices</p>
      {registered ? (
        <>
          <p className="text-xs text-muted-foreground">Recurring schedules whose prices were raised to include VAT need it taken back out, otherwise VAT gets added on top.</p>
          <ConfirmTwice disabled={busy} label="Take VAT out of recurring prices" onConfirm={() => run("undo")} />
        </>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Recurring invoices no longer add VAT, so they'd drop by the VAT customers used to pay. This adds each line's VAT rate
            to its price once, so the invoice total stays the same. Percentage discounts stay as they are; fixed discounts are
            scaled so the total after discount matches too.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => run("check")}>{busy && !res ? "Checking…" : "Preview"}</Button>
            {res && res.will_change > 0 && <ConfirmTwice disabled={busy} label={`Update ${res.will_change} recurring schedule${res.will_change === 1 ? "" : "s"}`} onConfirm={() => run("apply")} />}
          </div>
        </>
      )}
      {err && <p className="text-xs text-red-600">{err}</p>}
      {res && (
        <div className="text-xs space-y-1">
          <p className="text-muted-foreground">
            {res.will_change} of {res.total} invoice schedules will change{res.already_done ? `; ${res.already_done} already done and skipped` : ""}{res.unchanged ? `; ${res.unchanged} are zero-rated or £0` : ""}.
          </p>
          {res.examples?.length > 0 && (
            <table className="w-full">
              <thead><tr className="text-muted-foreground text-left"><th className="font-medium">Schedule</th><th className="font-medium">Was (inc. VAT)</th><th className="font-medium">Without this</th><th className="font-medium">After</th></tr></thead>
              <tbody>{res.examples.map((x, i) => (
                <tr key={i}>
                  <td className="pr-2 truncate max-w-[180px]">{x.name}{!x.active && <span className="text-muted-foreground"> (paused)</span>}{x.discount && <span className="text-muted-foreground"> · discount {x.discount}</span>}</td>
                  <td>{gbp(x.was)}</td><td className="text-muted-foreground">{gbp(x.now_without)}</td><td className="font-medium">{gbp(x.after)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
      {done && (
        <p className="text-xs text-emerald-600 font-medium">
          {done.action === "apply" ? `Done: ${done.changed_price} recurring schedules updated.` : `Done: VAT taken out of ${done.restored} recurring schedules.`}
        </p>
      )}
    </div>
  );
}

function ConfirmTwice({ label, onConfirm, disabled }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 5000); return () => clearTimeout(t); }, [armed]);
  return (
    <Button type="button" size="sm" variant={armed ? "destructive" : "default"} disabled={disabled}
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? "Click again to confirm" : label}
    </Button>
  );
}

function DefaultAssignee() {
  // New tickets, appointments and CRM tasks without an assignee go to this person (the
  // server fills it in, however they're created). Stored as AppSetting assignment/default_assignee.
  const [users, setUsers] = useState([]);
  const [rec, setRec] = useState(null);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    base44.functions.invoke("getUsers", {}).then(r => setUsers((r.data?.users || []).filter(u => !u.disabled))).catch(() => {});
    base44.entities.AppSetting.filter({ category: "assignment", key: "default_assignee" })
      .then(r => { setRec(r[0] || null); setEmail(r[0]?.value || ""); }).catch(() => {});
  }, []);
  const save = async (v) => {
    setEmail(v); setMsg(null); setCounts(null);
    if (rec) await base44.entities.AppSetting.update(rec.id, { value: v });
    else setRec(await base44.entities.AppSetting.create({ category: "assignment", key: "default_assignee", value: v }));
    setMsg(v ? "Saved — new work will be assigned automatically." : "Saved — new work will be left unassigned.");
    if (v) check();
  };
  const run = async (action) => {
    setBusy(true);
    try { const r = await base44.functions.invoke("assignUnassigned", { action }); setCounts(r.data); }
    catch (e) { setMsg(e?.response?.data?.error || e.message); }
    setBusy(false);
  };
  const check = () => run("check");
  useEffect(() => { if (rec?.value) check(); }, [rec?.id]);
  const total = counts ? counts.tickets + counts.appointments + counts.tasks : 0;
  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Assign new work to</h3>
        <p className="text-xs text-muted-foreground">New tickets, appointments and CRM tasks created without an engineer are given to this person — from forms, emails, bookings, recurring schedules and RMM alerts. You can still change it on each one.</p>
      </div>
      <select value={email} onChange={e => save(e.target.value)}
        className="w-full max-w-sm rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
        <option value="">— Nobody (leave unassigned) —</option>
        {users.map(u => <option key={u.id} value={u.email}>{u.full_name || u.email}</option>)}
      </select>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
      {email && counts && (
        counts.applied
          ? <p className="text-xs text-emerald-600 font-medium">Assigned {total} item{total === 1 ? "" : "s"} to {counts.assignee}.</p>
          : total > 0
            ? <div className="flex items-center gap-3 flex-wrap">
                <p className="text-xs text-muted-foreground">Still unassigned: {counts.tickets} open ticket{counts.tickets === 1 ? "" : "s"}, {counts.appointments} upcoming appointment{counts.appointments === 1 ? "" : "s"}, {counts.tasks} open task{counts.tasks === 1 ? "" : "s"}.</p>
                <Button type="button" size="sm" disabled={busy} onClick={() => run("apply")}>{busy ? "Assigning…" : `Assign them to ${counts.assignee}`}</Button>
              </div>
            : <p className="text-xs text-emerald-600">Nothing open is unassigned.</p>
      )}
    </div>
  );
}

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
    ? [...FIELDS, ...VAT_FIELDS, ...BANK_FIELDS, ...OTHER_FIELDS]
    : [...FIELDS, ...VAT_FIELDS, ...BANK_FIELDS, ...OTHER_FIELDS, ...FY_FIELDS, CUTOVER_FIELD];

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
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">VAT</p>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" className="mt-1 h-4 w-4"
            checked={String(values.company_vat_registered || "").toLowerCase() === "true"}
            onChange={e => setValues(v => ({ ...v, company_vat_registered: e.target.checked ? "true" : "false" }))} />
          <span>
            <span className="text-sm font-medium text-foreground">VAT registered</span>
            <span className="block text-xs text-muted-foreground">
              {String(values.company_vat_registered || "").toLowerCase() === "true"
                ? "VAT is added to invoices, quotes, product prices and receipts, and shown on them with your VAT number."
                : "Not registered: prices are charged as they are, with no VAT added and no VAT shown anywhere. Tick this if you register."}
            </span>
          </span>
        </label>
        {String(values.company_vat_registered || "").toLowerCase() === "true" && (
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">VAT number</label>
              <Input value={values.company_vat_number || ""} onChange={e => setValues(v => ({ ...v, company_vat_number: e.target.value }))} placeholder="GB123456789" className="bg-background" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Standard rate %</label>
              <Input type="number" min={0} max={100} value={values.company_vat_rate || "20"} onChange={e => setValues(v => ({ ...v, company_vat_rate: e.target.value }))} className="bg-background" />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Registered from</label>
              <Input type="date" value={values.company_vat_from || ""} onChange={e => setValues(v => ({ ...v, company_vat_from: e.target.value }))} className="bg-background" />
            </div>
            <p className="col-span-3 text-xs text-muted-foreground">Documents dated before the registration date stay without VAT. Products keep their own rate (e.g. 0% items).</p>
          </div>
        )}
        {!isLegacy && String(values.company_vat_registered || "").toLowerCase() !== "true" && <VatCleanup />}
        {!isLegacy && <ProductVatPrices registered={String(values.company_vat_registered || "").toLowerCase() === "true"} />}
        {!isLegacy && <RecurringVatPrices registered={String(values.company_vat_registered || "").toLowerCase() === "true"} />}
      </div>

      {!isLegacy && <DefaultAssignee />}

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