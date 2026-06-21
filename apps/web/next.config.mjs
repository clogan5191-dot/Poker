/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    typedRoutes: true
  },
  transpilePackages: ['@poker/engine', '@poker/shared', '@poker/ui']
};

export default nextConfig;