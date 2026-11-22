// Pay-as-you-go remote support: what a ticket's time costs, and taking it from account credit.
// Used by managedServices (ticket closed, or "Charge now" on the ticket).

/** Minutes charged: at least the minimum, rounded up to whole blocks. Nothing for no time. */
export function chargeMinutes(minutes: number, block: number, min: number): number {
  const m = Math.max(0, Math.ceil(Number(minutes) || 0));
  if (!m) return 0;
  const b = Math.max(1, Number(block) || 15);
  return Math.ceil(Math.max(m, Number(min) || 0) / b) * b;
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** £ before VAT for the charged minutes at an hourly rate. */
export const chargeAmount = (chargedMinutes: number, rate: number) => round2((chargedMinutes / 60) * (Number(rate) || 0));

/** "1 hr 15 min" */
export function fmtMinutes(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  return [h ? `${h} hr` : '', r || !h ? `${r} min` : ''].filter(Boolean).join(' ');
}

/** Credit records that still have money on them, oldest first. */
export async function openCredits(db: any, clientId: string): Promise<any[]> {
  const all = await db.ClientCredit.filter({ client_id: clientId }).catch(() => []);
  return all
    .filter((c: any) => ['Available', 'Partially Used'].includes(c.status || 'Available') && (Number(c.amount) || 0) - (Number(c.amount_used) || 0) > 0.004)
    .sort((a: any, b: any) => String(a.payment_date || a.created_date).localeCompare(String(b.payment_date || b.created_date)));
}

export const creditLeft = (credits: any[]) => round2(credits.reduce((n, c) => n + (Number(c.amount) || 0) - (Number(c.amount_used) || 0), 0));

/** Take up to `amount` from the client's credit, oldest first. Returns what was taken. */
export async function takeCredit(db: any, credits: any[], amount: number): Promise<number> {
  let remaining = round2(amount), taken = 0;
  for (const cr of credits) {
    if (remaining <= 0) break;
    const avail = round2((Number(cr.amount) || 0) - (Number(cr.amount_used) || 0));
    const use = Math.min(remaining, avail);
    if (use <= 0) continue;
    const used = round2((Number(cr.amount_used) || 0) + use);
    await db.ClientCredit.update(cr.id, { amount_used: used, status: used >= (Number(cr.amount) || 0) - 0.004 ? 'Fully Used' : 'Partially Used' });
    remaining = round2(remaining - use); taken = round2(taken + use);
  }
  return taken;
}

/** Next invoice number (same counter and format as the getNextInvoiceNumber function). */
export async function nextInvoiceNumber(db: any): Promise<string> {
  const [prefixS, padS, counterS] = await Promise.all([
    db.AppSetting.filter({ key: 'invoice_number_prefix' }),
    db.AppSetting.filter({ key: 'invoice_number_padding' }),
    db.AppSetting.filter({ key: 'invoice_counter' }),
  ]);
  const prefix = prefixS[0]?.value ?? 'INV';
  const padding = parseInt(padS[0]?.value) || 3;
  let cur = 0;
  if (counterS.length) {
    cur = parseInt(counterS[0].value) || 0;
    await db.AppSetting.update(counterS[0].id, { value: String(cur + 1) });
  } else {
    const invoices = await db.Invoice.list('-created_date', 500);
    cur = Math.max(0, ...invoices.map((i: any) => parseInt(i.invoice_number?.match(/\d+$/)?.[0] || '0')));
    await db.AppSetting.create({ key: 'invoice_counter', value: String(cur + 1), category: 'invoicing' });
  }
  return `${prefix}${String(cur + 1).padStart(padding, '0')}`;
}
