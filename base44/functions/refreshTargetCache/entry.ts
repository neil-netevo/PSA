import { createClientFromRequest } from 'npm:@base44/sdk@0.8.23';
import * as net from 'node:net';
import { Buffer } from 'node:buffer';

// ── CSV parser ────────────────────────────────────────────────────────────────
function parseCSV(raw) {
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
      if (ch === '"') { inQuotes = true; }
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
      } else { cur += ch; }
    }
  }
  row.push(cur.trim());
  if (row.some(v => v !== '')) rows.push(row);
  return rows;
}

function parsePrice(v) {
  if (!v) return 0;
  const n = parseFloat(String(v).replace(/[^0-9.]/g, ''));
  return isNaN(n) ? 0 : n;
}

function mapRow(obj) {
  const get = (...keys) => { for (const k of keys) { if (obj[k] !== undefined && obj[k] !== '') return obj[k]; } return ''; };
  const costPrice = parsePrice(get('Product_Cost'));
  const sellPrice = parsePrice(get('Product_Sell_Price'));
  const imageUrl = get('Image_URL_(Standard)', 'Image_URL_(Large)', 'Image_URL_(Huge)', 'Image_URL_(Thumbnail)');
  return {
    name: get('Description_(Short)', 'Description_(Extended)'),
    sku: get('Product_Code'),
    barcode: get('EAN_Code'),
    manufacturer_code: get('Manufacturer_Code'),
    vendor: get('Brand'),
    sub_category: get('Category_Name', 'Product_Area'),
    cost_price: costPrice,
    sell_price: sellPrice,
    stock_quantity: parseInt(get('Stock_Level') || '0', 10) || 0,
    vat_rate: parsePrice(get('VAT_Rate') || '20') || 20,
    description: get('Description_(Short)'),
    long_description: get('Description_(Extended)'),
    photo_url: imageUrl || undefined,
  };
}

// ── FTP Client ────────────────────────────────────────────────────────────────
function ftpDownload(host, port, user, pass, filename, timeout = 60000) {
  return new Promise((resolve, reject) => {
    let ctrl, resolved = false;
    const done = (err, data) => {
      if (resolved) return; resolved = true;
      if (ctrl) { try { ctrl.destroy(); } catch (_) {} }
      err ? reject(err) : resolve(data);
    };

    let buf = '';
    const chunks = [];
    const readResponse = (socket) => new Promise((res, rej) => {
      const onData = (d) => {
        buf += d.toString();
        const lines = buf.split('\r\n');
        buf = lines.pop();
        for (const line of lines) {
          const code = line.slice(0, 3);
          if (/^\d{3} /.test(line)) { socket.removeListener('data', onData); res(line); return; }
          if (code[0] === '4' || code[0] === '5') { socket.removeListener('data', onData); rej(new Error(line)); return; }
        }
      };
      socket.on('data', onData);
    });

    const send = (cmd) => { console.log('FTP >', cmd.startsWith('PASS') ? 'PASS ***' : cmd); ctrl.write(cmd + '\r\n'); };

    ctrl = net.createConnection({ host, port }, async () => {
      try {
        ctrl.setTimeout(0);
        ctrl.setEncoding('utf8');
        let resp = await readResponse(ctrl);
        console.log('FTP <', resp.slice(0, 3));
        send(`USER ${user}`);
        resp = await readResponse(ctrl);
        console.log('FTP < USER:', resp.slice(0, 3));
        send(`PASS ${pass}`);
        resp = await readResponse(ctrl);
        console.log('FTP < PASS:', resp.slice(0, 3));
        send('TYPE I');
        resp = await readResponse(ctrl);
        send('PASV');
        resp = await readResponse(ctrl);
        console.log('FTP < PASV:', resp.slice(0, 40));
        const m = resp.match(/(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/);
        if (!m) { done(new Error('PASV parse failed: ' + resp)); return; }
        const dataHost = `${m[1]}.${m[2]}.${m[3]}.${m[4]}`;
        const dataPort = parseInt(m[5]) * 256 + parseInt(m[6]);
        console.log('FTP data socket:', dataHost, dataPort);
        const data = net.createConnection({ host: dataHost, port: dataPort });
        data.setTimeout(120000);
        data.on('data', c => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        data.on('connect', () => console.log('FTP data connected'));
        send(`RETR ${filename}`);
        resp = await readResponse(ctrl);
        console.log('FTP < RETR:', resp.slice(0, 50));
        await new Promise((res2, rej2) => {
          data.on('end', res2);
          data.on('close', res2);
          data.on('error', rej2);
          data.on('timeout', () => rej2(new Error('Data transfer timeout')));
        });
        ctrl.write('QUIT\r\n');
        ctrl.destroy();
        done(null, Buffer.concat(chunks).toString('utf8'));
      } catch (e) { done(e); }
    });
    ctrl.on('error', done);
    ctrl.on('timeout', () => done(new Error('Control socket timeout')));
    setTimeout(() => done(new Error('FTP overall timeout')), timeout);
  });
}

// ── Main handler ──────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // Allow both authenticated admin calls and scheduled automation calls
    let user = null;
    try { user = await base44.auth.me(); } catch (_) {}
    if (user && user.role !== 'admin') {
      return Response.json({ error: 'Admin only' }, { status: 403 });
    }

    const host = (Deno.env.get('TARGET_FTP_HOST') || '').replace(/^ftp:\/\//, '').trim();
    const ftpUser = Deno.env.get('TARGET_FTP_USER');
    const ftpPass = Deno.env.get('TARGET_FTP_PASSWORD');

    console.log('Starting FTP download...');
    const csvText = await ftpDownload(host, 21, ftpUser, ftpPass, 'ClickIT_FeedCSV.csv', 120000);

    const allRows = parseCSV(csvText);
    if (allRows.length < 2) return Response.json({ error: 'CSV empty or invalid' }, { status: 500 });

    const headers = allRows[0].map(h => h.trim());
    const products = allRows.slice(1)
      .map(vals => {
        const obj = headers.reduce((o, h, i) => { o[h] = vals[i] ?? ''; return o; }, {});
        return mapRow(obj);
      })
      .filter(p => p.name && p.sku);

    console.log(`Parsed ${products.length} products. Clearing old cache...`);

    // Clear existing cache
    const existing = await base44.asServiceRole.entities.TargetProduct.list();
    if (existing.length > 0) {
      const ids = existing.map(e => e.id);
      const batchSize = 50;
      for (let i = 0; i < ids.length; i += batchSize) {
        await Promise.all(ids.slice(i, i + batchSize).map(id => base44.asServiceRole.entities.TargetProduct.delete(id)));
      }
    }

    console.log(`Importing ${products.length} products...`);
    const batchSize = 100;
    let created = 0;
    for (let i = 0; i < products.length; i += batchSize) {
      await base44.asServiceRole.entities.TargetProduct.bulkCreate(products.slice(i, i + batchSize));
      created += Math.min(batchSize, products.length - i);
    }

    return Response.json({ success: true, total: created, updated_at: new Date().toISOString() });
  } catch (error) {
    console.error('refreshTargetCache error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});