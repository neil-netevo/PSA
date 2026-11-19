import { base44 } from "@/api/base44Client";

const BATCH = 20;
export const QUOTA_NOTE = "Not sent: the email sending quota was used up";

/**
 * Send a template to clients in chunks. Stops as soon as Resend reports the sending quota is
 * used up; the clients not reached are saved as failed so "Retry failed" can pick them up later.
 * With retry: true, clients the template already reached are skipped and old failed rows replaced.
 */
export async function runCampaignSend({ template_id, ids, batch_id, audience_id, audience_name, soft_opt_in, retry = false, onProgress }) {
  const list = [];
  let queued = false;
  let quotaStopped = false;
  onProgress?.({ done: 0, total: ids.length });
  for (let i = 0; i < ids.length; i += BATCH) {
    const chunk = ids.slice(i, i + BATCH);
    try {
      const r = await base44.functions.invoke("sendCampaignEmail", {
        action: "send_batch", template_id, client_ids: chunk, batch_id, audience_id, audience_name, soft_opt_in, retry,
      });
      if (r.data?.queued) queued = true;
      list.push(...(r.data?.results || []));
      if (r.data?.quota_stopped) {
        quotaStopped = true;
        const rest = ids.slice(i + BATCH);
        if (rest.length && !retry) {
          await base44.functions.invoke("sendCampaignEmail", {
            action: "log_unsent", template_id, client_ids: rest, batch_id, audience_id, audience_name, soft_opt_in,
          }).catch(() => {});
        }
        list.push(...rest.map(client_id => ({ client_id, success: false, error: QUOTA_NOTE, quota: true })));
        break;
      }
    } catch (e) {
      list.push(...chunk.map(client_id => ({ client_id, success: false, error: e.message })));
    }
    onProgress?.({ done: Math.min(i + BATCH, ids.length), total: ids.length });
  }
  onProgress?.({ done: ids.length, total: ids.length });
  return { list, queued, quotaStopped };
}
