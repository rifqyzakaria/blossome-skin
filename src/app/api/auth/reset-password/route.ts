import { NextResponse, type NextRequest } from 'next/server';
import { checkRateLimit } from '@/lib/utils/rate-limit';

export async function POST(request: NextRequest) {
  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const rate = checkRateLimit(`reset-password:${clientIp}`, 6, 60_000);

  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Batas permintaan reset password tercapai. Tunggu ${rate.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSeconds) },
      },
    );
  }

  return NextResponse.json({
    ok: true,
    remainingAttempts: rate.remaining,
  });
}
