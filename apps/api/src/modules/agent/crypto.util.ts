import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** 加密值前缀：用于识别数据库中已加密的字段（兼容历史明文） */
const ENCRYPTED_PREFIX = 'enc:v1:';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // GCM 推荐 12 字节 IV
const KEY_LENGTH = 32; // AES-256

const logger = new Logger('ProviderCrypto');

let cachedKey: Buffer | null = null;

/** 从环境变量解析 32 字节对称密钥；未配置 ENCRYPTION_KEY 时回退到 JWT_SECRET 并告警 */
export function resolveEncryptionKey(configService: ConfigService): Buffer {
  if (cachedKey) return cachedKey;

  const raw =
    configService.get<string>('app.encryptionKey') ??
    configService.get<string>('app.jwtSecret') ??
    'dev-only-encryption-key-rental-hub-example-signing-key-for-development-only';

  if (!configService.get<string>('app.encryptionKey')) {
    logger.warn(
      '未配置 ENCRYPTION_KEY，回退使用 JWT_SECRET 派生密钥。生产环境请配置独立的 ENCRYPTION_KEY（建议 32 字节随机串）。',
    );
  }

  // 通过 SHA-256 派生固定 32 字节密钥，避免输入长度限制
  cachedKey = createHash('sha256').update(raw).digest().subarray(0, KEY_LENGTH);
  return cachedKey;
}

/** 仅用于单元测试：重置缓存以便注入不同 env */
export function __resetEncryptionKeyCacheForTests(): void {
  cachedKey = null;
}

/** 判断字段是否已被加密 */
export function isEncrypted(value: string | null | undefined): boolean {
  return !!value && value.startsWith(ENCRYPTED_PREFIX);
}

/** 加密明文：返回 `enc:v1:<iv>:<tag>:<ciphertext>`（全部 base64） */
export function encryptSecret(plain: string, key: Buffer): string {
  if (!plain) return plain;
  if (isEncrypted(plain)) return plain; // 幂等：已加密则原样返回

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString('base64')}:${tag.toString(
    'base64',
  )}:${ciphertext.toString('base64')}`;
}

/** 解密：输入 `enc:v1:...` 返回明文；输入明文则原样返回（兼容历史数据） */
export function decryptSecret(
  value: string | null | undefined,
  key: Buffer,
): string {
  if (!value) return '';
  if (!isEncrypted(value)) return value; // 兼容历史明文

  const payload = value.slice(ENCRYPTED_PREFIX.length);
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('加密字段格式不正确，无法解密');
  }
  const [ivB64, tagB64, dataB64] = parts;
  try {
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]);
    return plain.toString('utf8');
  } catch (error) {
    throw new Error(
      `解密失败：${error instanceof Error ? error.message : 'unknown error'}`,
    );
  }
}

/** apiKey 脱敏：仅保留末 4 位（在解密后调用） */
export function maskApiKey(plainOrEnc: string, key: Buffer): string {
  const plain = decryptSecret(plainOrEnc, key);
  if (plain.length <= 4) return '****';
  return `****${plain.slice(-4)}`;
}
