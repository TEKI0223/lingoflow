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
};

export default withNextIntl(nextConfig);
