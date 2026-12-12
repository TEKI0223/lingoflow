import { hostname, networkInterfaces } from 'node:os';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

/** This Mac's own LAN addresses and .local name, so `npm run dev:lan` works from other devices even after DHCP hands out a new IP. */
function lanOrigins(): string[] {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a!.address);
  const name = hostname().replace(/\.local$/, '');
  return [...addresses, `${name}.local`];
}

const nextConfig: NextConfig = {
  allowedDevOrigins: lanOrigins(),
  // The installed app builds each version into its own folder (scripts/app), so a new build never
  // touches the one being served; a verification build can use another folder the same way.
  distDir: process.env.LINGOFLOW_DIST_DIR || '.next',
};

export default withNextIntl(nextConfig);
