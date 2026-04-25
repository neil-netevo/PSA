/**
 * Print utility — fetches print settings from the backend autoPrint function,
 * then silently prints via a hidden iframe using the resolved config.
 *
 * jobKey values: labels | invoices | quotes | receipts | reports | diagnosis | contracts | delivery_notes
 */

import { base44 } from "@/api/base44Client";

// In-memory cache per jobKey (60s TTL)
const _cache = {};

export async function getPrintSettings(jobKey) {
  const now = Date.now();
  if (_cache[jobKey] && now - _cache[jobKey].ts < 60000) {
    return _cache[jobKey].cfg;
  }
  const res = await base44.functions.invoke('autoPrint', { jobKey });
  const cfg = res.data || {};
  _cache[jobKey] = { cfg, ts: now };
  return cfg;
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
 * Print HTML silently via hidden iframe, using settings from the autoPrint backend function.
 *
 * @param {string} html    - Full HTML document string
 * @param {string} jobKey  - Print job type (receipts, labels, invoices, etc.)
 * @param {object} [overrideConfig] - Optional override (skips backend fetch)
 */
export async function printWithSettings(html, jobKey, overrideConfig) {
  const cfg = overrideConfig || await getPrintSettings(jobKey);
  const copies = cfg.copies || 1;
  const pageCss = pageSizeCss(cfg);

  // Inject @page CSS for paper size + orientation
  const pageRule = `<style>@page { size: ${pageCss}; margin: 0; }</style>`;
  const finalHtml = html.includes("</head>")
    ? html.replace("</head>", `${pageRule}</head>`)
    : pageRule + html;

  for (let i = 0; i < copies; i++) {
    await new Promise((resolve) => {
      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:0;height:0;border:none;visibility:hidden;";
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow.document;
      doc.open();
      doc.write(finalHtml);
      doc.close();

      const doprint = () => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch (_) {}
        setTimeout(() => {
          if (document.body.contains(iframe)) document.body.removeChild(iframe);
          resolve();
        }, 1500);
      };

      iframe.onload = () => setTimeout(doprint, 300);
      // Fallback if onload doesn't fire
      setTimeout(doprint, 1000);
    });

    if (i < copies - 1) await new Promise(r => setTimeout(r, 600));
  }

  return cfg;
}