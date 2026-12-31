import { EMAIL_LOGO_CID } from "./otp-email.template";

export interface AccountVerifiedEmail {
  subject: string;
  text: string;
  html: string;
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

/**
 * Builds the subject, plain-text, and branded HTML versions of the account
 * verification confirmation email sent once a Super Admin approves a user.
 */
export function buildAccountVerifiedEmail(name?: string | null): AccountVerifiedEmail {
  const cleanName = name?.trim();
  const greeting = cleanName ? `Hi ${cleanName},` : "Hello,";
  const safeGreeting = escapeHtml(greeting);
  const subject = "Your AnnaDatha account is verified!";
  const year = new Date().getFullYear();

  const text = [
    greeting,
    "",
    "Great news! Your AnnaDatha account has been verified by our team.",
    "You can now sign in and start using our services to share your farming-related questions and observations.",
    "",
    "Thank you for being part of the AnnaDatha community.",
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
<title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f6f4;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Your AnnaDatha account is verified. You can now sign in and start using our services.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f6f4;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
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
                  <p style="margin:0 0 12px;font-size:15px;line-height:24px;color:#374151;">${safeGreeting}</p>
                  <h1 style="margin:0 0 12px;font-size:22px;line-height:30px;font-weight:700;color:#14532d;">Your account is verified!</h1>
                  <p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#4b5563;">Great news &mdash; your AnnaDatha account has been verified by our team. You can now sign in and start using our services to share your farming-related questions and observations.</p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
                    <tr>
                      <td style="background-color:#f0faf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px 16px;font-family:${FONT_STACK};font-size:14px;line-height:22px;color:#166534;">
                        <strong>Status:</strong> Verified &amp; Ready to Use
                      </td>
                    </tr>
                  </table>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                    <tr><td style="border-top:1px solid #eef1ef;font-size:0;line-height:0;">&nbsp;</td></tr>
                  </table>
                  <p style="margin:20px 0 0;font-size:13px;line-height:20px;color:#6b7280;">Thank you for being part of the AnnaDatha community.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 16px 0;font-family:${FONT_STACK};font-size:12px;line-height:18px;color:#9ca3af;">
            This is an automated message from AnnaDatha by Annam.ai. Please do not reply.<br>&copy; ${year} Annam.ai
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
