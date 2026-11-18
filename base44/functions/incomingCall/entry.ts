import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

function callHtml(from) {
  return `<!DOCTYPE html><html><head><title>OK</title>
<meta http-equiv="refresh" content="0;url=about:blank">
</head><body>
<script>
(function(){
  try { open(location,'_self').close(); } catch(e) {}
  try { window.open('','_self','');window.close(); } catch(e) {}
  try { window.close(); } catch(e) {}
  setTimeout(function(){
    try { window.close(); } catch(e) {}
    window.location.replace('about:blank');
  }, 100);
})();
<\/script>
</body></html>`;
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

  let action = body.action || url.searchParams.get("action") || "incoming";
  const hasCallerParam = url.searchParams.has("cli") || url.searchParams.has("from") || url.searchParams.has("number") || !!body.cli || !!body.from || !!body.number;

  // ── Auth: webhook actions require shared secret; outbound/simulate are frontend-initiated;
  //          HiHi browser-launched calls carry cli/from/number param with no explicit action ──
  const isFrontendAction = action === "outbound" || action === "simulate" || action === "getWebhookUrl";
  const isHiHiBrowserCall = hasCallerParam && action === "incoming";
  if (!isFrontendAction && !isHiHiBrowserCall) {
    const webhookSecret = Deno.env.get('INBOUND_WEBHOOK_SECRET');
    if (!webhookSecret) return Response.json({ error: 'Webhook secret not configured' }, { status: 403 });
    const provided = url.searchParams.get('secret') || '';
    if (provided !== webhookSecret) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // ── Business mobile (MacroDroid on the Android phone) ──────────────────────
  // GET ?secret=…&action=phone&event=ringing|outgoing|missed&number=…
  if (action === "phone") {
    const event = (body.event || url.searchParams.get("event") || "ringing").toLowerCase();
    const number = String(body.number || url.searchParams.get("number") || "").replace(/[\s\-()]/g, "");
    if (!number || /^(private|unknown|withheld|anonymous)/i.test(number)) {
      if (event === "ringing") {
        await base44.asServiceRole.entities.ClientCommsLog.create({
          channel: "Phone Call", direction: "Inbound", subject: "Inbound call from a withheld number",
          body: "Caller withheld their number.", sent_at: new Date().toISOString(),
          contact_name: "Withheld", source: "Auto - Phone",
        }).catch(() => {});
      }
      return Response.json({ ok: true, withheld: true });
    }
    if (event === "ringing") {
      action = "incoming";                 // same pop-up and log as the old phone system
    } else {
      const norm = (n) => { let d = String(n).replace(/\D/g, ""); if (d.startsWith("44") && d.length >= 12) d = "0" + d.slice(2); return d; };
      const clients = ((await base44.asServiceRole.entities.Client.list('company_name', 10000).catch(() => [])) as any[])
      // Archived clients last, so a number shared with an archived duplicate matches the live record.
      .sort((a: any, b: any) => Number(!!a.archived) - Number(!!b.archived));
      const matched = clients.find((c) => [c.phone, c.mobile, c.home_phone, c.caller_id].some((f) => f && norm(f) === norm(number)));
      const missed = event === "missed";
      await base44.asServiceRole.entities.ClientCommsLog.create({
        ...(matched ? { client_id: matched.id } : {}),
        channel: "Phone Call",
        direction: missed ? "Inbound" : "Outbound",
        subject: missed ? `Missed call from ${number}` : `Outbound call to ${number}`,
        body: missed ? `Missed call from ${number} on the business mobile.` : `Called ${number} from the business mobile.`,
        sent_at: new Date().toISOString(),
        contact_name: matched ? (matched.company_name || `${matched.first_name || ""} ${matched.last_name || ""}`.trim()) : `Unknown: ${number}`,
        source: "Auto - Phone",
      }).catch(() => {});
      if (missed) {
        const users = await base44.asServiceRole.entities.User.list().catch(() => []);
        const who = matched ? (matched.company_name || `${matched.first_name || ""} ${matched.last_name || ""}`.trim()) : number;
        await Promise.all(users.filter((u) => ["admin", "manager", "technician"].includes(u.role)).map((u) =>
          base44.asServiceRole.entities.Notification.create({
            user_email: u.email, type: "missed_call", title: `Missed call: ${who}`,
            message: `${number} rang the business mobile.`, link: matched ? `/clients/${matched.id}` : "/notifications", is_read: false,
          }).catch(() => {}))).catch(() => {});
      } else {
        // Don't pop up our own outgoing call.
        const pending = await base44.asServiceRole.entities.CLIQueue.filter({ status: "pending" }).catch(() => []);
        await Promise.all(pending.filter((q) => norm(q.from) === norm(number))
          .map((q) => base44.asServiceRole.entities.CLIQueue.update(q.id, { status: "acknowledged" }).catch(() => {})));
      }
      return Response.json({ ok: true });
    }
  }

  // ── Get webhook URL with embedded secret (admin-only, for CLISettings page) ──
  if (action === "getWebhookUrl") {
    try {
      const me = await base44.auth.me();
      if (!me || me.role !== 'admin') return Response.json({ error: 'Admin access required' }, { status: 403 });
    } catch {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }
    const secret = Deno.env.get('INBOUND_WEBHOOK_SECRET');
    if (!secret) return Response.json({ error: 'Webhook secret not configured' }, { status: 403 });
    const appId = Deno.env.get('BASE44_APP_ID') || '';
    const baseUrl = `${Deno.env.get('APP_URL') || Deno.env.get('PUBLIC_APP_URL') || ''}/api/apps/${appId}/functions/incomingCall`;
    return Response.json({
      ringingUrl: `${baseUrl}?secret=${encodeURIComponent(secret)}&cli=%Call\\CallerContact\\Tel%`,
      completedUrl: `${baseUrl}?secret=${encodeURIComponent(secret)}`,
    });
  }

  // ── Call Completed (from HiHi Call Events — includes recording info) ─────────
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

    console.log(`[incomingCall] completed: remote=${remote} local=${local} ext=${ext} date=${date} time=${time} dir=${dir} dur=${dur} ref=${ref}`);

    // Build the recording filename: DATE_TIME_EXT_REMOTE_LOCAL_DIR_DUR_REF.wav
    // HiHi passes date as YYYYMMDD and time as HHMMSS
    // local is empty for outgoing calls → produces double underscore naturally
    const filename = [date, time, ext, remote, local, dir, dur, ref]
      .map(v => String(v || "").replace(/[\s\/\\:]/g, ""))
      .join("_") + ".wav";
    console.log(`[incomingCall] filename parts: date=${date} time=${time} ext=${ext} remote=${remote} local=${local} dir=${dir} dur=${dur} ref=${ref}`);

    const recording_url = `https://4reports.4com.im/CallRecordings/${filename}`;
    console.log(`[incomingCall] recording_url=${recording_url}`);

    function normalizePhone(num) {
      let n = String(num).replace(/\D/g, "");
      if (n.startsWith("44") && n.length >= 12) n = "0" + n.slice(2);
      return n;
    }

    const callerNumber = dir && dir.toLowerCase().includes("out") ? local : remote;
    const normCaller = normalizePhone(callerNumber || remote);
    const direction = (dir && dir.toLowerCase().includes("out")) ? "Outbound" : "Inbound";
    const durationSecs = parseInt(dur, 10) || 0;

    try {
      const clients = ((await base44.asServiceRole.entities.Client.list('company_name', 10000)) as any[])
      // Archived clients last, so a number shared with an archived duplicate matches the live record.
      .sort((a: any, b: any) => Number(!!a.archived) - Number(!!b.archived));
      const contacts = await base44.asServiceRole.entities.ClientContact.list('created_date', 10000);

      let matched = clients.find(c =>
        [c.phone, c.mobile, c.home_phone, c.caller_id].some(f => f && normalizePhone(f) === normCaller)
      );
      if (!matched) {
        const matchedContact = contacts.find(c =>
          [c.phone, c.mobile].some(f => f && normalizePhone(f) === normCaller)
        );
        if (matchedContact) matched = clients.find(c => c.id === matchedContact.client_id) || null;
      }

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

      const logData = {
        channel: "Phone Call",
        direction,
        subject: `${direction} call ${direction === "Inbound" ? "from" : "to"} ${remote || local} (${durStr})`,
        body: `Call duration: ${durStr}. Extension: ${ext}. Ref: ${ref}.`,
        sent_at: sentAt,
        contact_name: matched ? matched.company_name : (remote || local),
        source: "Auto - Phone",
        recording_url,
        call_duration: durationSecs,
        call_ref: ref,
        extension: ext,
      };

      if (matched) {
        logData.client_id = matched.id;
      } else {
        // Store without client link — still useful to have the recording
        logData.client_id = "unknown";
        logData.contact_name = `Unknown: ${remote || local}`;
      }

      await base44.asServiceRole.entities.ClientCommsLog.create(logData);
      console.log(`[incomingCall] ClientCommsLog created with recording for ${normCaller}`);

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
              content: `${direction} call ${direction === "Inbound" ? "from" : "to"} ${remote || local} (${durStr})${ext ? ` · Ext: ${ext}` : ""}`,
              note_type: "call",
              is_public: false,
              author_name: "Phone System",
              send_status: "sent",
              recipient_name: matched.company_name,
              recipient_address: remote || local,
            });
            console.log(`[incomingCall] TicketNote added to ticket ${ticket.id}`);
          }
        } catch (e2) {
          console.warn("[incomingCall] TicketNote log error:", e2.message);
        }
      }
    } catch (e) {
      console.error("[incomingCall] completed log error:", e.message);
    }

    return new Response(callHtml(""), {
      headers: { "Content-Type": "text/html" }
    });
  }

  // ── Incoming call (from HiHi or simulate) ──────────────────────────────────
  if (action === "incoming" || action === "simulate") {
    const callerRaw = body.cli || body.from || body.number ||
      url.searchParams.get("cli") || url.searchParams.get("from") ||
      url.searchParams.get("number") || url.searchParams.get("caller");

    if (!callerRaw) return Response.json({ ok: true });

    const from = String(callerRaw).replace(/[\s\-]/g, "");
    console.log(`[incomingCall] from=${from} action=${action}`);

    function normalizePhone(num) {
      let n = String(num).replace(/\D/g, "");
      if (n.startsWith("44") && n.length >= 12) n = "0" + n.slice(2);
      return n;
    }

    // Create CLIQueue record — CLIPopup component will handle UI display
    const received_at = new Date().toISOString();
    await base44.asServiceRole.entities.CLIQueue.create({ from, received_at });
    console.log(`[incomingCall] CLIQueue record created for ${from}`);

    // Log to ClientCommsLog server-side using service role (no auth dependency)
    try {
      const normFrom = normalizePhone(from);
      const clients = ((await base44.asServiceRole.entities.Client.list('company_name', 10000)) as any[])
      // Archived clients last, so a number shared with an archived duplicate matches the live record.
      .sort((a: any, b: any) => Number(!!a.archived) - Number(!!b.archived));
      const matched = clients.find(c =>
        [c.phone, c.mobile, c.home_phone, c.caller_id].some(f => f && normalizePhone(f) === normFrom)
      );
      if (matched) {
        await base44.asServiceRole.entities.ClientCommsLog.create({
          client_id: matched.id,
          channel: "Phone Call",
          direction: "Inbound",
          subject: `Inbound call from ${from}`,
          body: `Inbound call received from ${from}`,
          sent_at: received_at,
          contact_name: matched.company_name,
          source: "Auto - Phone",
        });
      } else {
        // Unknown caller — log without client_id (client_id is now optional)
        await base44.asServiceRole.entities.ClientCommsLog.create({
          channel: "Phone Call",
          direction: "Inbound",
          subject: `Inbound call from unknown number: ${from}`,
          body: `Inbound call received from unrecognised number ${from}. No matching client found.`,
          sent_at: received_at,
          contact_name: `Unknown: ${from}`,
          source: "Auto - Phone",
        });
      }
    } catch (e) {
      console.error("[incomingCall] ClientCommsLog error:", e.message);
    }

    // Return self-closing HTML page so HiHi's browser tab closes itself
    if (action !== "simulate") {
      return new Response(callHtml(from), {
        headers: { "Content-Type": "text/html" }
      });
    }
    return Response.json({ ok: true });
  }

  // ── Outbound call log (from frontend) ─────────────────────────────────────
  if (action === "outbound") {
    const { client_id, phone, contact_name, sent_by } = body;
    if (!client_id || !phone) return Response.json({ error: "Missing params" }, { status: 400 });

    // Log the outbound call
    await base44.asServiceRole.entities.ClientCommsLog.create({
      client_id,
      channel: "Phone Call",
      direction: "Outbound",
      subject: `Outbound call to ${phone}`,
      body: "",
      sent_at: new Date().toISOString(),
      sent_by: sent_by || "Unknown",
      contact_name: contact_name || phone,
      related_entity_type: "None",
      source: "Auto - Phone",
    });

    // Suppress any CLI popup for this number — acknowledge pending CLIQueue entries
    // (phone systems sometimes fire an incoming webhook for outbound dials too)
    try {
      const normalised = String(phone).replace(/[\s\-]/g, "");
      const pending = await base44.asServiceRole.entities.CLIQueue.filter({ status: "pending" });
      const matches = pending.filter(q => String(q.from).replace(/[\s\-]/g, "") === normalised);
      await Promise.all(matches.map(q =>
        base44.asServiceRole.entities.CLIQueue.update(q.id, { status: "acknowledged" })
      ));
    } catch (_) {}

    return Response.json({ ok: true });
  }

  // Twilio sends status callbacks (CallStatus=completed, etc.) — just acknowledge them
  if (body.CallStatus || body.CallSid || url.searchParams.get("CallSid")) {
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Invalid action" }, { status: 400 });
});