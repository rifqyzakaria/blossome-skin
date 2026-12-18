import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  createTimedFetch,
  getServerSupabaseUrl,
  hasSupabaseAuthCookie,
  SUPABASE_AUTH_COOKIE_NAME,
} from './fetch';

type CookieEntry = {
  name: string;
  value: string;
  options: CookieOptions;
};

function redirectNoStore(url: URL): NextResponse {
  const res = NextResponse.redirect(url);
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res;
}

export async function updateSupabaseSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = getServerSupabaseUrl();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

  if (!url || !anonKey) {
    // Local Demo Mode: pass through cleanly
    return response;
  }

  const pathname = request.nextUrl.pathname;
  const isProtected =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/appointment') ||
    pathname.startsWith('/transaction') ||
    pathname.startsWith('/staff-fees') ||
    pathname.startsWith('/reports') ||
    pathname.startsWith('/master') ||
    pathname.startsWith('/users') ||
    pathname.startsWith('/settings');

  const hasAuthCookie = hasSupabaseAuthCookie(request.cookies.getAll());

  if (!hasAuthCookie) {
    if (isProtected) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return redirectNoStore(loginUrl);
    }
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookieOptions: {
      name: SUPABASE_AUTH_COOKIE_NAME,
    },
    global: {
      fetch: createTimedFetch(3500),
    },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieEntry[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (
      error &&
      (error.name === 'AuthRetryableFetchError' ||
        (typeof error.status === 'number' && (error.status === 0 || error.status >= 500)))
    ) {
      return response;
    }

    if (!user && isProtected) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return redirectNoStore(loginUrl);
    }

    if (user && pathname === '/login') {
      const dashUrl = request.nextUrl.clone();
      dashUrl.pathname = '/dashboard';
      return redirectNoStore(dashUrl);
    }
  } catch {
    // Transient outage / restart timeout: let client shell load and recover smoothly
    return response;
  }

  return response;
}
