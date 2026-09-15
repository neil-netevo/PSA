// Shared logic for shop-closure tracking and AI auto-reply.
// Used by receiveSMS and receiveInboundEmail to auto-reply to clients
// asking about shop visits or collections during a closure period.

const ONSITE_TYPES = ["Residential Site", "Business Site"];

export function defaultClosesShop(type: string): boolean {
  return ONSITE_TYPES.includes(type);
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
}

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/London" });
}

// Checks whether an appointment's time range overlaps with normal working
// hours on its start day. Closures outside working hours (evenings, weekends,
// non-working days) don't trigger auto-replies — the shop would be closed anyway.
function isWithinWorkingHours(appt: any, workingHours: any[]): boolean {
  if (!workingHours || workingHours.length === 0) return true; // no config → assume within hours
  const whMap: Record<number, any> = {};
  workingHours.forEach((w) => { whMap[w.day_of_week] = w; });

  const start = new Date(appt.start_time);
  const end = new Date(appt.end_time);

  // Convert to London time to get the correct day-of-week and clock time
  const startLondonStr = start.toLocaleString("sv-SE", { timeZone: "Europe/London", hour12: false });
  const startLondon = new Date(startLondonStr);
  const startDow = startLondon.getDay();
  const startMins = startLondon.getHours() * 60 + startLondon.getMinutes();

  const wh = whMap[startDow];
  if (!wh || !wh.is_working_day || !wh.start_time || !wh.end_time) return false;

  const [wsH, wsM] = wh.start_time.split(":").map(Number);
  const [weH, weM] = wh.end_time.split(":").map(Number);
  const workStart = wsH * 60 + wsM;
  const workEnd = weH * 60 + weM;

  const endLondonStr = end.toLocaleString("sv-SE", { timeZone: "Europe/London", hour12: false });
  const endLondon = new Date(endLondonStr);
  const isSameDay = startLondon.toDateString() === endLondon.toDateString();
  const endMins = isSameDay ? endLondon.getHours() * 60 + endLondon.getMinutes() : 24 * 60;

  // Overlap: appointment starts before work ends and ends after work starts
  return startMins < workEnd && endMins > workStart;
}

// Returns active or upcoming shop-closure info, or null if shop is open.
// Only considers closures that fall within normal working hours.
export async function getShopClosureStatus(base44: any): Promise<{ status: string; message: string; appointment?: any } | null> {
  const now = new Date();
  let appointments: any[] = [];
  try {
    appointments = await base44.entities.Appointment.list("-start_time", 500);
  } catch (e) {
    console.warn("[shopClosure] Failed to load appointments:", e.message);
    return null;
  }

  let workingHours: any[] = [];
  try {
    workingHours = await base44.entities.WorkingHours.list();
  } catch (e) {
    console.warn("[shopClosure] Failed to load working hours:", e.message);
  }

  const closures = appointments.filter(
    (a) =>
      a.closes_shop === true &&
      a.status !== "Cancelled" &&
      a.start_time &&
      a.end_time &&
      new Date(a.end_time) >= now &&
      isWithinWorkingHours(a, workingHours)
  );

  // Active closure overlapping now
  const active = closures.find((a) => new Date(a.start_time) <= now);
  if (active) {
    const end = new Date(active.end_time);
    return {
      status: "closed",
      message: `Our shop is currently closed for an on-site appointment and will reopen at ${formatTime(end)} on ${formatDate(end)}. For urgent matters, please reply to this message or call us. Thank you for your patience.`,
      appointment: active,
    };
  }

  // Next upcoming closure
  const upcoming = closures
    .filter((a) => new Date(a.start_time) > now)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())[0];

  if (upcoming) {
    const start = new Date(upcoming.start_time);
    const end = new Date(upcoming.end_time);
    return {
      status: "closing_soon",
      message: `Please note: our shop will be closed on ${formatDate(start)} from ${formatTime(start)} to ${formatTime(end)} for an on-site appointment. Please plan your visit or collection outside of these times. Thank you.`,
      appointment: upcoming,
    };
  }

  return null;
}

// Uses AI to detect if a message is asking about visiting the shop or collecting an item.
export async function detectShopVisitIntent(base44: any, message: string): Promise<{ isVisitIntent: boolean; confidence?: number }> {
  if (!message || message.trim().length < 3) return { isVisitIntent: false };
  try {
    const res = await base44.integrations.Core.InvokeLLM({
      prompt:
        `You are a message classifier for an IT repair shop ("ClickIT"). Read the customer message below and determine if the customer is asking about ANY of: (a) visiting the shop in person, (b) collecting or picking up a device, (c) dropping off a device, (d) asking if the shop is open or about shop hours, or (e) asking when they can come in. Reply only with JSON.\n\nCustomer message: """${String(message).replace(/"""/g, "")}"""`,
      response_json_schema: {
        type: "object",
        properties: {
          is_visit_intent: { type: "boolean" },
          confidence: { type: "number" },
        },
      },
    });
    return { isVisitIntent: res.is_visit_intent === true, confidence: res.confidence };
  } catch (e) {
    console.warn("[shopClosure] Intent detection failed:", e.message);
    return { isVisitIntent: false };
  }
}

async function sendSMS(to: string, body: string): Promise<boolean> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_PHONE_NUMBER");
  if (!sid || !token || !from) return false;
  try {
    const creds = btoa(`${sid}:${token}`);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${creds}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    });
    return res.ok;
  } catch (e) {
    console.warn("[shopClosure] SMS send failed:", e.message);
    return false;
  }
}

// Orchestrates auto-reply: detect intent → check closure → send reply via SMS and/or email.
// `base44` must be a service-role client (has .entities and .integrations.Core).
export async function handleShopClosureAutoReply(
  base44: any,
  opts: { message: string; fromPhone?: string; fromEmail?: string; client_id?: string; client_name?: string }
): Promise<{ replied: boolean; reason?: string; channels?: string[] }> {
  try {
    const intent = await detectShopVisitIntent(base44, opts.message);
    if (!intent.isVisitIntent) return { replied: false, reason: "no_visit_intent" };

    const closure = await getShopClosureStatus(base44);
    if (!closure) return { replied: false, reason: "shop_open" };

    const reply = closure.message;
    const channels: string[] = [];

    if (opts.fromPhone) {
      const ok = await sendSMS(opts.fromPhone, reply);
      if (ok) channels.push("sms");
    }

    if (opts.fromEmail) {
      try {
        await base44.integrations.Core.SendEmail({
          to: opts.fromEmail,
          subject: "Shop Closure Notice — ClickIT",
          body: reply,
        });
        channels.push("email");
      } catch (e) {
        console.warn("[shopClosure] Email send failed:", e.message);
      }
    }

    // Log the auto-reply to client comms for traceability
    if (opts.client_id && channels.length > 0) {
      try {
        const channelLabel =
          channels.includes("sms") && channels.includes("email")
            ? "SMS+Email"
            : channels[0] === "sms" ? "SMS" : "Email";
        await base44.entities.ClientCommsLog.create({
          client_id: opts.client_id,
          channel: channelLabel,
          direction: "Outbound",
          subject: "Shop Closure Auto-Reply",
          body: reply,
          sent_at: new Date().toISOString(),
          related_entity_type: "Appointment",
          related_entity_id: closure.appointment?.id || "",
          contact_name: opts.client_name || opts.fromPhone || opts.fromEmail || "",
          source: "Auto - Shop Closure AI Reply",
        });
      } catch (e) {
        console.warn("[shopClosure] Comms log failed:", e.message);
      }
    }

    console.log(`[shopClosure] Auto-reply sent via ${channels.join(", ")} (closure: ${closure.status})`);
    return { replied: true, channels, reason: closure.status };
  } catch (e) {
    console.warn("[shopClosure] Auto-reply error:", e.message);
    return { replied: false, reason: "error" };
  }
}