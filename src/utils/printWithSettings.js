/**
 * Print utility — Syncro-style autoprint
 * 
 * Fetches print settings from autoPrint backend, then:
 * 1. Opens a print window with the document
 * 2. Automatically triggers print() without waiting for user dialog
 * 3. Closes the window after print job is submitted
 *
 * jobKey values: labels | invoices | quotes | receipts | reports | diagnosis | contracts | delivery_notes
 */

import { base44 } from "@/api/base44Client";

const _cache = {};

export async function getPrintSettings(jobKey) {
  const now = Date.now();
  if (_cache[jobKey] && now - _cache[jobKey].ts < 60000) {
    return _cache[jobKey].cfg;
  }
  try {
    const res = await base44.functions.invoke('autoPrint', { jobKey });
    const cfg = res.data || {};
    _cache[jobKey] = { cfg, ts: now };
    return cfg;
  } catch (err) {
    console.warn('[printWithSettings] Could not fetch settings:', err);
    return { paper_size: 'A4', orientation: 'Portrait', copies: 1, auto_print: false };
  }
}

// Named sizes take an orientation keyword. Sizes written as two lengths can't
// (the browser drops the whole rule), so for those swap width and height instead.
export const LABEL_SIZES = ["DYMO 30334 (57 x 32mm)", "4x6 Label", "62mm Label", "80mm Receipt"];

function pageSizeCss(cfg) {
  const named = { "A4": "A4", "A5": "A5", "Letter": "letter", "Custom": "A4" };
  const dims = {
    "DYMO 30334 (57 x 32mm)": ["2.25in", "1.25in"],
    "4x6 Label": ["4in", "6in"],
    "62mm Label": ["62mm", "102mm"],
    "80mm Receipt": ["80mm", "297mm"],
  };
  const landscape = (cfg.orientation || "Portrait") === "Landscape";
  const d = dims[cfg.paper_size];
  if (d) return (landscape ? [d[1], d[0]] : d).join(" ");
  return `${named[cfg.paper_size] || "A4"} ${landscape ? "landscape" : "portrait"}`;
}

/**
 * Syncro-style autoprint: Opens print window, auto-triggers print, closes window after submission
 */
export async function printWithSettings(html, jobKey, overrideConfig) {
  const cfg = overrideConfig || await getPrintSettings(jobKey);
  const copies = cfg.copies || 1;
  const pageCss = pageSizeCss(cfg);

  // Inject @page CSS for paper size + orientation
  // Use 15mm margins for A4/A5/Letter, zero for labels/receipts
  const isLabelSize = LABEL_SIZES.includes(cfg.paper_size);
  const pageMargin = isLabelSize ? "0" : "15mm";
  let pageRule = `<style>@page { size: ${pageCss}; margin: ${pageMargin}; }</style>`;
  if (isLabelSize && cfg.paper_size !== "80mm Receipt") {
    // A label is one page: clip anything that would spill onto a second (blank) label
    const [w, h] = pageCss.split(" ");
    pageRule += `<style>@media print { html, body { margin: 0 !important; width: ${w} !important; height: ${h} !important; max-height: ${h} !important; overflow: hidden !important; } }</style>`;
  }
  const finalHtml = html.includes("</head>")
    ? html.replace("</head>", `${pageRule}</head>`)
    : pageRule + html;

  for (let i = 0; i < copies; i++) {
    const printWindow = window.open('', '_blank');
    
    if (!printWindow) {
      console.error('[printWithSettings] Popup blocked');
      alert('Popup blocked. Please allow popups for printing.');
      return cfg;
    }

    try {
      printWindow.document.write(finalHtml);
      printWindow.document.close();
      
      // Print once, after the page and its images (e.g. barcode) have loaded.
      // Don't close the window straight after print(): with "Print using system
      // dialog" Brave/Chrome return from print() while the system dialog is still
      // open, and closing the window then sends a blank page. Close it once the
      // print has finished and the window gets focus back.
      let printed = false;
      const closeLater = () => {
        let closed = false;
        const close = () => { if (closed) return; closed = true; setTimeout(() => { try { printWindow.close(); } catch (_) {} }, 500); };
        printWindow.addEventListener('focus', close);
        // No dialog still open (e.g. kiosk/silent printing) — the window keeps focus
        setTimeout(() => { try { if (printWindow.document.hasFocus()) close(); } catch (_) { close(); } }, 1500);
        setTimeout(close, 120000); // fallback: never leave it open for good
      };
      const printOnce = () => {
        if (printed) return;
        printed = true;
        try {
          printWindow.addEventListener('afterprint', closeLater, { once: true });
          printWindow.focus();
          printWindow.print();
        } catch (err) {
          console.error('[printWithSettings] Print error:', err);
        }
      };
      const whenReady = () => {
        const imgs = Array.from(printWindow.document.images || []).filter(img => !img.complete);
        if (imgs.length === 0) return setTimeout(printOnce, 100);
        let left = imgs.length;
        const done = () => { if (--left <= 0) setTimeout(printOnce, 100); };
        imgs.forEach(img => { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); });
      };

      if (printWindow.document.readyState === 'loading') {
        printWindow.addEventListener('DOMContentLoaded', whenReady);
      } else {
        whenReady();
      }
      // Failsafe: if something never loads, print anyway (still only once)
      setTimeout(printOnce, 3000);

      // Wait a bit between copies
      if (i < copies - 1) {
        await new Promise(r => setTimeout(r, 1500));
      }
    } catch (err) {
      console.error('[printWithSettings] Error:', err);
      try { printWindow.close(); } catch (_) {}
    }
  }

  return cfg;
}