import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasSupabaseAuthCookie,
  SUPABASE_AUTH_COOKIE_NAME,
} from '@/lib/supabase/fetch';
import { updateSupabaseSession } from '@/lib/supabase/middleware';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Supabase Auth Cookie Consistency & Redirect Safety', () => {
  it('matches unified exact and chunked auth cookies while ignoring mismatched URL-derived names', () => {
    expect(SUPABASE_AUTH_COOKIE_NAME).toBe('sb-blossome-auth-token');

    expect(
      hasSupabaseAuthCookie([{ name: 'sb-blossome-auth-token' }]),
    ).toBe(true);
    expect(
      hasSupabaseAuthCookie([{ name: 'sb-blossome-auth-token.0' }]),
    ).toBe(true);
    expect(
      hasSupabaseAuthCookie([{ name: 'sb-blossome-auth-token.1' }]),
    ).toBe(true);

    // Mismatched legacy/host-derived cookies must not trigger false positives
    expect(
      hasSupabaseAuthCookie([{ name: 'sb-api-auth-token' }]),
    ).toBe(false);
    expect(
      hasSupabaseAuthCookie([{ name: 'sb-192-auth-token' }]),
    ).toBe(false);
    expect(hasSupabaseAuthCookie([])).toBe(false);
  });

  it('redirects unauthenticated /dashboard requests to /login with no-store cache headers and zero network calls', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://api.blossome-skin.web.id');
    vi.stubEnv('SUPABASE_INTERNAL_URL', 'http://192.168.2.25:8000');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');

    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const req = new NextRequest('https://blossome-skin.web.id/dashboard');
    const res = await updateSupabaseSession(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://blossome-skin.web.id/login');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uses the shared SUPABASE_AUTH_COOKIE_NAME across browser, server, and middleware clients', () => {
    const root = process.cwd();
    const files = [
      'src/lib/supabase/client.ts',
      'src/lib/supabase/server.ts',
      'src/lib/supabase/middleware.ts',
    ];

    for (const rel of files) {
      const content = readFileSync(resolve(root, rel), 'utf8');
      expect(content).toContain('SUPABASE_AUTH_COOKIE_NAME');
      expect(content).toContain('cookieOptions');
    }
  });
});
