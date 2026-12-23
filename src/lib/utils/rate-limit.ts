/**
 * Sliding-window in-memory rate limiter for authentication & password reset endpoints
 * (ISO/IEC 27001 access control hardening).
 */
interface BucketEntry {
  timestamps: number[];
}

const MAX_BUCKETS = 4096;
const buckets = new Map<string, BucketEntry>();

function pruneBuckets(cutoff: number): void {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [k, entry] of buckets) {
    if (entry.timestamps.every((ts) => ts <= cutoff)) {
      buckets.delete(k);
    }
  }
  if (buckets.size >= MAX_BUCKETS) {
    const toRemove = Math.ceil(MAX_BUCKETS * 0.2);
    let removed = 0;
    for (const k of buckets.keys()) {
      buckets.delete(k);
      removed += 1;
      if (removed >= toRemove) break;
    }
  }
}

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
  pruneBuckets(cutoff);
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
