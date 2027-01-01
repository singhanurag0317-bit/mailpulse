import { Policy } from '../Policy';

export const metadata = { title: 'Terms of service | MailPulse', description: 'Terms for the private MailPulse workspace and public sample inbox.' };

export default function Terms() {
  return (
    <Policy title="Terms of service">
      <p>These terms cover the MailPulse website and Android app operated by Anurag Singh. The on-device workspace saves applications and reminders in your browser. Clearing browser storage removes those records. The sample inbox is open to visitors and uses fictional content. The original shared workspace is reserved for its authorized owner. The separate member beta provides individual workspaces. Use your own Google account and sign out on shared devices.</p>
      <h2>Access and responsible use</h2>
      <p>Only connect Gmail accounts you are authorized to manage together. Keep the workspace access key private, secure your devices and lock the workspace after use. Do not use MailPulse to access another person’s mail without permission, distribute spam or interfere with the service.</p>
      <h2>Actions in Gmail</h2>
      <p>Gmail access requires a separate permission. If you enable mail actions, sending, replying, forwarding, changing labels and moving messages to trash can affect your actual Google account. Check the selected mailbox, recipients, message and attachments before sending. Follow the terms and usage limits that apply to your Google account.</p>
      <h2>Alerts, dates and availability</h2>
      <p>Message ranking, extracted dates and application suggestions can be wrong. Check the original message before acting on a deadline. Sync and alerts depend on network access, Google authorization, device settings and service availability. Delivery can be delayed or interrupted.</p>
      <h2>Ending access</h2>
      <p>You can stop using MailPulse, disconnect accounts and revoke Google access at any time. The <a href="/privacy">privacy policy</a> explains what data remains and how to request deletion.</p>
    </Policy>
  );
}

