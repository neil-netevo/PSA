import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

const DEFAULTS = ["Cash", "BACS", "Cheque", "Square", "Klarna", "PayPal", "SumUp", "On Account"];

export function usePaymentMethods() {
  const [paymentMethods, setPaymentMethods] = useState(DEFAULTS);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "payment_methods" }).then(res => {
      if (res?.length && res[0].value) {
        try { setPaymentMethods(JSON.parse(res[0].value)); } catch {}
      }
    }).catch(() => {});
  }, []);

  return paymentMethods;
}