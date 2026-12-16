import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { productPriceFor } from '../../shared/pricing.ts';
import { companyFor } from '../../shared/company.ts';
import { vatFor } from '../../shared/vat.ts';

// New Quote → "Generate AI Quote". From a short staff brief:
//   1. AI lists the items the brief needs (as catalogue search terms);
//   2. the product database is searched for each one;
//   3. AI writes the quote — using catalogue products where they fit (with their real prices,
//      images and costs), researching current models and specs on the internet for the rest,
//      and writing the introduction, descriptions and "why it's needed" text.
// Prices given in the brief are used; anything else not in the catalogue is left at £0 and
// listed in `unpriced` so it can be priced before sending.
//
//   { client_id, title, brief }  →  { intro_text, sections, notes, matched, unpriced[], searched }

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const rid = (p: string) => `${p}${Math.random().toString(36).slice(2, 8)}`;
const words = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9.+\- ]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
const STOP = new Set(['the', 'and', 'for', 'with', 'of', 'to', 'a', 'in', 'x', 'pc', 'new', 'inc', 'ex', 'vat', 'per', 'each', 'user', 'users']);

function score(p: any, term: string) {
  const hay = `${p.name} ${p.sku} ${p.short_description} ${p.sub_category} ${p.sub_sub_category} ${p.product_type} ${p.vendor} ${(p.tags || []).join(' ')}`.toLowerCase();
  const name = String(p.name || '').toLowerCase();
  const ws = words(term).filter((w) => !STOP.has(w));
  if (!ws.length) return 0;
  let s = 0, hit = 0;
  for (const w of ws) {
    if (name.includes(w)) { s += 3; hit++; } else if (hay.includes(w)) { s += 1; hit++; }
  }
  if (hit < Math.min(2, ws.length)) return 0; // need most of a multi-word term
  if (name.includes(term.toLowerCase())) s += 5;
  if (Number(p.stock_quantity) > 0) s += 0.5;
  return s / ws.length;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { client_id, title = '', brief = '' } = await req.json().catch(() => ({}));
  if (String(brief).trim().length < 10) return Response.json({ error: 'Write a short brief first' }, { status: 400 });
  const db = base44.asServiceRole.entities;
  const LLM = base44.asServiceRole.integrations.Core.InvokeLLM;

  const [client, co, vat] = await Promise.all([
    client_id ? db.Client.filter({ id: client_id }).then((r: any[]) => r[0]) : null,
    companyFor(base44),
    vatFor(base44, { quote_date: new Date().toISOString() }),
  ]);
  const clientName = client ? (client.company_name || [client.first_name, client.last_name].filter(Boolean).join(' ')) : 'the customer';
  const k = vat.on ? 1 + vat.rate / 100 : 1;

  // 1. What does the brief need?
  const need = await LLM({
    prompt: `An IT support company is quoting from this brief. List each distinct product or service it needs, as short search terms for the company's product catalogue (e.g. "Dell OptiPlex 7010", "24-port managed switch", "Microsoft 365 Business Standard", "CAT6 cable"), with the quantity if stated.\n\nBrief: """${brief}"""`,
    response_json_schema: {
      type: 'object',
      properties: { items: { type: 'array', items: { type: 'object', properties: { term: { type: 'string' }, alt_terms: { type: 'array', items: { type: 'string' } }, quantity: { type: 'number' } }, required: ['term'] } } },
      required: ['items'],
    },
  });
  const terms: string[] = (need?.items || []).flatMap((i: any) => [i.term, ...(i.alt_terms || [])]).filter(Boolean).slice(0, 40);

  // 2. Search the catalogue for each.
  const products = (await db.Product.list('name', 20000)).filter((p: any) => p.is_active !== false && !p.disabled && p.name);
  const picked = new Map<string, any>();
  for (const t of terms) {
    products.map((p: any) => [p, score(p, t)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, 6)
      .forEach(([p]) => picked.set(p.id, p));
  }
  const cands = [...picked.values()].slice(0, 120);
  const ref = new Map(cands.map((p, i) => [`P${i + 1}`, p]));
  const catalogue = cands.map((p, i) =>
    `P${i + 1} | ${p.name}${p.sku ? ` | SKU ${p.sku}` : ''} | £${r2(productPriceFor(p, client))}${vat.on ? ' ex VAT' : ''}${p.maintain_stock ? ` | stock ${p.stock_quantity ?? 0}` : ''}${p.short_description ? ` | ${String(p.short_description).slice(0, 120)}` : ''}`).join('\n');

  // 3. Write the quote (with internet research).
  const itemSchema = {
    type: 'object',
    properties: {
      product_ref: { type: 'string', description: 'Catalogue reference (e.g. "P3") when this item is a catalogue product, otherwise empty' },
      name: { type: 'string' }, description: { type: 'string' }, tech_specs: { type: 'string' }, why_needed: { type: 'string' },
      quantity: { type: 'number' },
      brief_unit_price: { type: 'number', description: 'Unit price stated in the brief, else 0' },
      supplier_url: { type: 'string', description: 'Manufacturer or supplier page for non-catalogue items, if found' },
    },
    required: ['name', 'quantity'],
  };
  const ai = await LLM({
    add_context_from_internet: true,
    prompt: `You are a senior IT solutions consultant at ${co.company_trading_name || co.company_name}, a UK managed IT services company. Write a professional quotation for ${clientName} in British English.

Quote title: ${title || '(none)'}
Staff brief: """${brief}"""

Our product catalogue — matches for this brief (reference | name | SKU | our price | stock | summary):
${catalogue || '(no catalogue matches)'}

Rules:
- Use a catalogue product whenever it genuinely fits the requirement, and set product_ref to its reference. Prefer in-stock items. Never invent a reference.
- When nothing in the catalogue fits, specify a real, current product available in the UK (research it online for the exact model and key specs), leave product_ref empty, and add supplier_url if you found one.
- Prices: if the brief states a price for an item, put it in brief_unit_price. Otherwise leave it 0 — never guess prices.
- Quantities from the brief; otherwise sensible quantities for the situation described.
- intro_text: 3–5 short paragraphs in plain English — the customer's situation, what we propose and the benefits. Refer to specifics from the brief.
- Group items into logical sections (e.g. Hardware, Software & Licensing, Networking, Installation & Services). Include installation/setup labour as a services item when the work implies it.
- Each item: description 2–3 plain-English sentences; tech_specs as key specs separated by " | "; why_needed 2–3 sentences on why it suits THIS customer.
- notes: assumptions, exclusions, lead times and anything the customer must provide.`,
    response_json_schema: {
      type: 'object',
      properties: {
        intro_text: { type: 'string' },
        sections: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' }, description: { type: 'string' },
              category: { type: 'string', enum: ['hardware', 'software', 'networking', 'services', 'licensing'] },
              is_optional: { type: 'boolean' },
              items: { type: 'array', items: itemSchema },
            },
            required: ['title', 'items'],
          },
        },
        notes: { type: 'string' },
      },
      required: ['intro_text', 'sections'],
    },
  });

  // 4. Build the quote lines: catalogue items carry our real prices, image and cost.
  let matched = 0;
  const unpriced: string[] = [];
  const usedRefs = new Set<string>();
  const sections = (ai?.sections || []).map((s: any) => {
    const items = (s.items || []).filter((i: any) => i?.name).map((i: any) => {
      const qty = Number(i.quantity) > 0 ? Number(i.quantity) : 1;
      const p = i.product_ref ? ref.get(String(i.product_ref).trim().toUpperCase()) : null;
      let unit = 0, cost = 0;
      const line: any = {
        id: rid('i'), name: i.name, description: i.description || '', tech_specs: i.tech_specs || '', why_needed: i.why_needed || '',
        image_url: '', supplier_url: i.supplier_url || '', quantity: qty,
      };
      if (p) {
        matched++; usedRefs.add(p.id);
        unit = Number(i.brief_unit_price) > 0 ? Number(i.brief_unit_price) : productPriceFor(p, client);
        cost = Number(p.cost_price) || 0;
        Object.assign(line, {
          product_id: p.id, name: p.name,
          tech_specs: line.tech_specs || p.specs || '',
          image_url: p.photo_url || p.image_url || '',
          supplier_url: p.supplier_url || line.supplier_url,
        });
      } else {
        unit = Number(i.brief_unit_price) > 0 ? Number(i.brief_unit_price) : 0;
      }
      if (!unit) unpriced.push(line.name);
      Object.assign(line, {
        cost_price_ex_vat: r2(cost), unit_price: r2(unit), unit_price_inc_vat: r2(unit * k),
        total_price: r2(unit * qty), total_price_inc_vat: r2(unit * qty * k),
        margin_percent: unit > 0 && cost > 0 ? r2(((unit - cost) / unit) * 100) : 0,
      });
      return line;
    });
    const total = r2(items.reduce((t: number, x: any) => t + x.total_price, 0));
    return {
      id: rid('s'), title: s.title || '', description: s.description || '', category: s.category || 'services', is_optional: !!s.is_optional,
      items, section_total: total, section_total_inc_vat: r2(total * k),
    };
  }).filter((s: any) => s.items.length);

  const subtotal = r2(sections.filter((s: any) => !s.is_optional).reduce((t: number, s: any) => t + s.section_total, 0));
  return Response.json({
    success: true,
    intro_text: ai?.intro_text || '', notes: ai?.notes || '', sections,
    subtotal, vat_rate: vat.on ? vat.rate : 0, vat_amount: r2(subtotal * (k - 1)), total: r2(subtotal * k),
    matched, unpriced, searched: { terms: terms.length, catalogue_matches: cands.length },
  });
});
