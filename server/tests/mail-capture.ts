// TEST ONLY (run from server/: deno run -A tests/mail-capture.ts): capture outgoing Resend calls instead of sending them.
const real = globalThis.fetch;
globalThis.fetch = async (input: any, init?: any) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("https://api.resend.com")) {
    const body = init?.body ?? (input instanceof Request ? await input.clone().text() : "");
    const j = (() => { try { return JSON.parse(body); } catch { return {}; } })();
    const dump = Deno.env.get("MAIL_DUMP");
    if (dump && j.attachments?.[0]?.content) Deno.writeFileSync(dump, Uint8Array.from(atob(j.attachments[0].content), (c) => c.charCodeAt(0)));
    console.log("RESEND", JSON.stringify({ from: j.from, to: j.to, cc: j.cc, reply_to: j.reply_to, subject: j.subject, att: (j.attachments || []).length }));
    return new Response(JSON.stringify({ id: "test" }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return real(input, init);
};
await import("../main.ts");
