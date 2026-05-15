import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

const LOGO_URL = "https://i.imgur.com/placeholder.png"; // will be fetched from settings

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

  const htmlContent = `
    <html>
      <head>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: Arial, sans-serif; padding: 40px; color: #111; background: #fff; font-size: 18px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #1e40af; padding-bottom: 20px; margin-bottom: 30px; }
          .company-info { font-size: 16px; color: #444; line-height: 1.5; }
          .company-name { font-size: 20px; font-weight: bold; color: #111; margin-bottom: 4px; }
          .product-title { font-size: 30px; font-weight: bold; color: #1e40af; margin-bottom: 6px; }
          .badge { display: inline-block; background: #e0e7ff; color: #1e40af; font-size: 14px; padding: 3px 10px; border-radius: 20px; margin-bottom: 20px; }
          .product-body { display: flex; gap: 30px; margin-bottom: 30px; }
          .product-image { width: 340px; height: 280px; object-fit: contain; border: 1px solid #e5e7eb; border-radius: 8px; background: #f9fafb; flex-shrink: 0; }
          .product-image-placeholder { width: 340px; height: 280px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f3f4f6; flex-shrink: 0; display: flex; align-items: center; justify-content: center; color: #9ca3af; font-size: 16px; }
          .product-info { flex: 1; }
          .description { font-size: 17px; color: #374151; line-height: 1.7; margin-bottom: 24px; }
          .price-box { background: #f0fdf4; border: 2px solid #22c55e; border-radius: 10px; padding: 16px 20px; display: inline-block; margin-bottom: 20px; }
          .price-label { font-size: 14px; color: #6b7280; margin-bottom: 4px; }
          .price-value { font-size: 32px; font-weight: bold; color: #111; }
          .price-inc { font-size: 15px; color: #6b7280; margin-top: 3px; }
          .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
          .meta-item { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px 14px; }
          .meta-label { font-size: 13px; color: #9ca3af; margin-bottom: 2px; }
          .meta-value { font-size: 16px; font-weight: 600; color: #111; }
          .footer { border-top: 2px solid #1e40af; padding-top: 16px; display: flex; justify-content: space-between; align-items: center; }
          .footer-text { font-size: 14px; color: #6b7280; }
          .footer-contact { font-size: 15px; color: #1e40af; font-weight: bold; }
        </style>
      </head>
      <body>
        <!-- Header -->
        <div class="header">
          <div>
            ${logoBase64 ? `<img src="${logoBase64}" style="height: 80px; margin-bottom: 10px; display: block;" />` : ""}
            <div class="company-name">ClickIT Group Ltd</div>
            <div class="company-info">
              11 Brook Square, Rugeley, Staffs WS15 2DU<br>
              Tel: 01543 755 030 &nbsp;|&nbsp; contact@clickitgroup.co.uk<br>
              www.clickitgroup.co.uk
            </div>
          </div>
          <div style="text-align: right; color: #6b7280; font-size: 15px;">
            <div style="font-size: 20px; font-weight: bold; color: #1e40af; margin-bottom: 6px;">PRODUCT SHEET</div>
            ${product.sku ? `<div>SKU: ${product.sku}</div>` : ""}
            ${product.product_id ? `<div>ID: ${product.product_id}</div>` : ""}
            <div style="margin-top: 6px; color: #9ca3af; font-size: 13px;">${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
          </div>
        </div>

        <!-- Product Title & Category -->
        <div class="product-title">${product.name || ""}</div>
        ${categoryName ? `<div class="badge">${categoryName}</div>` : ""}

        <!-- Product Body -->
        <div class="product-body">
          ${photoBase64
            ? `<img src="${photoBase64}" class="product-image" />`
            : `<div class="product-image-placeholder">No Image</div>`
          }
          <div class="product-info">
            ${description ? `<div class="description">${description}</div>` : ""}

            <!-- Price -->
            <div class="price-box">
              <div class="price-label">Sell Price (ex. VAT)</div>
              <div class="price-value">£${sellPrice.toFixed(2)}</div>
              <div class="price-inc">Inc. VAT (${vatRate}%): £${priceIncVat.toFixed(2)}</div>
            </div>

            <!-- Meta -->
            <div class="meta-grid">
              ${product.condition ? `<div class="meta-item"><div class="meta-label">Condition</div><div class="meta-value">${product.condition}</div></div>` : ""}
              ${product.product_type ? `<div class="meta-item"><div class="meta-label">Type</div><div class="meta-value">${product.product_type}</div></div>` : ""}
              ${product.warranty ? `<div class="meta-item"><div class="meta-label">Warranty</div><div class="meta-value">${product.warranty}</div></div>` : ""}
              ${product.vendor ? `<div class="meta-item"><div class="meta-label">Vendor</div><div class="meta-value">${product.vendor}</div></div>` : ""}
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="footer">
          <div class="footer-text">All prices subject to change. E&OE.</div>
          <div class="footer-contact">contact@clickitgroup.co.uk &nbsp;|&nbsp; 01543 755 030</div>
        </div>
      </body>
    </html>
  `;

  const container = document.createElement('div');
  container.innerHTML = htmlContent;
  container.style.position = 'absolute';
  container.style.left = '-9999px';
  container.style.width = '1100px';
  document.body.appendChild(container);

  const canvas = await html2canvas(container, { scale: 2, logging: false, useCORS: true });
  document.body.removeChild(container);

  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = 210;
  const margin = 10;
  const imgWidth = pageWidth - margin * 2;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/png');
  pdf.addImage(imgData, 'PNG', margin, margin, imgWidth, imgHeight);

  return pdf;
}