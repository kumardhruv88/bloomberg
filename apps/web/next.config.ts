import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@kuber/core', '@kuber/ui'],
  poweredByHeader: false,
};

export default nextConfig;
