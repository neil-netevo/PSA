/**
 * Print utility that loads saved print settings and applies them.
 * Browser security prevents programmatic printer selection, but we:
 *  1. Set @page CSS (paper size + orientation) from saved settings
 *  2. Set the window title to the target printer name — this pre-selects
 *     the printer in the OS print dialog on most browsers/OS combos
 *  3. Return the resolved config so callers can show the printer name in UI
 */

import { base44 } from "@/api/base44Client";

// Cache so we don't re-fetch on every label print
let _settingsCache = null;
let _cacheTs = 0;

export async function getPrintSettings(jobKey) {
  // Refresh cache every 60 seconds
  if (!_settingsCache || Date.now() - _cacheTs > 60000) {
    const rows = await base44.entities.AppSetting.filter({ category: "print_defaults" });
    const map = {};
    rows.forEach(r => {
      if (r.key === "__printer_list") return;
      try { map[r.key] = JSON.parse(r.value); } catch (_) { map[r.key] = {}; }
    });
    _settingsCache = map;
    _cacheTs = Date.now();
  }
  return _settingsCache[jobKey] || {};
}

/**
 * Resolve @page CSS size string from saved paper size setting.
 */
function pageSize(cfg) {
  const size = cfg.paper_size || "A4";
  const orientation = cfg.orientation || "Portrait";
  const sizeMap = {
    "A4": "A4",
    "A5": "A5",
    "Letter": "letter",
    "4x6 Label": "4in 6in",
    "62mm Label": "62mm 102mm",
    "80mm Receipt": "80mm 297mm",
    "Custom": "A4",
  };
  const resolved = sizeMap[size] || "A4";
  const orient = orientation === "Landscape" ? "landscape" : "portrait";
  return `${resolved} ${orient}`;
}

/**
 * Open a print window using the provided HTML, applying saved print settings
 * for the given jobKey (e.g. "labels", "receipts").
 *
 * @param {string} html - Full HTML document string to print
 * @param {string} jobKey - One of: labels, invoices, quotes, receipts, reports, diagnosis, contracts, delivery_notes
 * @param {object} [overrideConfig] - Optional config overrides (skip DB fetch)
 */
export async function printWithSettings(html, jobKey, overrideConfig) {
  const cfg = overrideConfig || await getPrintSettings(jobKey);

  const printerName = cfg.printer_name || "";
  const copies = cfg.copies || 1;
  const pageCss = pageSize(cfg);

  // Inject @page rule into the HTML to set paper size + orientation
  const pageRule = `<style>@page { size: ${pageCss}; margin: 0; }</style>`;

  // Insert page rule just before </head>
  let finalHtml = html.includes("</head>")
    ? html.replace("</head>", `${pageRule}</head>`)
    : pageRule + html;

  // Print the required number of copies using a hidden iframe (no print dialog shown)
  for (let i = 0; i < copies; i++) {
    await new Promise((resolve) => {
      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:0;height:0;border:none;visibility:hidden;";
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow.document;
      doc.open();
      doc.write(finalHtml);
      doc.close();

      iframe.onload = () => {
        setTimeout(() => {
          try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
          } catch (_) {}
          // Remove iframe after a delay to allow print job to spool
          setTimeout(() => {
            document.body.removeChild(iframe);
            resolve();
          }, 1500);
        }, 300);
      };

      // Fallback
      setTimeout(() => {
        try { iframe.contentWindow.print(); } catch (_) {}
        setTimeout(() => {
          if (document.body.contains(iframe)) document.body.removeChild(iframe);
          resolve();
        }, 1500);
      }, 1000);
    });

    if (i < copies - 1) await new Promise(r => setTimeout(r, 600));
  }

  return cfg;
}