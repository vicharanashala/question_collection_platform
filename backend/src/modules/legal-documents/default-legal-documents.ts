import { LegalDocumentSection } from "../../shared/database/mongodb/schemas/legal-document.schema";

/**
 * Default v1.0 seed content inserted on first boot if the `legal_documents`
 * collection has no published Terms of Service or Privacy Policy yet.
 * Super Admins can edit these in-place or clone them into new versions from the CMS.
 */
export const DEFAULT_TERMS_TITLE = "Terms of Service";
export const DEFAULT_TERMS_EFFECTIVE_DATE = new Date("2026-11-03T00:00:00.000Z");

export const DEFAULT_TERMS_SECTIONS: LegalDocumentSection[] = [
  {
    id: "1",
    order: 1,
    title: "Acceptance of Terms",
    body: [
      'These Terms of Service ("Terms") govern your access to and use of the AnnaDatha web application and related services (the "Platform"), operated by **ANNAM.AI Foundation** ("ANNAM.AI", "we", "us", or "our").',
      "By registering for, accessing, or using AnnaDatha, you agree to be bound by these Terms and acknowledge our Privacy Policy. If you do not agree, please do not use the Platform.",
    ].join("\n\n"),
  },
  {
    id: "2",
    order: 2,
    title: "Purpose of the Platform",
    body: "AnnaDatha is a farmer-centric agricultural question-collection and knowledge-building platform designed to capture real agricultural questions, crop, pest, weed, and disease observations, field experiences, and feedback from farming communities and agricultural stakeholders — including farmers, FPOs, students, volunteers, NGO partners, and designated programme participants.",
  },
  {
    id: "3",
    order: 3,
    title: "Eligibility",
    body: [
      "You must be at least **18 years of age** and legally competent under applicable Indian law to register and use the Platform.",
      "In accordance with the Digital Personal Data Protection Act, 2023 (**DPDP Act, 2023**), individuals below 18 years of age are not permitted to register without verifiable parental or lawful guardian consent.",
    ].join("\n\n"),
  },
  {
    id: "4",
    order: 4,
    title: "User Accounts and Verification",
    body: [
      "You agree to provide accurate, complete, and up-to-date information during registration. Your registration details will be reviewed and verified by our team before full onboarding onto the Platform.",
      "Your account is personal and non-transferable. You are solely responsible for maintaining the confidentiality of your account and OTPs, and for all activities conducted under your account.",
    ].join("\n\n"),
  },
  {
    id: "5",
    order: 5,
    title: "Content You Submit",
    body: [
      "The questions, crop/pest/weed/disease records, agricultural information, voice recordings, photographs, and feedback you submit through AnnaDatha may be used for:",
      "- Agricultural research and analysis of farmers' concerns\n- Identification of local farming challenges and strengthening agricultural knowledge databases and FAQs\n- Agricultural planning, advisory improvement, and policy-related activities\n- AI model evaluation and development, subject to the consent and anonymisation safeguards in our Privacy Policy",
      "Personal information associated with your account is handled separately in accordance with our Privacy Policy.",
    ].join("\n\n"),
  },
  {
    id: "6",
    order: 6,
    title: "Moderation",
    body: [
      "ANNAM.AI uses automated checks and human moderation and reserves the right, at its sole discretion, to review, hold, request clarification on, modify, approve, reject, or remove any content submitted to the Platform, with or without prior notice.",
      "ANNAM.AI further reserves the right to suspend, restrict, or terminate a user's account or revoke active sessions in the event of a violation of these Terms or applicable platform policies.",
    ].join("\n\n"),
  },
  {
    id: "7",
    order: 7,
    title: "Prohibited Content and Account Termination",
    body: [
      "Users shall not use the Platform to:",
      "- Upload, submit, share, or distribute any obscene, vulgar, pornographic, sexually explicit, abusive, offensive, defamatory, misleading, or otherwise inappropriate content (text, images, or audio)\n- Engage in spam, impersonation, automated scraping, or malware uploads\n- Manipulate or abuse verification flows, rewards, or incentive programmes",
      "Violations may result in immediate content removal and suspension or permanent termination of your account without prior notice.",
    ].join("\n\n"),
  },
  {
    id: "8",
    order: 8,
    title: "Rewards and Incentives",
    body: [
      "Rewards and incentives offered through AnnaDatha, if any, are subject to the Platform's applicable policies, eligibility criteria, verification checks, and programme guidelines.",
      "Submitting content does not guarantee any reward or incentive. ANNAM.AI reserves the right to modify, suspend, or withdraw any reward or incentive programme in accordance with applicable laws and policies.",
    ].join("\n\n"),
  },
  {
    id: "9",
    order: 9,
    title: "Privacy and Data Security",
    body: [
      "ANNAM.AI Foundation acts as a **Data Fiduciary** under the DPDP Act, 2023. Your personal information — including your mobile number, registration details, email address, location and programme-required GPS coordinates, uploaded audio/images, bank/UPI payout details (where applicable), and device/session logs — is securely stored and used strictly for platform authentication, account management, and agricultural knowledge services.",
      "We do not sell your personal information. For complete details on how we collect, process, and protect your data, please refer to our Privacy Policy.",
    ].join("\n\n"),
  },
  {
    id: "10",
    order: 10,
    title: "Account Deletion",
    body: "You may withdraw consent and request deletion of your account and personal data at any time by contacting our support team. Upon a verified deletion request, your personal data will be erased or irreversibly anonymised in accordance with our Privacy Policy and applicable Indian data protection laws, subject to settlement of pending withdrawals and statutory retention requirements.",
  },
  {
    id: "11",
    order: 11,
    title: "Disclaimer and Limitation of Liability",
    body: [
      'The AnnaDatha Platform and its services are provided on an **"as is"** and **"as available"** basis to the extent permitted under applicable law. Information on the Platform is for informational and agricultural knowledge-building purposes only and does not constitute professional agronomic, veterinary, financial, or legal advice.',
      "Users are responsible for the accuracy and lawfulness of their submissions. To the maximum extent permitted under applicable law, ANNAM.AI Foundation shall not be liable for any direct, indirect, incidental, special, or consequential loss or damage arising from your use of, reliance upon, or inability to access the Platform or its content.",
    ].join("\n\n"),
  },
  {
    id: "12",
    order: 12,
    title: "Changes to the Terms of Service",
    body: "ANNAM.AI reserves the right to modify, amend, or update these Terms from time to time, subject to applicable laws. Revised Terms take effect from the date specified upon publication on the Platform. Material changes will be communicated through the Platform or another appropriate channel, and where applicable law requires separate notice or fresh consent, ANNAM.AI will obtain such consent separately.",
  },
  {
    id: "13",
    order: 13,
    title: "Contact",
    body: "For questions, support requests, or account deletion inquiries regarding these Terms of Service, please contact our support team at annam.ajrasakha@gmail.com or through the in-app support option.",
  },
];

export const DEFAULT_PRIVACY_TITLE = "Privacy Policy";
export const DEFAULT_PRIVACY_EFFECTIVE_DATE = new Date("2026-11-03T00:00:00.000Z");

export const DEFAULT_PRIVACY_SECTIONS: LegalDocumentSection[] = [
  {
    id: "1",
    order: 1,
    title: "Introduction",
    body: [
      '**ANNAM.AI Foundation** ("ANNAM.AI", "we", "us", or "our") operates the AnnaDatha web application ("Platform") and acts as a **Data Fiduciary** under the Digital Personal Data Protection Act, 2023 ("DPDP Act, 2023").',
      "This Privacy Policy explains what personal data we collect, why we collect it, how we use, share, secure, and retain it, and how you can exercise your statutory privacy rights. Where processing requires consent, we seek free, specific, informed, and unambiguous consent.",
    ].join("\n\n"),
  },
  {
    id: "2",
    order: 2,
    title: "Personal Data We Collect",
    body: [
      "Depending on the features you use, we collect the following categories of personal data:",
      "- **Registration & Profile Data:** Name, username, mobile number (for OTP authentication), verified email address, age, gender, preferred language, state/district/block/village, KVK affiliation, and stakeholder category details (farm/crops, student education, or FPO/NGO details).\n- **Agricultural Submissions & Media:** Questions, crop/weed/pest/disease records, programme advisories, photographs, voice recordings, feedback, and support reports.\n- **Payout Details (where applicable):** Bank account number/IFSC or UPI ID for eligible incentive disbursements.\n- **Precise GPS Location:** Collected only where required for specific field programmes (such as Anveshan submissions) with clear on-screen notice.\n- **Technical & Security Logs:** IP address, browser/device information, login timestamps, and essential local storage entries.",
    ].join("\n\n"),
  },
  {
    id: "3",
    order: 3,
    title: "How We Use Your Information",
    body: [
      "We process personal data strictly for specified lawful purposes under the DPDP Act, 2023:",
      "- Registering, verifying, and securing your user account\n- Authenticating access via mobile or email OTP\n- Receiving, transcribing, translating, and moderating agricultural submissions\n- Personalising content by location and preferred language\n- Administering eligible rewards and payouts\n- Responding to support tickets, inquiries, and grievances\n- Preventing fraud, spam, and platform abuse\n- Preparing anonymised agricultural research and policy insights, and complying with Indian law",
    ].join("\n\n"),
  },
  {
    id: "4",
    order: 4,
    title: "Agricultural Research and AI Development",
    body: [
      "Irreversibly anonymised or aggregated agricultural content may be used for agricultural research, policy planning, knowledge-base creation, and improving agricultural AI and speech systems.",
      "Where identifiable personal data or identifiable voice recordings are intended to be used for AI model training or fine-tuning beyond delivering the requested service, we will seek a **separate, clear, and optional consent choice** that you may decline or withdraw without losing access to core Platform services.",
    ].join("\n\n"),
  },
  {
    id: "5",
    order: 5,
    title: "Data Sharing and Authorised Data Processors",
    body: [
      "We do **not** sell or rent your personal data. We share data only with authorised Data Processors bound by contractual confidentiality and security obligations:",
      "- **Google Cloud:** Hosting infrastructure and private media storage\n- **BSNL & Plivo:** OTP SMS delivery\n- **SMTP / Email Providers:** Email OTPs and account verification notifications\n- **Sarvam AI & Authorised AI Services:** Speech-to-text, translation, and content scoring/classification\n- **Zoho Desk:** Support ticket management\n- **Razorpay / Authorised Verification Partners:** Payment verification and payouts (where applicable)\n- **Connected ANNAM.AI Agricultural Systems:** Integrated systems such as Ajrasakha and Anveshan, and statutory authorities where required by law",
    ].join("\n\n"),
  },
  {
    id: "6",
    order: 6,
    title: "Data Storage, Retention and Erasure",
    body: [
      "We retain personal data only as long as necessary for the specified purpose or as mandated by applicable Indian law:",
      "- **IT Rules, 2021:** 180-day retention of cancelled registration records and removed-content records where applicable\n- **CERT-In Directions:** Rolling 180-day retention of security and technical logs\n- **Financial & Tax Compliance:** Mandatory statutory retention where payouts occur",
      "We do not apply a blanket three-year post-deletion retention period. Upon a verified deletion request or consent withdrawal, personal data is erased or irreversibly anonymised unless legally required to be retained.",
    ].join("\n\n"),
  },
  {
    id: "7",
    order: 7,
    title: "Data Security Safeguards and Breach Notification",
    body: [
      "ANNAM.AI implements reasonable technical and organisational safeguards under Section 8 of the DPDP Act, 2023, including:",
      "- HTTPS encryption in transit and server-side storage encryption\n- Hashed OTPs and single-session controls\n- Strict role-based access control (RBAC) and time-limited signed URLs for private media\n- Comprehensive security and access audit logging",
      "In the event of a personal data breach, ANNAM.AI will take prompt remedial action and notify the **Data Protection Board of India** and affected Data Principals as required under the DPDP Act, 2023.",
    ].join("\n\n"),
  },
  {
    id: "8",
    order: 8,
    title: "Your Rights and Duties Under the DPDP Act, 2023",
    body: [
      "As a Data Principal, you have the following statutory rights:",
      "- **Right to Access (Section 11):** Obtain a summary of your personal data and how it is processed or shared.\n- **Right to Correction & Erasure (Section 12):** Correct, complete, update, or erase your personal data.\n- **Right to Withdraw Consent (Section 6):** Withdraw consent for consent-based processing at any time.\n- **Right to Grievance Redressal (Section 13):** Lodge a grievance with our Grievance Officer prior to approaching the Data Protection Board of India.\n- **Right to Nominate (Section 14):** Nominate another individual to exercise your rights in the event of death or incapacity.",
      "You are also expected to furnish authentic information and comply with Data Principal duties under Section 15 of the DPDP Act, 2023.",
    ].join("\n\n"),
  },
  {
    id: "9",
    order: 9,
    title: "Cookies and Local Storage",
    body: "AnnaDatha primarily uses essential browser local storage and session storage to maintain authenticated sessions, remember language and theme preferences, and preserve form drafts. External embedded tools (such as Zoho Desk support tickets) may set their own essential security cookies. Any future optional analytics will be subject to clear notice and preference controls.",
  },
  {
    id: "10",
    order: 10,
    title: "Children's Privacy",
    body: "AnnaDatha is intended strictly for adult users aged **18 years and above**. Under Section 9 of the DPDP Act, 2023, we do not knowingly collect or process personal data of children under 18 without verifiable parental or lawful guardian consent, and we do not engage in behavioural tracking or targeted advertising directed at children.",
  },
  {
    id: "11",
    order: 11,
    title: "Changes to This Policy",
    body: "We may update this Privacy Policy periodically to reflect changes in our Platform, practices, or legal requirements. Material changes will be communicated through the Platform or another appropriate channel with an updated Effective Date. Where fresh consent is legally required, we will obtain it separately before applying the change.",
  },
  {
    id: "12",
    order: 12,
    title: "Contact and Grievance Officer",
    body: [
      "For privacy questions, Data Principal rights requests (access, correction, erasure, consent withdrawal, or nomination), or grievances, please contact **ANNAM.AI Foundation** at annam.ajrasakha@gmail.com.",
      "Please include your registered mobile number or username and a brief description of your request — **never share your OTP**.",
    ].join("\n\n"),
  },
];
