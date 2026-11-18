// Click-to-call: when the business mobile is set up (MACRODROID_DIAL_URL), clicking any
// phone number in the PSA makes the mobile ring that number, so the customer sees the
// usual business number. Without it, numbers open the computer's own dialler as before.
//
// - Every <a href="tel:…"> is handled by a click listener (useClickToCall in AppLayout).
// - Buttons that aren't links call startCall(number) directly.

import { useEffect } from "react";
import { base44 } from "@/api/base44Client";

let enabled = false;
let checked = null;
let notify = null;

function checkEnabled() {
  if (!checked) {
    checked = base44.functions.invoke("phoneGateway", { action: "dial_info" })
      .then((r) => { enabled = !!r?.data?.dial_configured; return enabled; })
      .catch(() => { checked = null; return false; });
  }
  return checked;
}

/** Ring a number from the business mobile, or fall back to the computer's dialler.
 *  Returns true when the mobile was used (the server logs the call then). */
export async function startCall(number, { clientId, contactName, voicemail } = {}) {
  const raw = String(number || "").trim();
  const digits = raw.replace(/[^\d+]/g, "");
  if (!digits) return false;
  if (!(await checkEnabled())) {
    window.location.href = `tel:${digits}`;
    return false;
  }
  notify?.(voicemail
    ? { title: `Calling voicemail (${raw}) on your mobile…`, description: "Pick up the business mobile to listen." }
    : { title: `Calling ${raw} on your mobile…` });
  try {
    const r = await base44.functions.invoke("phoneGateway", { action: "dial", number: digits, client_id: clientId, contact_name: contactName, ...(voicemail ? { purpose: "voicemail" } : {}) });
    if (!r?.data?.ok) notify?.({ title: "Couldn't start the call", description: r?.data?.error || "Unknown error", variant: "destructive" });
  } catch (err) {
    notify?.({ title: "Couldn't start the call", description: err?.message || String(err), variant: "destructive" });
  }
  return true;
}

export function useClickToCall(toast) {
  useEffect(() => {
    notify = toast;
    checkEnabled();

    // Capture phase on document: runs before React's own onClick handlers, so pages that
    // also set window.location to tel: (or log the call themselves) don't run as well.
    const onClick = (e) => {
      if (!enabled || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const a = e.target?.closest?.('a[href^="tel:"]');
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      const number = decodeURIComponent(a.getAttribute("href").slice(4));
      const clientId = a.closest("[data-client-id]")?.getAttribute("data-client-id") || undefined;
      startCall(number, { clientId });
    };
    document.addEventListener("click", onClick, true);
    return () => { document.removeEventListener("click", onClick, true); };
  }, []);
}
