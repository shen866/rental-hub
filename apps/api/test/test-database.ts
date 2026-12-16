import { Client } from 'pg';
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

url.pathname = '/postgres';

export function newDatabaseName() {
  return prefix.slice(0, 30) + '_' + randomUUID().replaceAll('-', '');
}

export function databaseUrl(name: string) {
  const target = new URL(url);
  target.pathname = '/' + name;
  return target.href;
}

export function templateName() {
  const name = process.env.RENTAL_JEST_TEMPLATE;
  if (!name || !/^[a-zA-Z_][a-zA-Z0-9_]{0,29}_[a-f0-9]{32}$/.test(name))
    throw new Error('Jest 未初始化测试数据库模板');
  return name;
}

/** 维护连接关闭时自动释放本次建库持有的会话锁。 */
export async function withAdmin(action: (client: Client) => Promise<void>) {
  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    await action(client);
  } finally {
    await client.end();
  }
}
