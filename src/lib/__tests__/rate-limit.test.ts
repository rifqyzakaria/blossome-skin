import { describe, expect, it } from 'vitest';
import { checkRateLimit } from '@/lib/utils/rate-limit';

describe('checkRateLimit', () => {
  it('blocks attempts exceeding maxAttempts within the window', () => {
    const key = `test-block-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('prunes old keys when exceeding max bucket capacity', () => {
    const prefix = `prune-${Date.now()}-`;
    for (let i = 0; i < 4200; i += 1) {
      const res = checkRateLimit(`${prefix}${i}`, 5, 60_000);
      expect(res.allowed).toBe(true);
    }
  });
});
