import type { NextConfig } from 'next';

// Public routing identifiers only. Keep credentials out of Next's build-time env.
const productionPush = process.env.VERCEL_ENV === 'production' &&
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') === 'https://mailpulse-omega.vercel.app' &&
  !process.env.GMAIL_PUBSUB_TOPIC && !process.env.GMAIL_PUSH_SUBSCRIPTION &&
  !process.env.GMAIL_PUSH_IDENTITY;

const nextConfig: NextConfig = {
  transpilePackages: ['@mailpulse/shared'],
  reactStrictMode: true,
  ...(productionPush ? {
    env: {
      GMAIL_PUBSUB_TOPIC: 'projects/buoyant-song-518205-t3/topics/mailpulse-gmail',
      GMAIL_PUSH_SUBSCRIPTION: 'projects/buoyant-song-518205-t3/subscriptions/mailpulse-gmail-push',
      GMAIL_PUSH_IDENTITY: 'mailpulse-gmail-push@buoyant-song-518205-t3.iam.gserviceaccount.com',
    },
  } : {}),
};

export default nextConfig;
