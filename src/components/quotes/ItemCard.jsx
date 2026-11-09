import { useState } from "react";
import { ChevronDown, ChevronUp, TrendingUp, ExternalLink, CalendarDays } from "lucide-react";

export default function ItemCard({ item, vat = { on: false, rate: 0 }, rate = 0, isStaff = false, compact = false, showImage = true }) {
  const [showSpecs, setShowSpecs] = useState(false);

  const specs = item.tech_specs
    ? item.tech_specs.split("|").map(s => s.trim()).filter(Boolean)
    : [];

  const exVat = Number(item.unit_price || 0);
  const k = 1 + (vat.on ? rate : 0) / 100;
  const incVat = vat.on ? Number(item.unit_price_inc_vat || exVat * k) : exVat;
  const totalExVat = Number(item.total_price || exVat * (item.quantity || 1));
  const totalIncVat = vat.on ? Number(item.total_price_inc_vat || totalExVat * k) : totalExVat;
  const qty = Number(item.quantity || 1);
  const costExVat = Number(item.cost_price_ex_vat || 0);
  const margin = Number(item.margin_percent || 0);
  const monthlyIncVat = parseFloat(item.monthly_price_inc_vat) || 0;
  const annualIncVat = parseFloat(item.annual_price_inc_vat) || 0;
  const monthlySaving = monthlyIncVat > 0 && annualIncVat > 0 ? (monthlyIncVat * 12) - annualIncVat : 0;
  const savingPct = monthlySaving > 0 && monthlyIncVat > 0 ? Math.round((monthlySaving / (monthlyIncVat * 12)) * 100) : 0;
  const showRecurring = item.is_monthly_fee && monthlyIncVat > 0;
  // Always hide unit prices when recurring billing is shown, or when explicitly hidden
  const hidePrices = !!item.hide_unit_price || showRecurring;

  // ── COMPACT ──────────────────────────────────────────────────────────────
  if (compact) {
    return (
      <div className="border border-slate-200 rounded-xl bg-white p-4 hover:shadow-md transition-shadow text-slate-900">
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex-1 min-w-0">
            <h4 className="font-bold text-sm leading-tight">{item.name}</h4>
            {item.description && (
              <div className="text-xs text-muted-foreground leading-relaxed mt-1 prose prose-xs max-w-none [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_li]:my-0.5"
                dangerouslySetInnerHTML={{ __html: item.description }} />
            )}
          </div>
          {!hidePrices && !showRecurring && (
            <div className="flex items-center gap-2 flex-shrink-0 text-xs">
              {qty > 1 && <span className="text-muted-foreground">×{qty}</span>}
              <span className="font-bold text-primary whitespace-nowrap">£{totalIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
            </div>
          )}
        </div>

        {showRecurring && (
          <div className="mt-2 rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 px-3 py-2.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-blue-700 font-bold">
                <CalendarDays className="w-3.5 h-3.5" />
                <span>£{monthlyIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}<span className="font-normal text-blue-500"> / mo</span></span>
              </div>
              {annualIncVat > 0 && monthlySaving > 0 && (
                <span className="bg-green-600 text-white font-bold px-2 py-0.5 rounded-full text-xs">Save {savingPct}%</span>
              )}
            </div>
            {annualIncVat > 0 && (
              <div className="flex items-center justify-between text-green-700 font-semibold">
                <span>Pay yearly: £{annualIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })} / yr</span>
                {monthlySaving > 0 && <span className="text-green-600 font-normal">save £{monthlySaving.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>}
              </div>
            )}
          </div>
        )}

        {item.why_needed && (
          <p className="text-xs text-blue-600 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 mt-2">
            💡 {item.why_needed}
          </p>
        )}
      </div>
    );
  }

  // ── FULL CARD ─────────────────────────────────────────────────────────────
  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white hover:shadow-md transition-shadow text-slate-900">
      {showImage && item.image_url && (
        <div className="h-36 bg-slate-100 overflow-hidden flex items-center justify-center">
          <img src={item.image_url} alt={item.name} className="w-full h-full object-contain p-2"
            onError={e => { e.target.parentElement.style.display = "none"; }} />
        </div>
      )}

      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-2">
          <h4 className="font-bold text-sm leading-tight">{item.name}</h4>
          {qty > 1 && !hidePrices && !showRecurring && (
            <span className="text-xs text-muted-foreground flex-shrink-0">×{qty}</span>
          )}
        </div>

        <div className="text-xs text-muted-foreground leading-relaxed mb-3 prose prose-xs max-w-none [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_li]:my-0.5"
          dangerouslySetInnerHTML={{ __html: item.description || "" }} />

        {/* Price table — hidden when hide_unit_price is set OR when recurring replaces it */}
        {!hidePrices && !showRecurring && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 divide-y divide-slate-200 text-xs mb-3">
            <div className="flex justify-between px-3 py-1.5">
              <span className="text-slate-500">{vat.on ? "Unit (ex. VAT)" : "Unit price"}</span>
              <span className="font-semibold text-slate-800">£{exVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
            </div>
            {vat.on && <div className="flex justify-between px-3 py-1.5">
              <span className="text-slate-500">Unit (inc. VAT)</span>
              <span className="font-semibold text-slate-800">£{incVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
            </div>}
            <div className="flex justify-between px-3 py-1.5">
              <span className="font-medium text-slate-700">{qty > 1 ? "Line total" : "Total"}{vat.on ? " (inc. VAT)" : ""}</span>
              <span className="font-bold text-primary">£{totalIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        )}

        {/* Hidden price — just show total badge */}
        {hidePrices && !showRecurring && (
          <div className="flex justify-end mb-3">
            <span className="text-xs font-bold text-primary bg-primary/10 border border-primary/20 rounded-full px-3 py-1">
              {qty > 1 ? `×${qty} · ` : ""}£{totalIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}{vat.on ? " inc. VAT" : ""}
            </span>
          </div>
        )}

        {/* Recurring billing block — clean card design */}
        {showRecurring && (
          <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 p-3.5 mb-3 space-y-2">
            <div className="flex items-center gap-1.5 text-blue-600 text-xs font-semibold uppercase tracking-wide">
              <CalendarDays className="w-3.5 h-3.5" /> Subscription Pricing
            </div>
            <div className="flex items-end justify-between">
              <div>
                <p className="text-2xl font-bold text-blue-800">£{monthlyIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
                <p className="text-xs text-blue-500">per month{vat.on ? " · inc. VAT" : ""}</p>
              </div>
              {annualIncVat > 0 && monthlySaving > 0 && (
                <span className="bg-green-600 text-white font-bold px-2.5 py-1 rounded-full text-xs">Save {savingPct}%</span>
              )}
            </div>
            {annualIncVat > 0 && (
              <div className="border-t border-blue-200 pt-2 flex items-center justify-between text-xs">
                <span className="text-slate-600">Pay annually</span>
                <div className="text-right">
                  <span className="font-bold text-green-700">£{annualIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })} / yr</span>
                  {monthlySaving > 0 && (
                    <span className="block text-green-600">save £{monthlySaving.toLocaleString("en-GB", { minimumFractionDigits: 2 })} vs monthly</span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {isStaff && item.supplier_url && (
          <a href={item.supplier_url} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-xs text-primary hover:underline mb-3">
            <ExternalLink className="w-3 h-3" /> View on supplier site
          </a>
        )}

        {isStaff && costExVat > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-amber-700">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Cost: £{costExVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
            </div>
            {margin > 0 && (
              <span className="font-bold text-green-700 bg-green-100 border border-green-200 rounded px-1.5 py-0.5">
                {margin.toFixed(1)}% margin
              </span>
            )}
          </div>
        )}

        {item.why_needed && (
          <p className="text-xs text-blue-600 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 mb-3">
            💡 {item.why_needed}
          </p>
        )}

        {specs.length > 0 && (
          <button onClick={() => setShowSpecs(!showSpecs)}
            className="flex items-center gap-1.5 text-xs text-primary font-medium hover:underline">
            {showSpecs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {showSpecs ? "Hide" : "View"} Technical Specs
          </button>
        )}

        {showSpecs && specs.length > 0 && (
          <div className="mt-2 bg-slate-100 rounded-lg p-3 space-y-1">
            {specs.map((spec, i) => (
              <div key={i} className="flex items-start gap-2 text-xs">
                <span className="text-primary mt-0.5">▸</span>
                <span className="text-slate-700 font-mono">{spec}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}