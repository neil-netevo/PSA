import { useState } from "react";

/**
 * Reusable Ex-VAT / Inc-VAT toggle for price entry.
 *
 * Stores ex-VAT values internally; when "Inc" is active the displayed value
 * is grossed up and user input is divided back to ex-VAT on change.
 *
 * Usage:
 *   const { incVat, setIncVat, displayValue, onValueChange } = useVatToggle(storedValue, vatRate);
 *   <VatToggle incVat={incVat} setIncVat={setIncVat} />
 *   <Input value={displayValue} onChange={e => onStoredChange(onValueChange(e.target.value))} />
 */
export function VatToggle({ incVat, setIncVat, size = "sm", className = "" }) {
  const btn = size === "xs"
    ? "px-1.5 py-0.5 text-[10px]"
    : "px-2.5 py-1 text-xs";
  return (
    <div className={`flex items-center rounded-md border border-border overflow-hidden ${className}`}>
      <button type="button" onClick={() => setIncVat(false)}
        className={`${btn} transition-colors ${!incVat ? "bg-slate-700 text-white" : "text-muted-foreground hover:bg-muted"}`}>Ex VAT</button>
      <button type="button" onClick={() => setIncVat(true)}
        className={`${btn} transition-colors ${incVat ? "bg-blue-600 text-white" : "text-muted-foreground hover:bg-muted"}`}>Inc VAT</button>
    </div>
  );
}

/** Convert a stored ex-VAT value to the display value (inc-VAT when toggled on). */
export function toDisplayValue(storedValue, vatRate, incVat) {
  const v = parseFloat(storedValue) || 0;
  if (!incVat) return v;
  const rate = (parseFloat(vatRate) || 0) / 100;
  return +((v * (1 + rate)).toFixed(2));
}

/** Convert a user-entered value back to the stored ex-VAT value. */
export function fromDisplayValue(displayValue, vatRate, incVat) {
  const v = parseFloat(displayValue);
  if (isNaN(v)) return 0;
  if (!incVat) return v;
  const rate = (parseFloat(vatRate) || 0) / 100;
  return v / (1 + rate);
}

export { useState };