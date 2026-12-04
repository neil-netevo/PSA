// Core.SendEmail and the server's own emails (invites, password resets), sent through Resend.

import { config, log } from "./config.ts";
import { HttpError } from "./util.ts";

export async function sendEmail(p: { to: string | string[]; subject: string; body: string; from_name?: string; reply_to?: string; urgent?: boolean }) {
  if (!config.resendApiKey || !config.resendFrom) {
    throw new HttpError(503, "Email is not configured (set RESEND_API_KEY and RESEND_FROM_EMAIL in .env)");
  }
  const to = (Array.isArray(p.to) ? p.to : String(p.to ?? "").split(/[;,]/)).map((s) => s.trim()).filter(Boolean);
  if (!to.length) throw new HttpError(400, "SendEmail needs a 'to' address");
  const fromAddr = config.resendFrom.includes("<") ? config.resendFrom.replace(/^.*<|>.*$/g, "") : config.resendFrom;
  const from = p.from_name ? `${p.from_name.replace(/[<>"]/g, "")} <${fromAddr}>` : config.resendFrom;
  const body = String(p.body ?? "");
  const isHtml = /<[a-z][\s\S]*>/i.test(body);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${config.resendApiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from, to, subject: String(p.subject ?? ""),
      ...(isHtml ? { html: body } : { text: body }),
      ...(p.reply_to ? { reply_to: p.reply_to } : {}),
      ...(p.urgent ? { headers: { "X-PSA-Urgent": "1" } } : {}),
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    log.warn(`email to ${to.join(",")} failed: ${JSON.stringify(j)}`);
    throw new HttpError(502, `Email failed: ${j?.message ?? r.status}`);
  }
  return { success: true, id: j.id };
}

const page = (title: string, text: string, link: string, label: string) => `
<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a">
  <h2 style="margin:0 0 12px">${title}</h2>
  <p style="line-height:1.5">${text}</p>
  <p><a href="${link}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${label}</a></p>
  <p style="color:#64748b;font-size:12px">If the button doesn't work, copy this link into your browser:<br>${link}</p>
</div>`;

export async function sendInvite(email: string, token: string) {
  const link = `${config.appUrl}/login?invite=${token}`;
  return await sendEmail({
    urgent: true, to: email, from_name: config.appName, subject: `You've been invited to ${config.appName}`,
    body: page(`Welcome to ${config.appName}`, "An account has been created for you. Choose a password to sign in. This link works for 7 days.", link, "Set your password"),
  });
}

export async function sendReset(email: string, token: string) {
  const link = `${config.appUrl}/login?reset=${token}`;
  return await sendEmail({
    urgent: true, to: email, from_name: config.appName, subject: `Reset your ${config.appName} password`,
    body: page("Password reset", "Someone asked to reset the password for this account. If it was you, use the button below within 2 hours. If not, ignore this email.", link, "Choose a new password"),
  });
}
