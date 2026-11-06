// Click-to-call: when the business mobile is set up (MACRODROID_DIAL_URL), clicking any
// phone number link (tel:) in the PSA makes the mobile ring that number, so the customer
// sees the usual business number. Without it, tel: links behave as normal.

import { useEffect } from "react";
import { base44 } from "@/api/base44Client";

export function useClickToCall(toast) {
  useEffect(() => {
    let enabled = false;
    let alive = true;
    base44.functions.invoke("phoneGateway", { action: "dial_info" })
      .then((r) => { if (alive) enabled = !!r?.data?.dial_configured; })
      .catch(() => {});

    const onClick = async (e) => {
      if (!enabled || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const a = e.target?.closest?.('a[href^="tel:"]');
      if (!a) return;
      e.preventDefault();
      const number = decodeURIComponent(a.getAttribute("href").slice(4)).trim();
      const clientId = a.closest("[data-client-id]")?.getAttribute("data-client-id") || undefined;
      toast?.({ title: `Calling ${number} on your mobile…` });
      try {
        const r = await base44.functions.invoke("phoneGateway", { action: "dial", number, client_id: clientId });
        if (!r?.data?.ok) toast?.({ title: "Couldn't start the call", description: r?.data?.error || "Unknown error", variant: "destructive" });
      } catch (err) {
        toast?.({ title: "Couldn't start the call", description: err?.message || String(err), variant: "destructive" });
      }
    };
    document.addEventListener("click", onClick, true);
    return () => { alive = false; document.removeEventListener("click", onClick, true); };
  }, []);
}
