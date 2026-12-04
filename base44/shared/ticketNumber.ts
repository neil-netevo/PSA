// Next ticket number from the AppSetting counter (same rules as getNextTicketNumber).
export async function nextTicketNumber(sr: any): Promise<string> {
  const [prefixSettings, counterSettings] = await Promise.all([
    sr.entities.AppSetting.filter({ key: 'ticket_number_prefix' }),
    sr.entities.AppSetting.filter({ key: 'ticket_counter' }),
  ]);
  const prefix = prefixSettings[0]?.value ?? '';
  let currentNum = 0;
  if (counterSettings.length > 0) {
    currentNum = parseInt(counterSettings[0].value) || 24000;
    await sr.entities.AppSetting.update(counterSettings[0].id, { value: String(currentNum + 1) });
  } else {
    const tickets = await sr.entities.Ticket.list('-created_date', 500);
    const numbers = tickets.map((t: any) => { const m = t.ticket_number?.match(/\d+$/); return m ? parseInt(m[0]) : 0; }).filter((n: number) => n > 0);
    currentNum = Math.max(numbers.length ? Math.max(...numbers) : 0, 24000);
    await sr.entities.AppSetting.create({ key: 'ticket_counter', value: String(currentNum + 1), category: 'ticketing' });
  }
  return prefix ? `${prefix}${currentNum + 1}` : String(currentNum + 1);
}
