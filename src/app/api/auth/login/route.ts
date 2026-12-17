import { NextResponse, type NextRequest } from 'next/server';
import { LoginSchema } from '@/lib/schemas';
import { checkRateLimit } from '@/lib/utils/rate-limit';

export async function POST(request: NextRequest) {
  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const rate = checkRateLimit(`login:${clientIp}`, 10, 60_000);

  if (!rate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Terlalu banyak percobaan login. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSeconds) },
      },
    );
  }

  try {
    const body: unknown = await request.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Payload login tidak valid.',
        },
        { status: 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      remainingAttempts: rate.remaining,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Permintaan tidak valid.' },
      { status: 400 },
    );
  }
}
