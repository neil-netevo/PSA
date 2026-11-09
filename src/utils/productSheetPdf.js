import { base44 } from "@/api/base44Client";
import { vatFor, lineRate } from "@/lib/vat";
import { currentCompany } from "@/lib/company";

async function loadCompanySettings() {
  try {
    const settings = await base44.entities.AppSetting.filter({ category: "company" });
    const map = {};
    settings.forEach(s => { map[s.key] = s.value; });
    return map;
  } catch {
    return {};
  }
}

export async function printProductSheet(product, categoryName) {
  const co = await currentCompany();

  const logoUrl = co.company_logo_url || "";
  const companyName = co.company_name || "";
  const companyAddress = (co.company_address || "").replace(/\n/g, "  ·  ");
  const companyPhone = co.company_phone || "";
  const companyEmail = co.company_support_email || co.company_email || "";
  const companyWebsite = co.company_website || "";

  const stripHtml = (html) => {
    if (!html) return "";
    return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  };

  const vat = vatFor();
  const vatRate = lineRate(product.vat_rate, vat);
  const sellPrice = product.sell_price || 0;
  const priceIncVat = sellPrice * (1 + vatRate / 100);
  const description = stripHtml(product.description || product.short_description || "");
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  const metaRows = [
    product.condition    ? ['Condition',  product.condition]    : null,
    product.product_type ? ['Type',       product.product_type] : null,
    product.warranty     ? ['Warranty',   product.warranty]     : null,
    product.vendor       ? ['Vendor',     product.vendor]       : null,
    product.sku          ? ['SKU',        product.sku]          : null,
    product.barcode      ? ['Barcode',    product.barcode]      : null,
    product.location     ? ['Location',   product.location]     : null,
  ].filter(Boolean);

  const metaHtml = metaRows.map(([label, value]) => `
    <tr>
      <td style="color:#6b7280; padding:6px 0; border-bottom:1px solid #e5e7eb; font-size:13px; width:38%;">${label}</td>
      <td style="font-weight:600; padding:6px 0; border-bottom:1px solid #e5e7eb; font-size:13px; color:#111827;">${value}</td>
    </tr>
  `).join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${product.name || 'Product Sheet'}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; color: #111; background: #fff; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      @page { margin: 0; size: A4 portrait; }
    }
    .page {
      width: 210mm;
      height: 297mm;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    /* ── Header ── */
    .header {
      background: #1e3a8a;
      padding: 16px 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-shrink: 0;
    }
    .company-name { color: #fff; font-size: 18px; font-weight: bold; margin-bottom: 3px; }
    .company-sub  { color: #bfdbfe; font-size: 11px; line-height: 1.5; }
    .header-right { text-align: right; }
    .sheet-label  { color: #bfdbfe; font-size: 10px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 3px; }
    .sheet-date   { color: #fff; font-size: 12px; font-weight: 600; }
    .sheet-ref    { color: #bfdbfe; font-size: 11px; margin-top: 3px; }
    /* ── Name bar ── */
    .name-bar {
      background: #f8fafc;
      border-bottom: 2px solid #1e3a8a;
      padding: 12px 28px;
      flex-shrink: 0;
    }
    .product-name { font-size: 22px; font-weight: bold; color: #1e3a8a; margin-bottom: 6px; line-height: 1.2; }
    .badges { display: flex; gap: 6px; flex-wrap: wrap; }
    .badge { font-size: 11px; padding: 2px 10px; border-radius: 20px; font-weight: 600; }
    .badge-blue { background: #dbeafe; color: #1e40af; }
    .badge-grey { background: #f1f5f9; color: #475569; }
    /* ── Body ── */
    .body { display: flex; flex: 1; overflow: hidden; }
    /* Left column */
    .left {
      width: 185px;
      flex-shrink: 0;
      padding: 20px 18px 20px 28px;
      border-right: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .product-img {
      width: 100%;
      height: 155px;
      object-fit: contain;
      border-radius: 6px;
      border: 1px solid #e5e7eb;
      background: #f9fafb;
      display: block;
    }
    .img-placeholder {
      width: 100%;
      height: 155px;
      border-radius: 6px;
      border: 1px solid #e5e7eb;
      background: #f3f4f6;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #9ca3af;
      font-size: 12px;
    }
    /* Price box */
    .price-box { border: 1.5px solid #1e3a8a; border-radius: 8px; overflow: hidden; }
    .price-header {
      background: #1e3a8a;
      padding: 6px 12px;
      color: #bfdbfe;
      font-size: 10px;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      font-weight: 700;
    }
    .price-body { padding: 12px; background: #fff; }
    .price-ex {
      font-size: 30px;
      font-weight: bold;
      color: #111827;
      line-height: 1;
      letter-spacing: -0.5px;
    }
    .price-ex-label { color: #6b7280; font-size: 11px; margin-top: 3px; }
    .price-divider { border: none; border-top: 1px solid #e5e7eb; margin: 10px 0; }
    .price-inc-label { color: #6b7280; font-size: 11px; margin-bottom: 2px; }
    .price-inc-val { font-size: 18px; font-weight: 700; color: #1e3a8a; }
    .price-vat-note { font-size: 10px; color: #9ca3af; margin-top: 2px; }
    /* Stock info */
    .stock-box {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 12px;
      background: #f8fafc;
    }
    .stock-label { font-size: 10px; color: #9ca3af; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
    .stock-val { font-size: 16px; font-weight: 700; color: #111827; }
    .stock-unit { font-size: 11px; color: #6b7280; font-weight: 400; }
    /* Right column */
    .right {
      flex: 1;
      padding: 20px 28px 20px 20px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .section-label {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      color: #9ca3af;
      margin-bottom: 6px;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 4px;
    }
    .description {
      font-size: 13px;
      color: #374151;
      line-height: 1.7;
    }
    .specs-table { width: 100%; border-collapse: collapse; }
    /* Footer */
    .footer {
      border-top: 3px solid #1e3a8a;
      padding: 10px 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f8fafc;
      flex-shrink: 0;
    }
    .footer-text { color: #6b7280; font-size: 10px; }
    .footer-url  { color: #1e3a8a; font-size: 11px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="page">
    <!-- Header -->
    <div class="header">
      <div>
        ${logoUrl
          ? `<img src="${logoUrl}" style="height:48px; display:block; margin-bottom:6px;" />`
          : companyName ? `<div class="company-name">${companyName}</div>` : ''}
        <div class="company-sub">
          ${[companyAddress, companyPhone, companyEmail].filter(Boolean).join('&nbsp;·&nbsp;')}
        </div>
      </div>
      <div class="header-right">
        <div class="sheet-label">Product Sheet</div>
        <div class="sheet-date">${today}</div>
        ${product.product_id ? `<div class="sheet-ref">Ref: ${product.product_id}</div>` : ''}
      </div>
    </div>

    <!-- Product name bar -->
    <div class="name-bar">
      <div class="product-name">${product.name || ''}</div>
      <div class="badges">
        ${categoryName ? `<span class="badge badge-blue">${categoryName}</span>` : ''}
        ${product.condition ? `<span class="badge badge-grey">${product.condition}</span>` : ''}
        ${product.product_type ? `<span class="badge badge-grey">${product.product_type}</span>` : ''}
      </div>
    </div>

    <!-- Body -->
    <div class="body">
      <!-- Left column -->
      <div class="left">
        ${product.photo_url
          ? `<img src="${product.photo_url}" class="product-img" />`
          : `<div class="img-placeholder">No Image</div>`}

        <!-- Price box -->
        <div class="price-box">
          <div class="price-header">Sell Price</div>
          <div class="price-body">
            <div class="price-ex">£${sellPrice.toFixed(2)}</div>
            ${vat.on ? `<div class="price-ex-label">ex. VAT</div>
            <hr class="price-divider" />
            <div class="price-inc-label">Inc. VAT (${vatRate}%)</div>
            <div class="price-inc-val">£${priceIncVat.toFixed(2)}</div>
            <div class="price-vat-note">VAT @ ${vatRate}% = £${(priceIncVat - sellPrice).toFixed(2)}</div>` : ''}
          </div>
        </div>

        ${product.maintain_stock !== false && product.stock_quantity !== undefined ? `
        <div class="stock-box">
          <div class="stock-label">Stock</div>
          <div class="stock-val">${product.stock_quantity ?? 0} <span class="stock-unit">in stock</span></div>
        </div>` : ''}
      </div>

      <!-- Right column -->
      <div class="right">
        ${description ? `
          <div>
            <div class="section-label">Description</div>
            <div class="description">${description}</div>
          </div>
        ` : ''}
        ${metaHtml ? `
          <div>
            <div class="section-label">Specifications</div>
            <table class="specs-table">${metaHtml}</table>
          </div>
        ` : ''}
      </div>
    </div>

    <!-- Footer -->
    <div class="footer">
      <div class="footer-text">All prices subject to change. E&amp;OE.${vat.on ? ' Prices shown exclusive of VAT unless stated.' : ''}</div>
      ${companyWebsite ? `<div class="footer-url">${companyWebsite}</div>` : ''}
    </div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank');
  win.document.write(html);
  win.document.close();
  win.onload = () => win.print();
}