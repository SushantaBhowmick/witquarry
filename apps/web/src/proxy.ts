import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { publicDetailPage, publicResourceExists } from './lib/public/exists';

const intl = createMiddleware(routing);

/**
 * Unknown, unpublished or otherwise private articles, authors, categories and topics are
 * rewritten to the static not-found page here. A not-found raised while a dynamic page streams
 * would already have sent status 200; this way crawlers and readers get a real 404.
 */
export default async function proxy(request: NextRequest) {
  const page = publicDetailPage(request.nextUrl.pathname);
  if (
    page &&
    (routing.locales as readonly string[]).includes(page.locale) &&
    (await publicResourceExists(page.kind, page.key)) === false
  ) {
    return NextResponse.rewrite(new URL(`/${page.locale}/not-found`, request.url), { status: 404 });
  }
  return intl(request);
}

export const config = {
  matcher: '/((?!api|trpc|_next|_vercel|.*\\..*).*)',
};
