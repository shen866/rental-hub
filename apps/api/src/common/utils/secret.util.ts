import { createHash, timingSafeEqual } from 'node:crypto';

/** 以固定长度散列比较秘密，避免直接相等比较与长度分支。 */
export function secretsEqual(actual: string | undefined, expected: string) {
  const actualDigest = createHash('sha256')
    .update(actual ?? '')
    .digest();
  const expectedDigest = createHash('sha256').update(expected).digest();
  return timingSafeEqual(actualDigest, expectedDigest);
}

export function hasSecretComplexity(value: string | undefined): boolean {
  if (!value) return false;
  const secret = value.trim();
  const commonValues = new Set([
    'password',
    'changeme',
    'postgres',
    'rental-hub-example-signing-key-for-development-only',
  ]);
  return (
    secret.length >= 32 &&
    new Set(secret).size >= 8 &&
    !commonValues.has(secret.toLowerCase())
  );
}
