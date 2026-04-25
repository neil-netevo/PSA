/**
 * Print utility — fetches print settings from the backend autoPrint function,
 * then prints via window.print() with CSS @page sizing applied.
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
 * Print HTML with settings by opening a new window
 */
export async function printWithSettings(html, jobKey, overrideConfig) {
  const cfg = overrideConfig || await getPrintSettings(jobKey);
  const copies = cfg.copies || 1;
  const pageCss = pageSizeCss(cfg);

  // Inject @page CSS
  const pageRule = `<style>@page { size: ${pageCss}; margin: 0; }</style>`;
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
      
      // Wait for content to load then print
      await new Promise(resolve => {
        const checkReady = () => {
          try {
            if (printWindow.document.readyState === 'complete') {
              printWindow.focus();
              printWindow.print();
              // Keep window open; browser will close it after print dialog
              setTimeout(resolve, 500);
            } else {
              setTimeout(checkReady, 100);
            }
          } catch (e) {
            console.error('[printWithSettings] Error during print:', e);
            resolve();
          }
        };
        setTimeout(checkReady, 100);
      });

      if (i < copies - 1) {
        await new Promise(r => setTimeout(r, 1000));
      }
    } catch (err) {
      console.error('[printWithSettings] Error:', err);
      try { printWindow.close(); } catch (_) {}
    }
  }

  return cfg;
}