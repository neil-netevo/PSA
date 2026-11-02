// Create an admin user, or reset an existing user's password and make them admin.
// On netevo-psa:  docker compose exec app deno task create-admin you@netevo.co.uk
// You'll be asked for the password (it isn't echoed or stored in shell history).

import { sql, migrate } from "../lib/db.ts";
import { createUser, setPassword } from "../lib/auth.ts";

const email = Deno.args[0];
if (!email || !email.includes("@")) {
  console.error("usage: deno task create-admin <email>");
  Deno.exit(1);
}
await migrate();
const pw = prompt("New password (at least 10 characters):") ?? "";
const pw2 = prompt("Repeat password:") ?? "";
if (pw !== pw2) { console.error("Passwords don't match."); Deno.exit(1); }
const row = await createUser(email, "admin");
await sql`update users set role = 'admin', disabled = false where id = ${row.id}`;
await setPassword(row.id, pw);
console.log(`${email} is an admin and can sign in now.`);
await sql.end();
