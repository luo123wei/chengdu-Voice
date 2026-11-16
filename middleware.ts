import { NextRequest, NextResponse } from 'next/server';

const SESSION_COOKIE = 'sessionId';
const SESSION_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export async function middleware(request: NextRequest) {
  const { pathname, hostname } = request.nextUrl;

  if (hostname === 'voiceculture.world') {
    const url = request.nextUrl;
    return NextResponse.redirect(
      `https://www.voiceculture.world${url.pathname}${url.search}`,
      301
    );
  }

  const blogIdPattern = /^\/blog\/blog-\d+$/;
  if (blogIdPattern.test(pathname)) {
    const id = pathname.replace('/blog/', '');
    try {
      const res = await fetch(`${request.nextUrl.origin}/api/blogs/${id}`);
      if (res.ok) {
        const post = await res.json();
        if (post?.slug) {
          return NextResponse.redirect(`${request.nextUrl.origin}/blog/${post.slug}`, 301);
        }
      }
    } catch {}
  }

  // Give every browser a stable session id so analytics can count unique
  // visitors. Without this, blog/product view events carry a null session id
  // and the UV metrics collapse to zero.
  const existingSession = request.cookies.get(SESSION_COOKIE)?.value;
  if (!existingSession) {
    const sessionId = crypto.randomUUID();
    // Also expose it to this same render, not just the next request.
    const requestHeaders = new Headers(request.headers);
    const priorCookie = requestHeaders.get('cookie');
    requestHeaders.set(
      'cookie',
      priorCookie ? `${priorCookie}; ${SESSION_COOKIE}=${sessionId}` : `${SESSION_COOKIE}=${sessionId}`,
    );
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.cookies.set(SESSION_COOKIE, sessionId, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: SESSION_MAX_AGE,
    });
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/',
    '/blog/:path*',
    '/shop/:path*',
    '/about/:path*',
    '/free-sounds/:path*',
    '/checkout/:path*',
    '/account/:path*',
  ],
};
