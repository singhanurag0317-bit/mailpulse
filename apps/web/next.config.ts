import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@mailpulse/shared'],
  reactStrictMode: true,
};

export default nextConfig;
