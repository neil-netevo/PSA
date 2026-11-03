// One-off move from ClickIT Group Ltd to the new company.
//
// Settings → Company (AppSetting category "company") holds the details printed on
// everything new. The first time this runs it:
//   1. copies the ClickIT company settings into category "company_legacy", so invoices,
//      quotes, contracts and tickets dated before the cutover still reprint as ClickIT;
//   2. clears the ClickIT details out of "company", so new documents use the new
//      company's details (Settings, falling back to the built-in Netevo defaults).
// After that it does nothing. The Base44 import calls it too, and skips the company
// settings once this has run, so a re-import can't put ClickIT back.

import { log } from "./config.ts";
import { sql } from "./db.ts";
import { newId } from "./util.ts";

const CLICKIT = /click\s*-?\s*it|clickitgroup|clickitservice|clickit-uk|brook square|WS15|579\s?990|13934056|GB314337722|23904121/i;

// Settings that identify the business. Anything else (financial year, invoice text
// without ClickIT in it) stays as it is.
const IDENTITY_KEYS = /^(company_|bank_|payment_link$)/;

export async function rebrandDone(): Promise<boolean> {
  const [r] = await sql`select 1 from records where entity = 'AppSetting' and data->>'category' = 'company_legacy' limit 1`;
  return !!r;
}

export async function ensureRebrand(): Promise<void> {
  if (await rebrandDone()) return;
  const rows = await sql`select id, data from records where entity = 'AppSetting' and data->>'category' = 'company'`;
  const name = rows.find((r: any) => r.data?.key === "company_name")?.data?.value ?? "";
  if (rows.length === 0) return;                       // nothing imported yet
  if (!CLICKIT.test(String(name))) {
    log.info(`rebrand: company name is "${name}", not ClickIT; nothing to move`);
    // Mark as done so this never touches settings someone has already set up.
    await sql`insert into records (entity, id, data) values ('AppSetting', ${newId()},
      ${sql.json({ key: "legacy_marker", value: "skipped", category: "company_legacy" })})`;
    return;
  }

  let copied = 0, cleared = 0;
  await sql.begin(async (tx: any) => {
    for (const r of rows) {
      const { key, value } = r.data ?? {};
      if (!key) continue;
      await tx`insert into records (entity, id, data) values ('AppSetting', ${newId()},
        ${tx.json({ key, value: value ?? "", category: "company_legacy" })})`;
      copied++;
      const clickitValue = CLICKIT.test(String(value ?? ""));
      if (IDENTITY_KEYS.test(key) || clickitValue) {
        await tx`update records set data = jsonb_set(data, '{value}', '""'::jsonb), updated_date = now()
          where entity = 'AppSetting' and id = ${r.id}`;
        cleared++;
      }
    }
  });
  log.info(`rebrand: saved ${copied} ClickIT settings as the previous company; cleared ${cleared} from Settings → Company. Fill in the new company's details there.`);
}
