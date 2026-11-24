import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const envFile = resolve(__dirname, '../../../.env.local');
const configuredUrl =
  process.env.TEST_DATABASE_URL ??
  (existsSync(envFile)
    ? parseEnv(readFileSync(envFile, 'utf8')).TEST_DATABASE_URL
    : undefined);
if (!configuredUrl) {
  throw new Error('请在环境变量或根目录 .env.local 中配置 TEST_DATABASE_URL');
}

const url = new URL(configuredUrl);
const prefix = url.pathname.slice(1);
if (
  !['postgres:', 'postgresql:'].includes(url.protocol) ||
  !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(prefix)
) {
  throw new Error('TEST_DATABASE_URL 需要 PostgreSQL 库名前缀');
}

// 每个测试文件有独立的 Jest 环境；留出 UUID 空间，避免 PostgreSQL 截短库名。
export const databaseName =
  prefix.slice(0, 30) + '_' + randomUUID().replaceAll('-', '');
url.pathname = '/postgres';
export const adminUrl = url.toString();
url.pathname = '/' + databaseName;
process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test';
process.env.DB_SYNCHRONIZE = 'false';
process.env.JWT_SECRET = 'e2e-test-secret';
process.env.SETUP_TOKEN = '';
process.env.BCRYPT_SALT_ROUNDS = '4';
