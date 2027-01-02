import { Policy } from '../Policy';

export const metadata = { title: 'Privacy policy | MailPulse', description: 'How MailPulse uses, stores and deletes Gmail and notification data.' };

export default function Privacy() {
  return (
    <Policy title="Privacy policy">
      <h2>On-device workspace</h2>
      <p>MailPulse processes pasted email text in your browser. It does not upload or save that text. Your application records, notes and reminders stay in this browser’s storage. Anyone with access to this browser profile may see them. Delete individual entries or clear this site’s data to remove them. Exported copies remain on your device. Opening a calendar link shares the selected reminder details with Google.</p>
      <h2>Member beta</h2>
      <p>The beta keeps each member’s applications, reminders, priority rules and snoozes in a separate account in Supabase. Google sign-in provides your profile and email. Your browser stores your sign-in session. You can separately allow read-only Gmail access for the current tab. You can optionally allow Gmail modification for this tab. This lets MailPulse send messages you confirm, change labels, archive messages and move them to Trash. Messages and attachments go directly between your browser and Google. Your browser ranks loaded messages using their content and Gmail labels. Saved priority rules can include sender addresses, domains and keywords. Snoozing stores the Gmail message ID and wake time in Supabase. Expired snoozes disappear from the list and their records may remain until account removal. Calendar links share event details with Google when opened. Reloading clears this mailbox connection and unsent drafts. Background access remains read only.</p>
      <p>If you turn on background checks, MailPulse stores an encrypted Google credential and a mailbox change number in Supabase. Vercel processes mailbox changes. If you enable previews, MailPulse stores an encrypted browser subscription and sends encrypted message excerpts through your browser’s push service. Previews may appear on your lock screen. Background checks continue after sign-out. Choose Stop checks and alerts to remove those credentials and the subscription from the active database. You can also revoke access through Google Account connections.</p>
      <p>Delete tracker entries, priority rules and reminders in the workspace or contact the operator for account removal. The following shared workspace details apply only to the owner version.</p>
      <h2>Owner workspace</h2>
      <p>MailPulse is a personal email workspace for web and Android operated by Anurag Singh. All connected accounts share one workspace. Anyone with access to it can read and act on mail across those accounts.</p>
      <h2>What Google shares and why</h2>
      <p>When you connect an account, Google provides identity information, including your email address, and authorization tokens. MailPulse uses these tokens to sync in the background and perform actions you request. You enter your Google password only with Google.</p>
      <p>MailPulse reads Gmail messages to display conversations, rank mail using rules, identify dates and help track applications. It uses permission to modify Gmail for actions such as marking messages read, starring, archiving and moving mail to trash. Send permission lets you compose, reply and forward messages, including attachments, to recipients you choose.</p>
      <h2>What MailPulse stores</h2>
      <p>The server stores account details, encrypted refresh tokens, sync checkpoints and a searchable thread cache in Supabase. The cache includes sender and recipient details, subjects, message excerpts, dates, labels, attachment information, extracted events and priority scores. The service processes message bodies and retrieves attachment content when requested.</p>
      <p>MailPulse also stores saved rules, reminders, application records, notes and registered notification devices. The website uses a session cookie for access and local storage for your theme preference.</p>
      <h2>Service providers and notification previews</h2>
      <p>Vercel hosts the web app and processes requests. Supabase stores workspace data and schedules sync checks. Google Pub/Sub relays mailbox changes, including an account address and history identifier. GitHub Actions can trigger backup checks. Hosting and scheduling providers may retain operational logs.</p>
      <p>When you enable Android alerts, MailPulse stores a device token and sends it to Firebase Cloud Messaging with alert details. New mail alerts can include the sender, mailbox label, subject and message preview. These may appear on a locked screen. Use Android notification settings to hide previews or disable alerts in MailPulse.</p>
      <h2>Limits on use</h2>
      <p>MailPulse uses Google data to provide and support the email features described here. It does not sell Google user data, use it for advertising or use it to train general-purpose AI models. MailPulse’s use and transfer of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including its Limited Use requirements.</p>
      <h2>Retention and deletion</h2>
      <p>MailPulse retains account data while connected. Choose Disconnect in account management to remove the account, its saved refresh token and linked cached threads from the active database. This leaves the original messages in Gmail. To revoke Google authorization, remove MailPulse from <a href="https://myaccount.google.com/connections">Google Account connections</a>. Revocation alone leaves cached data in MailPulse.</p>
      <p>Separate records such as reminders, application history and rules can remain until deleted. Disable alerts on each registered phone to remove its registration. Contact the operator to request removal of remaining records. Backup copies and service logs may persist until the providers rotate them out.</p>
    </Policy>
  );
}

