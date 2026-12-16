import { EMAIL_LOGO_CID } from "../../auth/templates/otp-email.template";

export interface AccountDeletedEmail {
  subject: string;
  text: string;
  html: string;
}

export interface BuildAccountDeletedEmailParams {
  recipientName?: string | null;
  referenceId: string;
  deletedAt: Date;
  legalHoldExpiresAt: Date;
  deletedBy: "user" | "admin";
}

const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Builds the subject, plain-text, and branded HTML confirmation email sent
 * immediately after an AnnaDatha account is permanently anonymised under
 * Section 12(3) of the DPDP Act, 2023.
 */
export function buildAccountDeletedEmail(
  params: BuildAccountDeletedEmailParams,
): AccountDeletedEmail {
  const { recipientName, referenceId, deletedAt, legalHoldExpiresAt, deletedBy } =
    params;

  const cleanName = recipientName?.trim();
  const greeting = cleanName ? `Hi ${cleanName},` : "Hello,";
  const deletedLabel = formatDate(deletedAt);
  const holdExpiryLabel = formatDate(legalHoldExpiresAt);
  const subject = "Confirmation: Your AnnaDatha Account Has Been Deleted";
  const year = new Date().getFullYear();

  const introText =
    deletedBy === "user"
      ? `As requested, your AnnaDatha account was permanently deleted and anonymised on ${deletedLabel}.`
      : `Your AnnaDatha account was deleted and anonymised by an administrator on ${deletedLabel}.`;

  const text = [
    greeting,
    "",
    introText,
    `Reference ID: ${referenceId}`,
    "",
    "What has been permanently erased:",
    "- Your profile details (name, username, mobile number, email, age, gender, village/block, and organisation/education details)",
    "- Your active login sessions, OTPs, push notification tokens, and in-app notifications",
    "- Your saved bank/UPI payout details",
    "",
    "What is retained in non-personal / statutory form:",
    "- Non-personal agricultural submissions (questions, crop/pest/weed/disease records, and de-linked voice/text contributions) remain anonymised without your personal identity or precise GPS coordinates.",
    `- Under Rule 3(1)(h) of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, a minimal registration-cancellation record is retained in an isolated compliance log and will be automatically purged on ${holdExpiryLabel} (180 days).`,
    "- Where financial payouts occurred, settled payout ledgers are retained only as required by Indian tax and accounting law.",
    "",
    "If you have any questions about this erasure or your rights under the DPDP Act, 2023, contact us at annam.ajrasakha@gmail.com.",
    "",
    "AnnaDatha by Annam.ai",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f6f4;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Your AnnaDatha account has been deleted and anonymised (Ref: ${escapeHtml(referenceId)}).</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f6f4;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        <tr>
          <td align="center" style="padding-bottom:20px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="vertical-align:middle;padding-right:10px;">
                  <img src="cid:${EMAIL_LOGO_CID}" width="40" height="40" alt="Annam.ai" style="display:block;border:0;outline:none;">
                </td>
                <td style="vertical-align:middle;font-family:${FONT_STACK};font-size:20px;font-weight:700;color:#14532d;">AnnaDatha</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="background-color:#ffffff;border:1px solid #e3e8e5;border-top:4px solid #22a55a;border-radius:12px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding:32px 32px 28px;font-family:${FONT_STACK};">
                  <p style="margin:0 0 12px;font-size:15px;line-height:24px;color:#374151;">${escapeHtml(greeting)}</p>
                  <h1 style="margin:0 0 10px;font-size:21px;line-height:29px;font-weight:700;color:#14532d;">Account Deletion Confirmed</h1>
                  <p style="margin:0 0 14px;font-size:15px;line-height:24px;color:#4b5563;">${escapeHtml(introText)}</p>
                  <p style="margin:0 0 20px;font-size:13px;line-height:20px;color:#6b7280;">
                    Reference ID: <span style="font-family:monospace;background-color:#f3f4f6;padding:2px 6px;border-radius:4px;color:#111827;">${escapeHtml(referenceId)}</span>
                  </p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">
                    <tr>
                      <td style="background-color:#f0faf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px 16px;font-family:${FONT_STACK};font-size:13px;line-height:21px;color:#166534;">
                        <strong style="display:block;margin-bottom:6px;color:#14532d;">Permanently Erased</strong>
                        &bull; Profile identity (name, username, mobile number, email, age, gender, village/block, organisation/education details)<br>
                        &bull; Active login sessions, OTPs, push tokens, and notifications<br>
                        &bull; Saved bank/UPI payout details
                      </td>
                    </tr>
                  </table>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;">
                    <tr>
                      <td style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px;font-family:${FONT_STACK};font-size:13px;line-height:21px;color:#374151;">
                        <strong style="display:block;margin-bottom:6px;color:#111827;">Statutory &amp; Anonymised Retention Notice</strong>
                        &bull; Submitted agricultural questions, crop/pest/weed/disease records, and de-linked training data remain anonymised without your personal identity or precise GPS.<br>
                        &bull; A minimal cancellation record is retained for 180 days under Rule 3(1)(h) of the IT Rules, 2021 and will be automatically purged on <strong>${escapeHtml(holdExpiryLabel)}</strong>.<br>
                        &bull; Where payouts occurred, settled financial ledgers are retained only as mandated by Indian tax law.
                      </td>
                    </tr>
                  </table>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
                    <tr><td style="border-top:1px solid #eef1ef;font-size:0;line-height:0;">&nbsp;</td></tr>
                  </table>
                  <p style="margin:18px 0 0;font-size:13px;line-height:20px;color:#6b7280;">
                    Questions about your data rights under the DPDP Act, 2023? Contact us at
                    <a href="mailto:annam.ajrasakha@gmail.com" style="color:#15803d;text-decoration:underline;">annam.ajrasakha@gmail.com</a>.
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 16px 0;font-family:${FONT_STACK};font-size:12px;line-height:18px;color:#9ca3af;">
            This is an automated compliance confirmation from AnnaDatha by Annam.ai.<br>&copy; ${year} Annam.ai Foundation
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { subject, text, html };
}
