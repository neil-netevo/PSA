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

function pageSizeCss(cfg) {
  const sizeMap = {
    "A4": "A4",
    "A5": "A5",
    "Letter": "letter",
    "4x6 Label": "4in 6in",
    "62mm Label": "62mm 102mm",
    "80mm Receipt": "80mm 297mm",
    "Custom": "A4",
  };
  const resolved = sizeMap[cfg.paper_size] || "A4";
  const orient = (cfg.orientation || "Portrait") === "Landscape" ? "landscape" : "portrait";
  return `${resolved} ${orient}`;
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
  const isLabelSize = ["4x6 Label", "62mm Label", "80mm Receipt"].includes(cfg.paper_size);
  const pageMargin = isLabelSize ? "0" : "15mm";
  const pageRule = `<style>@page { size: ${pageCss}; margin: ${pageMargin}; }</style>`;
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
      
      // Auto-trigger print as soon as content is ready (Syncro-style)
      // Don't wait for user interaction — just fire and close
      const printAndClose = () => {
        try {
          printWindow.focus();
          printWindow.print();
          // Close immediately after print() is called (job is queued in browser)
          setTimeout(() => {
            try { printWindow.close(); } catch (_) {}
          }, 100);
        } catch (err) {
          console.error('[printWithSettings] Print error:', err);
          try { printWindow.close(); } catch (_) {}
        }
      };

      // Wait for DOM to be ready
      if (printWindow.document.readyState === 'loading') {
        printWindow.addEventListener('DOMContentLoaded', printAndClose);
      } else {
        setTimeout(printAndClose, 100);
      }

      // Failsafe: if DOMContentLoaded doesn't fire within 1s, trigger anyway
      setTimeout(printAndClose, 1000);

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