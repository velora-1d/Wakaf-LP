import { defineMiddleware } from 'astro:middleware';
import { verifySessionToken } from './lib/auth';

export const onRequest = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  const pathname = url.pathname;

  // Only protect admin routes
  if (pathname.startsWith('/admin')) {
    const sessionCookie = context.cookies.get('gvf_admin_session')?.value;
    const user = sessionCookie ? verifySessionToken(sessionCookie) : null;

    // If accessing login page
    if (pathname === '/admin/login') {
      if (user) {
        // Already logged in, redirect to dashboard
        return context.redirect('/admin');
      }
      return next();
    }

    // Accessing protected admin pages
    if (!user) {
      return context.redirect(`/admin/login?redirect=${encodeURIComponent(pathname)}`);
    }

    // Attach user to locals
    (context.locals as any).adminUser = user;
  }

  const response = await next();

  // Long-lived immutable caching for static assets (improves repeat load & Pingdom Expires grade)
  const isImmutableAsset =
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/assets/') ||
    pathname === '/footer-bg.webp' ||
    pathname === '/favicon.webp' ||
    pathname === '/logo-gvf-3d.png';

  const isPrivateRoute =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/kontribusi/checkout');

  if (response.status === 200) {
    if (isImmutableAsset && !response.headers.has('Cache-Control')) {
      response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (isImmutableAsset && response.headers.get('Cache-Control') === 'public, max-age=0') {
      response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (isPrivateRoute) {
      response.headers.set('Cache-Control', 'private, no-store');
    }
  }

  return response;
});
