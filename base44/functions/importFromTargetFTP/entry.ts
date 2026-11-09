import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import * as net from 'node:net';
import { Buffer } from 'node:buffer';
import { vatFor, supplierCost } from '../../shared/vat.ts';

// Map Target Components CSV headers to our Product fields
function mapRow(obj, vat) {
  const get = (...keys) => {
    for (const k of keys) {
      const val = obj[k] ?? obj[k.toLowerCase()] ?? obj[k.toUpperCase()];
      if (val !== undefined && val !== '') return String(val).trim();
    }
    return '';
  };

  const parsePrice = (v) => {
    const n = parseFloat(String(v || '').replace(/[£,$,€]/g, '').trim());
    return isNaN(n) ? 0 : n;
  };

  const vatRate = parsePrice(get('VAT_Rate', 'VATRate', 'VAT Rate') || '20') || 20;
  // Target's prices are ex-VAT. Not VAT registered: the VAT is part of our cost, and the
  // price we charge includes it.
  const costPrice = supplierCost(parsePrice(get('Product_Cost', 'Trade Price', 'TradePrice', 'Cost', 'CostPrice')), vatRate, vat);
  const marginPercent = parseFloat(obj._margin || 0) || 0;
  const sellPrice = marginPercent > 0
    ? parseFloat((costPrice * (1 + marginPercent / 100)).toFixed(2))
    : supplierCost(parsePrice(get('Product_Sell_Price', 'RRP', 'SellPrice', 'Sell Price')), vatRate, vat);

  const stockQty = parseInt(get('Stock_Level', 'StockLevel', 'Stock') || '0', 10) || 0;
  const imageUrl = get('Image_URL_(Standard)', 'Image_URL_(Large)', 'Image_URL_(Huge)', 'Image_URL_(Thumbnail)');

  return {
    name: get('Description_(Short)', 'Description_(Extended)', 'Product Name', 'Name', 'Title'),
    sku: get('Product_Code', 'Stock Code', 'StockCode', 'SKU', 'PartNo'),
    barcode: get('EAN_Code', 'EAN', 'Barcode', 'EAN13', 'GTIN'),
    product_id: get('Manufacturer_Code', 'Manufacturer Part Number', 'MPN'),
    vendor: get('Brand', 'Manufacturer', 'Supplier'),
    supplier: 'Target Components',
    cost_price: costPrice,
    sell_price: sellPrice,
    margin_percent: marginPercent,
    sub_category: get('Category_Name', 'Category', 'Product Area', 'Product_Area'),
    description: get('Description_(Short)', 'Short Description'),
    long_description: get('Description_(Extended)', 'Long Description', 'Key_Features'),
    photo_url: imageUrl || undefined,
    // Netevo doesn't hold stock: supplier stock isn't our stock.
    stock_quantity: 0,
    vat_rate: vatRate,
    taxable: true,
    is_active: true,
    maintain_stock: false,
    prices_include_vat: !vat.on,
    product_type: 'Physical',
    condition: 'New',
  };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const margin = parseFloat(body.margin || 0) || 0;
    const previewOnly = body.previewOnly === true;
    const vat = await vatFor(base44);

    let host = Deno.env.get('TARGET_FTP_HOST') || 'ftp.targetcomponents.co.uk';
    host = host.replace(/^ftp:\/\//, '').replace(/^ftps:\/\//, '').trim();
    const ftpUser = Deno.env.get('TARGET_FTP_USER');
    const ftpPass = Deno.env.get('TARGET_FTP_PASSWORD');

    const text = await ftpDownload(host, 21, ftpUser, ftpPass, 'ClickIT_FeedCSV.csv');

    // Parse CSV
    const parseCSV = (raw) => {
      const rows = [];
      let row = [], cur = '', inQuotes = false;
      const firstLine = raw.split(/\r?\n/)[0];
      const delim = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ',';
      for (let i = 0; i < raw.length; i++) {
        const ch = raw[i], next = raw[i + 1];
        if (inQuotes) {
          if (ch === '"' && next === '"') { cur += '"'; i++; }
          else if (ch === '"') inQuotes = false;
          else cur += ch;
        } else {
          if (ch === '"') inQuotes = true;
          else if (ch === delim) { row.push(cur.trim()); cur = ''; }
          else if (ch === '\n' || (ch === '\r' && next === '\n')) {
            if (ch === '\r') i++;
            row.push(cur.trim()); cur = '';
            if (row.some(v => v !== '')) rows.push(row);
            row = [];
          } else if (ch === '\r') {
            row.push(cur.trim()); cur = '';
            if (row.some(v => v !== '')) rows.push(row);
            row = [];
          } else cur += ch;
        }
      }
      row.push(cur.trim());
      if (row.some(v => v !== '')) rows.push(row);
      return rows;
    };

    const allRows = parseCSV(text);
    if (allRows.length < 2) return Response.json({ error: 'CSV is empty or unreadable' }, { status: 400 });

    const headers = allRows[0].map(h => h.replace(/^"|"$/g, '').trim());
    const products = allRows.slice(1).map(vals => {
      const obj = headers.reduce((o, h, i) => { o[h] = vals[i] ?? ''; return o; }, {});
      obj._margin = margin;
      return mapRow(obj, vat);
    }).filter(p => p.name);

    if (previewOnly) {
      return Response.json({ success: true, total: products.length, preview: products.slice(0, 5), headers });
    }

    // Bulk import in batches
    const batchSize = 100;
    let created = 0;
    for (let i = 0; i < products.length; i += batchSize) {
      const batch = products.slice(i, i + batchSize);
      await base44.entities.Product.bulkCreate(batch);
      created += batch.length;
    }

    return Response.json({ success: true, total: products.length, created });
  } catch (error) {
    console.error('FTP import error:', error);
    return Response.json({ error: error.message || 'Import failed' }, { status: 500 });
  }
});

// Manual FTP client using node:net - supports PASV and active mode
function ftpDownload(host, port, user, pass, filename) {
  return new Promise((resolve, reject) => {
    const timeout = 30000;
    let ctrl;
    const chunks = [];

    const send = (cmd) => {
      console.log('FTP >', cmd.replace(pass, '***'));
      ctrl.write(cmd + '\r\n');
    };

    const readResponse = (socket) => {
      return new Promise((res) => {
        let buf = '';
        const onData = (d) => {
          buf += d.toString();
          // FTP response ends with \r\n
          const lines = buf.split('\r\n');
          for (let i = 0; i < lines.length - 1; i++) {
            const line = lines[i];
            // Final response line: 3-digit code + space
            if (/^\d{3} /.test(line)) {
              socket.removeListener('data', onData);
              res(line);
              return;
            }
          }
          buf = lines[lines.length - 1];
        };
        socket.on('data', onData);
      });
    };

    ctrl = net.createConnection({ host, port }, async () => {
      try {
        ctrl.setTimeout(0); // no idle timeout on control socket during transfer
        let resp;

        resp = await readResponse(ctrl);
        console.log('FTP <', resp);
        if (!resp.startsWith('220')) { ctrl.destroy(); return reject(new Error('FTP: ' + resp)); }

        send(`USER ${user}`);
        resp = await readResponse(ctrl);
        console.log('FTP <', resp);

        send(`PASS ${pass}`);
        resp = await readResponse(ctrl);
        console.log('FTP < (PASS response)', resp.substring(0, 3));
        if (!resp.startsWith('230')) { ctrl.destroy(); return reject(new Error('FTP auth failed: ' + resp)); }

        send('TYPE I');
        resp = await readResponse(ctrl);

        send('PASV');
        resp = await readResponse(ctrl);
        console.log('FTP < PASV:', resp);
        if (!resp.startsWith('227')) { ctrl.destroy(); return reject(new Error('PASV failed: ' + resp)); }

        // Parse PASV response: 227 Entering Passive Mode (h1,h2,h3,h4,p1,p2)
        const m = resp.match(/(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/);
        if (!m) { ctrl.destroy(); return reject(new Error('Cannot parse PASV: ' + resp)); }
        const dataHost = `${m[1]}.${m[2]}.${m[3]}.${m[4]}`;
        const dataPort = parseInt(m[5]) * 256 + parseInt(m[6]);
        console.log('FTP data socket:', dataHost, dataPort);

        // Open data connection
        const data = net.createConnection({ host: dataHost, port: dataPort }, () => {
          console.log('FTP data connected');
        });
        data.setTimeout(timeout);
        data.on('data', (chunk) => chunks.push(Buffer.from(chunk)));

        send(`RETR ${filename}`);
        resp = await readResponse(ctrl);
        console.log('FTP < RETR:', resp);
        if (!resp.startsWith('150') && !resp.startsWith('125')) {
          data.destroy();
          ctrl.destroy();
          return reject(new Error('RETR failed: ' + resp));
        }

        // Wait for data connection to close (transfer done)
        await new Promise((res2, rej2) => {
          data.on('end', res2);
          data.on('close', res2);
          data.on('error', rej2);
          data.on('timeout', () => rej2(new Error('Data transfer timeout')));
        });

        // Don't wait for 226 — data is complete, just quit
        ctrl.write('QUIT\r\n');
        ctrl.destroy();

        const text = Buffer.concat(chunks).toString('utf-8');
        resolve(text);
      } catch (err) {
        ctrl.destroy();
        reject(err);
      }
    });

    ctrl.on('error', reject);
    ctrl.on('timeout', () => { ctrl.destroy(); reject(new Error('Control socket timeout')); });
  });
}