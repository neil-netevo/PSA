// Checks that every email path sends to the address the user chose.
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE || "http://127.0.0.1:3999";
const b = createClient({ appId: "clickit-support", serverUrl: BASE, appBaseUrl: BASE, requiresAuth: false });
const { access_token } = await (await fetch(`${BASE}/api/apps/clickit-support/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: process.env.EMAIL, password: process.env.PASSWORD }) })).json();
b.auth.setToken(access_token, false);
const client = await b.entities.Client.create({ first_name: "Cara", last_name: "Client", email: "client-record@example.com", phone: "07000000000" });
const ticket = await b.entities.Ticket.create({ title: "Test ticket", client_id: client.id, status: "Open" });
const inv = await b.entities.Invoice.create({ invoice_number: "T100", client_id: client.id, invoice_date: "2026-11-05", total: 12, line_items: [] });
const quote = await b.entities.Quote.create({ quote_number: "Q100", client_id: client.id, title: "Test quote", line_items: [], email: "quote-contact@example.com" });
const run = async (name, args) => {
  try { const r = await b.functions.invoke(name, args); console.log(name, "->", JSON.stringify(r.data).slice(0, 160)); }
  catch (e) { console.log(name, "FAILED", e.status || "", JSON.stringify(e.data || e.message).slice(0, 200)); }
};
await run("sendTicketEmail", { to: "typed-ticket@example.com", subject: "Hi", body: "Body", ticket_id: ticket.id, client_id: client.id });
await run("sendTicketEmail", { to: ["typed-a@example.com", "typed-b@example.com"], subject: "Hi", body: "Body", ticket_id: ticket.id });
await run("sendInvoiceEmail", { to: "typed-invoice@example.com", subject: "Inv", body: "Body", invoice_id: inv.id, client_id: client.id });
await run("sendTicketStatusNotification", { ticket_id: ticket.id, to: "typed-status@example.com", channel: "email" });
await run("sendQuoteToCustomer", { quoteId: quote.id, extraEmails: ["typed-extra@example.com"] });
await run("sendStatementEmail", { client_id: client.id, to: "typed-statement@example.com" });
await run("sendRMMInstructions", { client_id: client.id, to: "typed-rmm@example.com" });
try { await b.integrations.Core.SendEmail({ to: "typed-core@example.com", subject: "Core", body: "Body", from_name: "X" }); console.log("Core.SendEmail ok"); } catch (e) { console.log("Core.SendEmail FAILED", e.message); }
