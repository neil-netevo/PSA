export async function printProductSheet(product, categoryName, logoUrl) {
  const stripHtml = (html) => {
    if (!html) return "";
    return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  };

  const vatRate = product.vat_rate ?? 20;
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
  ].filter(Boolean);

  const metaHtml = metaRows.map(([label, value]) => `
    <tr>
      <td style="color:#6b7280; padding:8px 0; border-bottom:1px solid #e5e7eb; font-size:14px; width:40%;">${label}</td>
      <td style="font-weight:600; padding:8px 0; border-bottom:1px solid #e5e7eb; font-size:14px; color:#111;">${value}</td>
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
    .page { width: 210mm; min-height: 297mm; display: flex; flex-direction: column; }
    .header { background: #1e3a8a; padding: 24px 36px; display: flex; justify-content: space-between; align-items: center; }
    .header-right { text-align: right; }
    .company-name { color: #fff; font-size: 20px; font-weight: bold; margin-bottom: 4px; }
    .company-sub { color: #bfdbfe; font-size: 12px; line-height: 1.6; }
    .sheet-label { color: #bfdbfe; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 4px; }
    .sheet-date { color: #bfdbfe; font-size: 12px; }
    .name-bar { background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 20px 36px; }
    .product-name { font-size: 26px; font-weight: bold; color: #1e3a8a; margin-bottom: 8px; }
    .badges { display: flex; gap: 8px; flex-wrap: wrap; }
    .badge { font-size: 12px; padding: 3px 12px; border-radius: 20px; font-weight: 600; }
    .badge-blue { background: #dbeafe; color: #1e40af; }
    .badge-grey { background: #f1f5f9; color: #475569; }
    .body { display: flex; flex: 1; }
    .left { width: 200px; flex-shrink: 0; padding: 28px 24px 28px 36px; border-right: 1px solid #e2e8f0; }
    .product-img { width: 100%; height: 180px; object-fit: contain; border-radius: 8px; border: 1px solid #e5e7eb; background: #f9fafb; display: block; }
    .img-placeholder { width: 100%; height: 180px; border-radius: 8px; border: 1px solid #e5e7eb; background: #f3f4f6; display: flex; align-items: center; justify-content: center; color: #9ca3af; font-size: 13px; }
    .price-box { margin-top: 20px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
    .price-header { background: #1e3a8a; padding: 8px 14px; color: #bfdbfe; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; }
    .price-body { padding: 14px; background: #fff; }
    .price-ex { font-size: 38px; font-weight: bold; color: #111; line-height: 1; }
    .price-ex-label { color: #9ca3af; font-size: 12px; margin-top: 4px; }
    .price-inc-row { margin-top: 10px; padding-top: 10px; border-top: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; }
    .price-inc-label { color: #6b7280; font-size: 12px; }
    .price-inc-val { font-size: 17px; font-weight: 600; color: #374151; }
    .right { flex: 1; padding: 28px 36px 28px 24px; }
    .section-label { font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #9ca3af; margin-bottom: 10px; }
    .description { font-size: 14px; color: #374151; line-height: 1.8; margin-bottom: 28px; }
    .specs-table { width: 100%; border-collapse: collapse; }
    .footer { border-top: 3px solid #1e3a8a; padding: 12px 36px; display: flex; justify-content: space-between; align-items: center; background: #f8fafc; }
    .footer-text { color: #6b7280; font-size: 11px; }
    .footer-url { color: #1e3a8a; font-size: 11px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="page">
    <!-- Header -->
    <div class="header">
      <div>
        ${logoUrl ? `<img src="${logoUrl}" style="height:60px; display:block; margin-bottom:8px;" />` : `<div class="company-name">ClickIT Group Ltd</div>`}
        <div class="company-sub">
          11 Brook Square, Rugeley, Staffs WS15 2DU<br>
          Tel: 01543 755 030 &nbsp;·&nbsp; contact@clickitgroup.co.uk
        </div>
      </div>
      <div class="header-right">
        <div class="sheet-label">Product Sheet</div>
        <div class="sheet-date">${today}</div>
        ${product.product_id ? `<div style="color:#bfdbfe; font-size:12px; margin-top:4px;">Ref: ${product.product_id}</div>` : ''}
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
      <!-- Left col -->
      <div class="left">
        ${product.photo_url
          ? `<img src="${product.photo_url}" class="product-img" />`
          : `<div class="img-placeholder">No Image</div>`
        }
        <!-- Price -->
        <div class="price-box">
          <div class="price-header">Sell Price</div>
          <div class="price-body">
            <div class="price-ex">£${sellPrice.toFixed(2)}</div>
            <div class="price-ex-label">ex. VAT</div>
            <div class="price-inc-row">
              <span class="price-inc-label">Inc. VAT (${vatRate}%)</span>
              <span class="price-inc-val">£${priceIncVat.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Right col -->
      <div class="right">
        ${description ? `
          <div class="section-label">Description</div>
          <div class="description">${description}</div>
        ` : ''}
        ${metaHtml ? `
          <div class="section-label">Specifications</div>
          <table class="specs-table">${metaHtml}</table>
        ` : ''}
      </div>
    </div>

    <!-- Footer -->
    <div class="footer">
      <div class="footer-text">All prices subject to change. E&amp;OE. Prices shown exclusive of VAT unless stated.</div>
      <div class="footer-url">www.clickitgroup.co.uk</div>
    </div>
  </div>
</body>
</html>`;

  const win = window.open('', '_blank');
  win.document.write(html);
  win.document.close();
  // Auto-trigger print dialog after content loads
  win.onload = () => win.print();
}