import { LegalDocumentType } from "../../../shared/classes/enums";
import { EMAIL_LOGO_CID } from "../../auth/templates/otp-email.template";

export interface LegalPolicyUpdatedEmail {
  subject: string;
  text: string;
  html: string;
}

export interface BuildLegalPolicyUpdatedEmailParams {
  recipientName?: string | null;
  documentType: LegalDocumentType;
  title: string;
  version: string;
  effectiveDate: string;
  summaryOfChanges?: string | null;
  requiresReconsent: boolean;
  policyUrl?: string | null;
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

function formatEffectiveDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Builds the subject, plain-text, and branded HTML versions of the email sent
 * to users whenever AnnaDatha's Privacy Policy or Terms of Service is updated.
 */
export function buildLegalPolicyUpdatedEmail(
  params: BuildLegalPolicyUpdatedEmailParams,
): LegalPolicyUpdatedEmail {
  const {
    recipientName,
    documentType,
    title,
    version,
    effectiveDate,
    summaryOfChanges,
    requiresReconsent,
    policyUrl,
  } = params;

  const docDisplay =
    title?.trim() ||
    (documentType === LegalDocumentType.PRIVACY
      ? "Privacy Policy"
      : "Terms of Service");
  const cleanName = recipientName?.trim();
  const greeting = cleanName ? `Hi ${cleanName},` : "Hello,";
  const effectiveLabel = formatEffectiveDate(effectiveDate);
  const subject = `AnnaDatha ${docDisplay} Updated (v${version})`;
  const year = new Date().getFullYear();

  const cleanSummary = summaryOfChanges?.trim() || null;

  const textLines = [
    greeting,
    "",
    `We have updated AnnaDatha's ${docDisplay} (Version ${version}), effective ${effectiveLabel}.`,
    ...(cleanSummary ? ["", "Summary of changes:", cleanSummary] : []),
    "",
    requiresReconsent
      ? "Action required: The next time you sign in to AnnaDatha, you will be asked to review and accept the updated policy to continue using the platform."
      : "You can review the updated policy at any time inside the AnnaDatha app under Profile.",
    ...(policyUrl ? ["", `Read the updated policy: ${policyUrl}`] : []),
    "",
    "If you have any questions about this update or your data rights under the DPDP Act, 2023, please reach out to us at annam.ajrasakha@gmail.com.",
    "",
    "AnnaDatha by Annam.ai",
  ];
  const text = textLines.join("\n");

  const safeGreeting = escapeHtml(greeting);
  const safeDocDisplay = escapeHtml(docDisplay);
  const safeVersion = escapeHtml(version);
  const safeEffective = escapeHtml(effectiveLabel);
  const safeSummary = cleanSummary
    ? escapeHtml(cleanSummary).replace(/\n/g, "<br>")
    : null;
  const safePolicyUrl = policyUrl ? escapeHtml(policyUrl) : null;

  const summaryBlockHtml = safeSummary
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
        <tr>
          <td style="background-color:#f0faf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px 16px;font-family:${FONT_STACK};font-size:14px;line-height:22px;color:#166534;">
            <strong style="display:block;margin-bottom:4px;color:#14532d;">What&apos;s Changed:</strong>
            ${safeSummary}
          </td>
        </tr>
      </table>`
    : "";

  const actionNoteHtml = requiresReconsent
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;">
        <tr>
          <td style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px 16px;font-family:${FONT_STACK};font-size:13px;line-height:20px;color:#92400e;">
            <strong>Action Required:</strong> The next time you sign in to AnnaDatha, you will be asked to review and accept the updated ${safeDocDisplay} before continuing.
          </td>
        </tr>
      </table>`
    : `<p style="margin:16px 0 0;font-size:14px;line-height:22px;color:#4b5563;">You can review the updated ${safeDocDisplay} at any time in the AnnaDatha app under your Profile.</p>`;

  const ctaBlockHtml = safePolicyUrl
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
        <tr>
          <td align="center" style="border-radius:8px;background-color:#16a34a;">
            <a href="${safePolicyUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-family:${FONT_STACK};font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">
              Review Updated ${safeDocDisplay}
            </a>
          </td>
        </tr>
      </table>`
    : "";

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
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">AnnaDatha's ${safeDocDisplay} has been updated to v${safeVersion} (effective ${safeEffective}).</div>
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
                  <p style="margin:0 0 12px;font-size:15px;line-height:24px;color:#374151;">${safeGreeting}</p>
                  <h1 style="margin:0 0 10px;font-size:21px;line-height:29px;font-weight:700;color:#14532d;">${safeDocDisplay} Updated</h1>
                  <p style="margin:0 0 14px;font-size:15px;line-height:24px;color:#4b5563;">
                    We have published an updated version of AnnaDatha&apos;s <strong>${safeDocDisplay}</strong>
                    (<span style="font-family:monospace;background-color:#f3f4f6;padding:2px 6px;border-radius:4px;color:#111827;">v${safeVersion}</span>),
                    effective <strong>${safeEffective}</strong>.
                  </p>
                  ${summaryBlockHtml}
                  ${actionNoteHtml}
                  ${ctaBlockHtml}
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                    <tr><td style="border-top:1px solid #eef1ef;font-size:0;line-height:0;">&nbsp;</td></tr>
                  </table>
                  <p style="margin:20px 0 0;font-size:13px;line-height:20px;color:#6b7280;">
                    If you have any questions about this update or your data rights under the DPDP Act, 2023, please contact us at
                    <a href="mailto:annam.ajrasakha@gmail.com" style="color:#15803d;text-decoration:underline;">annam.ajrasakha@gmail.com</a>.
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:20px 16px 0;font-family:${FONT_STACK};font-size:12px;line-height:18px;color:#9ca3af;">
            This is an automated legal notice from AnnaDatha by Annam.ai. Please do not reply.<br>&copy; ${year} Annam.ai Foundation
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
