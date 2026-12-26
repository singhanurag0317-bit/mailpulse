import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { WorkspaceTheme } from '../components/WorkspaceTheme';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  // Public Search Console proof scoped to the owner's production deployment.
  verification: process.env.VERCEL_ENV === 'production' &&
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') === 'https://mailpulse-omega.vercel.app'
    ? { google: 'cG9AQUznjiUFNaWFAMVGpgYB9MvbQj1-8R3l6-4wxWE' }
    : undefined,
  title: 'MailPulse — Unified Email Inbox',
  description:
    'Simple, free unified Gmail dashboard for important mail, jobs, interviews, and work.',
};

export const viewport: Viewport = {
  themeColor: '#fafafa',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased overflow-hidden bg-canvas text-ink">
        <WorkspaceTheme>{children}</WorkspaceTheme>
      </body>
    </html>
  );
}
