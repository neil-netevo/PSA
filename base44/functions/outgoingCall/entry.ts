import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function normalizePhone(num) {
  let n = String(num).replace(/\D/g, "");
  if (n.startsWith("44") && n.length >= 12) n = "0" + n.slice(2);
  return n;
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const url = new URL(req.url);

  // Parse body
  let body = {};
  const ct = req.headers.get("content-type") || "";
  try {
    if (ct.includes("application/json")) body = await req.json();
    else if (ct.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      for (const [k, v] of new URLSearchParams(text).entries()) body[k] = v;
    } else if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      for (const [k, v] of fd.entries()) body[k] = v;
    }
  } catch {}

  const action = body.action || url.searchParams.get("action") || "completed";

  // Verify shared secret — this is a phone-system webhook, not a user endpoint
  const webhookSecret = Deno.env.get('INBOUND_WEBHOOK_SECRET');
  if (!webhookSecret) return Response.json({ error: 'Webhook secret not configured' }, { status: 403 });
  const provided = url.searchParams.get('secret') || '';
  if (provided !== webhookSecret) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  if (action === "completed") {
    const remote = body.remote || url.searchParams.get("remote") || "";
    const local  = body.local  || url.searchParams.get("local")  || "";
    const ext    = body.ext    || url.searchParams.get("ext")    || "";
    const date   = body.date   || url.searchParams.get("date")   || "";
    const time   = body.time   || url.searchParams.get("time")   || "";
    const dir    = body.dir    || url.searchParams.get("dir")    || "";
    const dur    = body.dur    || url.searchParams.get("dur")    || "0";
    const ref    = body.ref__  || url.searchParams.get("ref__")  || body.ref || url.searchParams.get("ref") || "";

    if (!remote && !local) return Response.json({ ok: true });

    console.log(`[outgoingCall] completed: remote=${remote} local=${local} ext=${ext} date=${date} time=${time} dir=${dir} dur=${dur} ref=${ref}`);

    // Build recording filename: DATE_TIME_EXT_REMOTE_LOCAL_DIR_DUR_REF.wav
    // local is empty for outgoing calls → produces double underscore naturally
    const filename = [date, time, ext, remote, local, dir, dur, ref]
      .map(v => String(v || "").replace(/[\s\/\\:]/g, ""))
      .join("_") + ".wav";
    console.log("[outgoingCall] filename parts: " + [date, time, ext, remote, local, dir, dur, ref].join(" | "));

    const recording_url = `https://4reports.4com.im/CallRecordings/${filename}`;
    console.log(`[outgoingCall] recording_url=${recording_url}`);

    // For outgoing calls, the remote number is the dialled party
    const normRemote = normalizePhone(remote);
    const durationSecs = parseInt(dur, 10) || 0;

    const sentAt = (() => {
      try {
        if (date && time) {
          const d = date.replace(/\D/g, "");
          const t = time.replace(/\D/g, "");
          return new Date(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T${t.slice(0,2)}:${t.slice(2,4)}:${t.slice(4,6)}`).toISOString();
        }
      } catch {}
      return new Date().toISOString();
    })();

    const mins = Math.floor(durationSecs / 60);
    const secs = durationSecs % 60;
    const durStr = `${mins}m ${secs}s`;

    try {
      const clients = ((await base44.asServiceRole.entities.Client.list('company_name', 10000)) as any[])
      // Archived clients last, so a number shared with an archived duplicate matches the live record.
      .sort((a: any, b: any) => Number(!!a.archived) - Number(!!b.archived));
      const contacts = await base44.asServiceRole.entities.ClientContact.list('created_date', 2000);

      let matched = clients.find(c =>
        [c.phone, c.mobile, c.home_phone, c.caller_id].some(f => f && normalizePhone(f) === normRemote)
      );
      if (!matched) {
        const matchedContact = contacts.find(c =>
          [c.phone, c.mobile].some(f => f && normalizePhone(f) === normRemote)
        );
        if (matchedContact) matched = clients.find(c => c.id === matchedContact.client_id) || null;
      }

      const logData = {
        channel: "Phone Call",
        direction: "Outbound",
        subject: `Outbound call to ${remote} (${durStr})`,
        body: `Call duration: ${durStr}. Extension: ${ext}. Ref: ${ref}.`,
        sent_at: sentAt,
        contact_name: matched ? matched.company_name : `Unknown: ${remote}`,
        source: "Auto - Phone",
        recording_url,
        call_duration: durationSecs,
        call_ref: ref,
        extension: ext,
        client_id: matched ? matched.id : "unknown",
      };

      await base44.asServiceRole.entities.ClientCommsLog.create(logData);
      console.log(`[outgoingCall] ClientCommsLog created for ${normRemote}`);

      // Also log a call note against the client's most recent open ticket
      if (matched && matched.id !== "unknown") {
        try {
          const allTickets = await base44.asServiceRole.entities.Ticket.filter({ client_id: matched.id });
          const openTickets = allTickets
            .filter(t => !["Resolved", "Closed", "Cancelled"].includes(t.status))
            .sort((a, b) => (b.updated_date || "").localeCompare(a.updated_date || ""));
          if (openTickets.length > 0) {
            const ticket = openTickets[0];
            await base44.asServiceRole.entities.TicketNote.create({
              ticket_id: ticket.id,
              content: `Outbound call to ${remote} (${durStr})${ext ? ` · Ext: ${ext}` : ""}`,
              note_type: "call",
              is_public: false,
              author_name: "Phone System",
              send_status: "sent",
              recipient_name: matched.company_name,
              recipient_address: remote,
            });
            console.log(`[outgoingCall] TicketNote added to ticket ${ticket.id}`);
          }
        } catch (e2) {
          console.warn("[outgoingCall] TicketNote log error:", e2.message);
        }
      }
    } catch (e) {
      console.error("[outgoingCall] log error:", e.message);
    }

    return Response.json({ ok: true });
  }

  return Response.json({ error: "Invalid action" }, { status: 400 });
});