/** Are we in quiet hours right now, and when do they end? Reads settings only; queues nothing. */
export async function quietStatus(base44Client: any): Promise<{ enabled: boolean; quiet: boolean; from: string; until: string; send_after?: string }> {
  const qhSettings = await base44Client.entities.AppSetting.filter({ category: "quiet_hours" }).catch(() => []);
  const qhMap: Record<string, string> = {};
  qhSettings.forEach((s: any) => { qhMap[s.key] = s.value; });
  const quietFrom = qhMap["quiet_hours_from"] || "22:00";
  const quietUntil = qhMap["quiet_hours_until"] || "06:00";
  const enabled = qhMap["quiet_hours_enabled"] === "true";
  if (!enabled) return { enabled, quiet: false, from: quietFrom, until: quietUntil };

  // Use sv-SE locale for reliable ISO-format parsing (en-GB DD/MM is misread as MM/DD)
  const londonStr = new Date().toLocaleString('sv-SE', {
    timeZone: 'Europe/London', hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const nowLondon = new Date(londonStr);
  // Calculate London UTC offset (0 = GMT, 1 = BST)
  const _utcNow = new Date();
  let _offsetHours = parseInt(londonStr.split(' ')[1].split(':')[0], 10) - _utcNow.getUTCHours();
  if (_offsetHours < -12) _offsetHours += 24;
  if (_offsetHours > 12) _offsetHours -= 24;
  const [fromH, fromM] = quietFrom.split(":").map(Number);
  const [untilH, untilM] = quietUntil.split(":").map(Number);
  const nowMins = nowLondon.getHours() * 60 + nowLondon.getMinutes();
  const fromMins = fromH * 60 + fromM;
  const untilMins = untilH * 60 + untilM;
  const isQuiet = fromMins > untilMins
    ? (nowMins >= fromMins || nowMins < untilMins)
    : (nowMins >= fromMins && nowMins < untilMins);
  if (!isQuiet) return { enabled, quiet: false, from: quietFrom, until: quietUntil };

  // Load working days from settings
  const workingHours = await base44Client.entities.WorkingHours.list().catch(() => []);
  const workingDays = new Set(workingHours.filter((w: any) => w.is_working_day).map((w: any) => w.day_of_week));
  const validDays = workingDays.size > 0 ? workingDays : new Set([1, 2, 3, 4, 5]);

  const sendAfter = new Date(nowLondon);
  // When the current quiet period ends. Overnight window (e.g. 22:00→06:00): before midnight it ends
  // tomorrow at quietUntil, after midnight today. A daytime window ends today.
  if (fromMins > untilMins && nowMins >= fromMins) {
    sendAfter.setDate(sendAfter.getDate() + 1);
  }
  sendAfter.setHours(untilH, untilM, 0, 0);
  // If the target day is not a working day (e.g. Sunday), advance to the next working day
  while (!validDays.has(sendAfter.getDay())) {
    sendAfter.setDate(sendAfter.getDate() + 1);
  }
  // Convert London time to UTC by subtracting the offset
  sendAfter.setHours(sendAfter.getHours() - _offsetHours);
  return { enabled, quiet: true, from: quietFrom, until: quietUntil, send_after: sendAfter.toISOString() };
}

/**
 * Checks if the current time is within configured quiet hours.
 * If so, queues the message in ScheduledMessage for later dispatch
 * and returns { queued: true, send_after }.
 * If not (or quiet hours disabled / skip flag set), returns { queued: false }
 * so the caller can proceed with sending immediately.
 *
 * @param base44Client  - base44.asServiceRole client
 * @param channel       - "sms" or "email" (stored on ScheduledMessage for display)
 * @param targetFunction - name of the backend function to re-invoke when dispatching
 * @param payload       - the original request payload (stored for later sending)
 * @param queuedBy      - email of the user who triggered the send (or "system")
 * @param skipQuietHours - if true, skip the check entirely
 */
export async function checkQuietHours(
  base44Client: any,
  channel: "sms" | "email",
  targetFunction: string,
  payload: Record<string, any>,
  queuedBy?: string,
  skipQuietHours = false,
): Promise<{ queued: boolean; send_after?: string }> {
  if (skipQuietHours) return { queued: false };
  const st = await quietStatus(base44Client);
  if (!st.quiet) return { queued: false };

  await base44Client.entities.ScheduledMessage.create({
    channel,
    send_after: st.send_after,
    status: "pending",
    payload: { ...payload, _target_function: targetFunction },
    queued_by: queuedBy || "system",
  });

  return { queued: true, send_after: st.send_after };
}
