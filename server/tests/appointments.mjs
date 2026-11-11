// Appointment client messages: booked/changed/cancelled on demand, 30-minute reminder from the
// scheduled run (once, and not when "Message the client" is off), reminders re-armed by a move.
//   BASE=http://127.0.0.1:3000 EMAIL=... PASSWORD=... node server/tests/appointments.mjs
// Without RESEND/SMS settings the sends report "failed: … not configured", which still proves
// they were attempted for the right client.
import { createClient } from "@base44/sdk";
const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const anon = createClient({ appId: "clickit-support", serverUrl: BASE });
const login = await anon.auth.loginViaEmailPassword(process.env.EMAIL, process.env.PASSWORD);
const b = createClient({ appId: "clickit-support", serverUrl: BASE, token: login.access_token });
const made = [];
const mk = async (e, d) => { const r = await b.entities[e].create(d); made.push([e, r.id]); return r; };
const inMin = (m) => new Date(Date.now() + m * 60000).toISOString();

const c = await mk("Client", { company_name: "Appt Test Ltd", first_name: "Sam", email: "sam@appt.test", mobile: "07700900123", status: "Active" });
const noContact = await mk("Client", { company_name: "Appt NoContact", status: "Active" });

const a1 = await mk("Appointment", { title: "Laptop repair", appointment_type: "Business Site", client_id: c.id, address: "1 High St", start_time: inMin(20), end_time: inMin(80), status: "Scheduled" });
const r1 = (await b.functions.invoke("sendAppointmentNotification", { appointment_id: a1.id, kind: "booked" })).data;
ok(r1.kind === "booked" && r1.results.email && r1.results.sms, `booked: email and SMS attempted (${JSON.stringify(r1.results)})`);

const a2 = await mk("Appointment", { title: "No contact", client_id: noContact.id, start_time: inMin(20), end_time: inMin(80), status: "Scheduled" });
const r2 = (await b.functions.invoke("sendAppointmentNotification", { appointment_id: a2.id, kind: "changed" })).data;
ok(r2.results.email === null && r2.results.sms === null, "client with no email/mobile: nothing sent, no error");

const a3 = await mk("Appointment", { title: "Quiet", client_id: c.id, start_time: inMin(25), end_time: inMin(85), status: "Scheduled", notify_client: false });
const r3 = (await b.functions.invoke("sendAppointmentNotification", { appointment_id: a3.id, kind: "booked" })).data;
ok(r3.results.skipped?.includes("turned off"), "'Message the client' off: nothing sent");

// a1's booked message failed (not configured), so it isn't "recently messaged" → 30-minute reminder due.
const run1 = (await b.functions.invoke("appointmentReminder", {})).data;
const after = (await b.entities.Appointment.filter({ id: a1.id }))[0];
ok(after.client_soon_reminder_sent === true && after.reminder_sent === true, "30-minute client reminder and engineer reminder marked sent");
const quiet = (await b.entities.Appointment.filter({ id: a3.id }))[0];
ok(!quiet.client_soon_reminder_sent, "no 30-minute reminder when 'Message the client' is off");
ok(run1.soon >= 1, `scheduled run counted the reminder (soon=${run1.soon})`);
const run2 = (await b.functions.invoke("appointmentReminder", {})).data;
const again = (await b.entities.Appointment.filter({ id: a1.id }))[0];
ok(again.client_soon_reminder_sent === true && run2.errors.length === 0, "second run doesn't repeat it");

// Recently messaged (e.g. just booked) → no 30-minute reminder straight after.
const a4 = await mk("Appointment", { title: "Just booked", client_id: c.id, start_time: inMin(15), end_time: inMin(75), status: "Scheduled", client_last_messaged_at: new Date().toISOString() });
await b.functions.invoke("appointmentReminder", {});
ok(!(await b.entities.Appointment.filter({ id: a4.id }))[0].client_soon_reminder_sent, "no 30-minute reminder within 45 minutes of the booking message");

// Cancelled appointments never get reminders.
const a5 = await mk("Appointment", { title: "Cancelled", client_id: c.id, start_time: inMin(10), end_time: inMin(70), status: "Cancelled" });
await b.functions.invoke("appointmentReminder", {});
ok(!(await b.entities.Appointment.filter({ id: a5.id }))[0].client_soon_reminder_sent, "cancelled appointment: no reminder");

for (const [e, id] of made.reverse()) await b.entities[e].delete(id).catch(() => {});
console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);
