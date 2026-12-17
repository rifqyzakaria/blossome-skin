/**
 * Sliding-window in-memory rate limiter for authentication & password reset endpoints
 * (ISO/IEC 27001 access control hardening).
 */
interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  maxAttempts: number = 8,
  windowMs: number = 60_000,
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = buckets.get(key)?.timestamps ?? [];
  const valid = existing.filter((ts) => ts > cutoff);

  if (valid.length >= maxAttempts) {
    const oldest = valid[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: valid });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  valid.push(now);
  buckets.set(key, { timestamps: valid });

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - valid.length),
    retryAfterSeconds: 0,
  };
}
