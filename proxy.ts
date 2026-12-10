import createIntlMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { USER_COOKIE } from './lib/auth/constants';
import { isLocalNetworkAddress } from './lib/net/local-network';

const intlMiddleware = createIntlMiddleware(routing);

/** Next.js fills this in from the connection when the client did not send one. */
function clientAddress(request: NextRequest): string | null {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
}

export function proxy(request: NextRequest) {
  // No passwords, so only this computer and the home network may use the app.
  // A second line of defence only: a client can forge X-Forwarded-For. The
  // real protection is where the server listens (package.json: `start` on
  // 127.0.0.1, `start:lan` on IPv4 behind the router's NAT).
  const address = clientAddress(request);
  if (address && !isLocalNetworkAddress(address)) {
    return new NextResponse('LingoFlow only serves this computer and its local network.', {
      status: 403,
    });
  }

  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/api/')) return NextResponse.next();

  const pathWithoutLocale = pathname.replace(/^\/(en|zh|ja)/, '') || '/';
  const isProtected = ['/dashboard', '/video'].some((p) => pathWithoutLocale.startsWith(p));
  const locale = pathname.match(/^\/(en|zh|ja)/)?.[1] ?? routing.defaultLocale;

  // Pick a user first (the start page). Whether the id is still valid is
  // checked by the pages themselves, which can read the database.
  if (isProtected && !request.cookies.get(USER_COOKIE)?.value) {
    return NextResponse.redirect(new URL(`/${locale}/`, request.url));
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: ['/((?!_next|.*\\..*).*)'],
};
