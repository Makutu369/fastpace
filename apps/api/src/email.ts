import type { Env } from "./env";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  tags?: { name: string; value: string }[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(title: string, bodyHtml: string, footer = "You received this email because you have a Fastpace account."): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f6f5f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#16211c;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e1d8;border-radius:16px;padding:32px;">
          <tr><td style="font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#1f6f4f;padding-bottom:20px;">Fastpace</td></tr>
          <tr><td style="font-size:22px;font-weight:700;line-height:1.3;padding-bottom:12px;">${title}</td></tr>
          <tr><td style="font-size:15px;line-height:1.6;color:#39463f;">${bodyHtml}</td></tr>
          <tr><td style="padding-top:28px;font-size:12px;line-height:1.5;color:#7b857f;border-top:1px solid #eeebe3;margin-top:24px;">${footer}</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

function button(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0;"><tr><td style="background:#16211c;border-radius:10px;"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 22px;color:#ffffff;font-weight:600;font-size:15px;text-decoration:none;">${escapeHtml(label)}</a></td></tr></table>`;
}

export function renderVerificationEmail(url: string): { subject: string; html: string; text: string } {
  const subject = "Confirm your email for Fastpace";
  const html = layout(
    "Confirm your email",
    `<p>Welcome to Fastpace. Tap the button below to confirm your email address and secure your account.</p>${button("Confirm email", url)}<p style="font-size:13px;color:#6b7670;">Or paste this link into your browser:<br /><span style="word-break:break-all;">${escapeHtml(url)}</span></p><p style="font-size:13px;color:#6b7670;">This link expires in 24 hours.</p>`,
  );
  return { subject, html, text: `Confirm your email: ${url}` };
}

export function renderResetPasswordEmail(url: string): { subject: string; html: string; text: string } {
  const subject = "Reset your Fastpace password";
  const html = layout(
    "Reset your password",
    `<p>We received a request to reset the password for your Fastpace account. If this was you, choose a new password below.</p>${button("Choose a new password", url)}<p style="font-size:13px;color:#6b7670;">Or paste this link into your browser:<br /><span style="word-break:break-all;">${escapeHtml(url)}</span></p><p style="font-size:13px;color:#6b7670;">If you did not request this, you can safely ignore this email. Your password will not change.</p>`,
  );
  return { subject, html, text: `Reset your password: ${url}` };
}

export function renderInviteEmail(input: {
  workspaceName: string;
  inviterName: string;
  role: string;
  url: string;
}): { subject: string; html: string; text: string } {
  const subject = `${input.inviterName} invited you to ${input.workspaceName} on Fastpace`;
  const html = layout(
    "You have been invited",
    `<p><strong>${escapeHtml(input.inviterName)}</strong> invited you to join <strong>${escapeHtml(input.workspaceName)}</strong> on Fastpace as ${escapeHtml(input.role)}.</p><p>Fastpace helps teams schedule WhatsApp messages from their own linked numbers.</p>${button("Accept invitation", input.url)}<p style="font-size:13px;color:#6b7670;">Or paste this link into your browser:<br /><span style="word-break:break-all;">${escapeHtml(input.url)}</span></p><p style="font-size:13px;color:#6b7670;">This invitation expires in 7 days.</p>`,
    "You received this invitation because someone added this email address to a Fastpace workspace.",
  );
  return { subject, html, text: `${input.inviterName} invited you to ${input.workspaceName} on Fastpace: ${input.url}` };
}

export function renderPaymentReceiptEmail(input: {
  workspaceName: string;
  planName: string;
  amountFormatted: string;
  reference: string;
  periodEnd: string;
}): { subject: string; html: string; text: string } {
  const subject = `Payment received — ${input.planName}`;
  const html = layout(
    "Payment received",
    `<p>Thanks! We received ${escapeHtml(input.amountFormatted)} for the <strong>${escapeHtml(input.planName)}</strong> plan on ${escapeHtml(input.workspaceName)}.</p><p>Your plan is active until <strong>${escapeHtml(input.periodEnd)}</strong>.</p><p style="font-size:13px;color:#6b7670;">Reference: ${escapeHtml(input.reference)}</p>`,
  );
  return { subject, html, text: `Payment of ${input.amountFormatted} received for ${input.planName}. Active until ${input.periodEnd}. Reference: ${input.reference}` };
}

/**
 * Sends an email through Resend. When RESEND_API_KEY is not configured (local
 * development / tests) the email is logged instead of sent so flows remain
 * testable without external credentials.
 */
export async function sendEmail(env: Env, message: EmailMessage): Promise<{ sent: boolean; id?: string }> {
  if (!env.RESEND_API_KEY) {
    console.log(
      JSON.stringify({
        level: "info",
        msg: "email_skipped_no_resend_key",
        to: message.to,
        subject: message.subject,
        text: message.text ?? message.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      }),
    );
    return { sent: false };
  }
  const from = env.EMAIL_FROM || "Fastpace <notifications@fastpace.app>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        tags: message.tags,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("Resend send failed", res.status, body.slice(0, 300));
      return { sent: false };
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { sent: true, id: data.id };
  } catch (err) {
    console.error("Resend request error", err);
    return { sent: false };
  }
}
