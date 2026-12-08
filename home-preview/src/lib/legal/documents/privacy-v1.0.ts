/** Draft Privacy Policy v1.0 — not binding until activated in Supabase. */

export const PRIVACY_V1 = {
  documentType: "privacy" as const,
  version: "1.0",
  title: "FairCard Privacy Policy",
  effectiveDateLabel: "To be confirmed upon activation",
  lastUpdatedLabel: "December 7, 2026 (draft for review)",
  statusLabel: "DRAFT — pending owner approval",
  contactEmail: "admin@faircardgolf.com",
  website: "https://faircardgolf.com",
  sections: [
    {
      number: "1",
      title: "Introduction",
      body: `This Privacy Policy describes how FairCard ("FairCard," "we," "us") handles information in connection with the FairCard website, Manager Hub, Live TV Standings, APIs, and planned golfer mobile experiences. This document is a draft for review based on FairCard's current product behavior. It becomes the active policy when FairCard activates this version.`,
    },
    {
      number: "2",
      title: "Information We Collect Today",
      body: `Depending on how you use FairCard, we may process: manager names/usernames; email addresses; course/clubhouse names and profiles; permanent clubhouse IDs and join codes; staff roles and invitations; league and tournament configuration; golfer names and Permanent Player Codes managed by clubhouses; scores, scorecards, handicaps labeled as FairCard Handicap, standings, and results; activity/notification records; session cookies for Manager Hub login; and first-party analytics events such as page views and form submits (path and event type). Contact form submissions may include the details you choose to send.`,
    },
    {
      number: "3",
      title: "Planned or Future Information",
      body: `Future features may include golfer subscription/billing metadata via app stores, additional personal statistics in a golfer app, and location or GPS-assisted features if implemented. Those features are not claimed as currently active. When launched, FairCard will update this Policy and related disclosures.`,
    },
    {
      number: "4",
      title: "Why We Collect Information",
      body: `We use information to operate Manager Hub and competition tools; authenticate managers; verify emails; isolate clubhouse data; run leagues/tournaments/scoring/standings/results/TV displays; send transactional emails (for example verification or form confirmations); improve reliability using limited analytics; and respond to support requests.`,
    },
    {
      number: "5",
      title: "How Information Is Used",
      body: `Clubhouse managers and authorized staff can access competition and roster data for their authorized clubhouse only. Scores and names may appear on standings, results pages, and clubhouse television displays when managers enable those features. FairCard does not use Manager Hub acceptance of Terms as marketing consent.`,
    },
    {
      number: "6",
      title: "Who Can Access Information",
      body: `Access is limited to: you (for your account); authorized staff of your clubhouse according to role permissions; FairCard systems using server-side service credentials; and subprocessors that host or deliver the Services (for example database/hosting and email providers). Public TV/result links intentionally show competition results without Manager Hub login and must not expose private emails, billing, or credentials.`,
    },
    {
      number: "7",
      title: "Sharing and Displays",
      body: `Competition participation inherently shares names, scores, and placements with other participants and viewers of authorized displays. Managers control when Live TV or shared result links are created. FairCard does not sell personal information.`,
    },
    {
      number: "8",
      title: "Third-Party Providers",
      body: `FairCard currently relies on infrastructure such as Supabase for database storage, hosting providers for the web application (for example Vercel in typical deployments), and Resend for transactional email where configured. Providers process data under their own terms and security controls. Exact subprocessors may change as FairCard's infrastructure evolves.`,
    },
    {
      number: "9",
      title: "Cookies and Sessions",
      body: `Manager Hub uses an HTTP-only session cookie to keep you signed in. We may use limited first-party analytics events. FairCard does not currently document a complex advertising cookie stack; if tracking practices expand, this Policy will be updated.`,
    },
    {
      number: "10",
      title: "Data Retention",
      body: `Competition, scoring, handicap history, audit, and acceptance records may be retained to preserve competition integrity and security. Exact retention schedules are not exhaustively fixed in this draft; FairCard will refine retention practices over time and may retain information as required by law or legitimate operational needs.`,
    },
    {
      number: "11",
      title: "Account Deletion and Requests",
      body: `You may request account closure or personal data access/correction by emailing admin@faircardgolf.com. Some competition records may need to remain for historical results integrity after account closure. FairCard will respond to privacy requests consistent with applicable law.`,
    },
    {
      number: "12",
      title: "Security Practices",
      body: `FairCard uses server-side authentication, hashed passwords, email verification for managers, clubhouse ID isolation, role checks, and Row Level Security patterns in Supabase. No system is perfectly secure. FairCard does not make unsupported claims about encryption scope or certifications in this draft.`,
    },
    {
      number: "13",
      title: "Children's Privacy",
      body: `Manager Hub accounts are intended for adults managing golf operations. FairCard does not knowingly create manager accounts for children. Competition rosters may include junior golfers entered by authorized managers; managers should only enter information they are authorized to manage.`,
    },
    {
      number: "14",
      title: "Privacy Rights",
      body: `Depending on where you live, you may have rights to access, correct, delete, or restrict certain personal data, or to appeal a decision, subject to applicable law. Contact admin@faircardgolf.com to exercise rights. This draft does not claim specific GDPR/CCPA certification status.`,
    },
    {
      number: "15",
      title: "Policy Changes",
      body: `FairCard may update this Privacy Policy with a new version and date. Material changes will be posted on this page. Acceptance of Terms may be required separately when Terms change; Privacy Policy updates are acknowledged through notice and, where required, additional consent mechanisms.`,
    },
    {
      number: "16",
      title: "Contact",
      body: `Privacy requests and questions: admin@faircardgolf.com. Website: https://faircardgolf.com. Legal entity name, mailing address, and designated privacy officer details will be confirmed in the binding published version and are not invented here.`,
    },
  ],
};

export function privacyPlainText(): string {
  return [
    `${PRIVACY_V1.title} (Version ${PRIVACY_V1.version})`,
    `Status: ${PRIVACY_V1.statusLabel}`,
    `Effective: ${PRIVACY_V1.effectiveDateLabel}`,
    `Last updated: ${PRIVACY_V1.lastUpdatedLabel}`,
    "",
    ...PRIVACY_V1.sections.map(
      (s) => `${s.number}. ${s.title}\n\n${s.body}`
    ),
  ].join("\n\n");
}
