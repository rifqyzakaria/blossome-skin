import { createBrowserClient } from '@supabase/ssr';
import { createTimedFetch, SUPABASE_AUTH_COOKIE_NAME } from './fetch';

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && url.trim().length > 0 && anonKey && anonKey.trim().length > 0);
}

export function createBrowserSupabaseClient() {
  if (browserClient) {
    return browserClient;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url || !anonKey) {
    throw new Error('Supabase environment variables are not configured.');
  }
  browserClient = createBrowserClient(url, anonKey, {
    cookieOptions: {
      name: SUPABASE_AUTH_COOKIE_NAME,
    },
    global: {
      fetch: createTimedFetch(10_000),
    },
  });
  return browserClient;
}
