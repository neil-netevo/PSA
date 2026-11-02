import postgres from "postgres";
import { config, log } from "./config.ts";

export const sql = postgres(config.databaseUrl, {
  max: 20,
  onnotice: () => {},
  // jsonb comes back parsed; timestamps as Date
});

export async function migrate() {
  const ddl = await Deno.readTextFile(new URL("./schema.sql", import.meta.url));
  // Retry while the database container is still starting.
  for (let i = 0; i < 30; i++) {
    try {
      await sql.unsafe(ddl);
      log.info("database schema ready");
      return;
    } catch (e) {
      if (i === 29) throw e;
      log.warn(`database not ready (${(e as Error).message}); retrying`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
