import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

async function fetchImageAsBase64(url) {
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateProductSheetPDF(product, categoryName, logoUrl) {
  const logoBase64 = logoUrl ? await fetchImageAsBase64(logoUrl) : null;
  const photoBase64 = product.photo_url ? await fetchImageAsBase64(product.photo_url) : null;

  const vatRate = product.vat_rate ?? 20;
  const sellPrice = product.sell_price || 0;
  const priceIncVat = sellPrice * (1 + vatRate / 100);

  const stripHtml = (html) => {
    if (!html) return "";
    return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  };

  const description = stripHtml(product.description || product.short_description || "");
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  // Build meta rows only for fields that exist
  const metaRows = [
    product.condition   ? ['Condition',   product.condition]   : null,
    product.product_type? ['Type',        product.product_type]: null,
    product.warranty    ? ['Warranty',    product.warranty]    : null,
    product.vendor      ? ['Vendor',      product.vendor]      : null,
    product.sku         ? ['SKU',         product.sku]         : null,
    product.barcode     ? ['Barcode',     product.barcode]     : null,
  ].filter(Boolean);

  const metaHtml = metaRows.map(([label, value]) => `
    <div style="display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #e5e7eb;">
      <span style="color:#6b7280; font-size:15px;">${label}</span>
      <span style="font-weight:600; font-size:15px; color:#111; text-align:right; max-width:65%;">${value}</span>
    </div>
  `).join('');

  const htmlContent = `
    <html>
      <head>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: Arial, sans-serif; color: #111; background: #fff; width: 1240px; }
        </style>
      </head>
      <body>
        <!-- Blue header band -->
        <div style="background:#1e3a8a; padding:28px 48px; display:flex; justify-content:space-between; align-items:center;">
          <div>
            ${logoBase64
              ? `<img src="${logoBase64}" style="height:70px; display:block; margin-bottom:8px;" />`
              : `<div style="color:#fff; font-size:24px; font-weight:bold; margin-bottom:8px;">ClickIT Group Ltd</div>`
            }
            <div style="color:#bfdbfe; font-size:14px; line-height:1.6;">
              11 Brook Square, Rugeley, Staffs WS15 2DU<br>
              Tel: 01543 755 030 &nbsp;·&nbsp; contact@clickitgroup.co.uk
            </div>
          </div>
          <div style="text-align:right;">
            <div style="color:#fff; font-size:13px; letter-spacing:2px; text-transform:uppercase; opacity:0.7; margin-bottom:6px;">Product Sheet</div>
            <div style="color:#fff; font-size:13px; opacity:0.7;">${today}</div>
            ${product.product_id ? `<div style="color:#bfdbfe; font-size:13px; margin-top:4px;">Ref: ${product.product_id}</div>` : ''}
          </div>
        </div>

        <!-- Product name bar -->
        <div style="background:#f8fafc; border-bottom:1px solid #e2e8f0; padding:24px 48px;">
          <div style="font-size:30px; font-weight:bold; color:#1e3a8a; margin-bottom:6px;">${product.name || ""}</div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            ${categoryName ? `<span style="background:#dbeafe; color:#1e40af; font-size:13px; padding:3px 12px; border-radius:20px; font-weight:600;">${categoryName}</span>` : ''}
            ${product.condition ? `<span style="background:#f1f5f9; color:#475569; font-size:13px; padding:3px 12px; border-radius:20px;">${product.condition}</span>` : ''}
            ${product.product_type ? `<span style="background:#f1f5f9; color:#475569; font-size:13px; padding:3px 12px; border-radius:20px;">${product.product_type}</span>` : ''}
          </div>
        </div>

        <!-- Main content -->
        <div style="display:flex; gap:0; padding:0;">

          <!-- Left: Image -->
          <div style="width:420px; flex-shrink:0; padding:36px 36px 36px 48px; border-right:1px solid #e2e8f0;">
            ${photoBase64
              ? `<img src="${photoBase64}" style="width:100%; max-height:320px; object-fit:contain; border-radius:8px; border:1px solid #e5e7eb; background:#f9fafb;" />`
              : `<div style="width:100%; height:280px; border-radius:8px; border:1px solid #e5e7eb; background:#f3f4f6; display:flex; align-items:center; justify-content:center; color:#9ca3af; font-size:16px;">No Image Available</div>`
            }

            <!-- Price block below image -->
            <div style="margin-top:28px; border:1px solid #e2e8f0; border-radius:10px; overflow:hidden;">
              <div style="background:#1e3a8a; padding:10px 18px;">
                <div style="color:#bfdbfe; font-size:12px; letter-spacing:1px; text-transform:uppercase;">Sell Price</div>
              </div>
              <div style="padding:16px 18px; background:#fff;">
                <div style="font-size:44px; font-weight:bold; color:#111; line-height:1;">£${sellPrice.toFixed(2)}</div>
                <div style="color:#6b7280; font-size:14px; margin-top:6px;">ex. VAT</div>
                <div style="margin-top:12px; padding-top:12px; border-top:1px solid #f1f5f9; display:flex; justify-content:space-between; align-items:center;">
                  <span style="color:#6b7280; font-size:14px;">Inc. VAT (${vatRate}%)</span>
                  <span style="font-size:20px; font-weight:600; color:#374151;">£${priceIncVat.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Right: Details -->
          <div style="flex:1; padding:36px 48px 36px 36px;">

            <!-- Description -->
            ${description ? `
              <div style="margin-bottom:28px;">
                <div style="font-size:13px; font-weight:700; letter-spacing:1px; text-transform:uppercase; color:#9ca3af; margin-bottom:10px;">Description</div>
                <div style="font-size:16px; color:#374151; line-height:1.8;">${description}</div>
              </div>
            ` : ''}

            <!-- Specifications -->
            ${metaHtml ? `
              <div>
                <div style="font-size:13px; font-weight:700; letter-spacing:1px; text-transform:uppercase; color:#9ca3af; margin-bottom:10px;">Specifications</div>
                ${metaHtml}
              </div>
            ` : ''}
          </div>
        </div>

        <!-- Footer -->
        <div style="border-top:3px solid #1e3a8a; padding:14px 48px; display:flex; justify-content:space-between; align-items:center; background:#f8fafc; margin-top:auto;">
          <div style="color:#6b7280; font-size:13px;">All prices subject to change. E&OE. Prices shown exclusive of VAT unless stated.</div>
          <div style="color:#1e3a8a; font-size:13px; font-weight:600;">www.clickitgroup.co.uk</div>
        </div>
      </body>
    </html>
  `;

  const container = document.createElement('div');
  container.innerHTML = htmlContent;
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  container.style.width = '1240px';
  document.body.appendChild(container);

  const canvas = await html2canvas(container, { scale: 2, logging: false, useCORS: true });
  document.body.removeChild(container);

  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = 210;
  const margin = 0;
  const imgWidth = pageWidth - margin * 2;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/png');
  pdf.addImage(imgData, 'PNG', margin, margin, imgWidth, imgHeight);

  return pdf;
}