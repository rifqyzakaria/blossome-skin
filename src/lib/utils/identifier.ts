/**
 * Normalization helpers for multi-identifier login (username, email, phone).
 */

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
}

export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (!digitsOnly) return '';
  if (digitsOnly.startsWith('62') && digitsOnly.length >= 9) {
    return `0${digitsOnly.slice(2)}`;
  }
  if (digitsOnly.startsWith('8') && digitsOnly.length >= 8) {
    return `0${digitsOnly}`;
  }
  return digitsOnly;
}

export function buildDefaultUsername(email: string, fullName?: string): string {
  const emailLocal = email.split('@')[0] ?? '';
  const fromEmail = normalizeUsername(emailLocal);
  if (fromEmail.length >= 3) return fromEmail;
  const fromName = normalizeUsername((fullName ?? '').replace(/\s+/g, '.'));
  if (fromName.length >= 3) return fromName;
  return 'user';
}
