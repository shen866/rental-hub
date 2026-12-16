// Shared entry point for host development and the Compose Watch profile.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';

process.chdir(resolve(import.meta.dirname, '..'));
const mode = process.argv[2] ?? 'host';
try {
  copyFileSync('.env.example', '.env.local', constants.COPYFILE_EXCL);
  console.log('已创建 .env.local');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
const localConfig = readFileSync('.env.local', 'utf8');
if (localConfig.includes('GENERATE_RUNTIME_PASSWORD'))
  writeFileSync(
    '.env.local',
    localConfig.replace(
      'GENERATE_RUNTIME_PASSWORD',
      randomBytes(32).toString('hex'),
    ),
  );
process.loadEnvFile('.env.local');
// CLI 会再次加载 .env.local，开发启动不能隐式执行离线转换。
process.env.APARTMENT_SNAPSHOT_PLAN = '';

/** 本地公寓库只替换运行账号。启动前核对迁移目标，避免误改保留的单组织库。 */
function apartmentRuntimeUrl() {
  const runtime = process.env.DEV_APARTMENT_DATABASE_URL;
  if (!runtime)
    throw new Error(
      '请配置 DEV_APARTMENT_DATABASE_URL，存量数据需先在独立副本上完成归属转换',
    );
  const app = new URL(runtime);
  const migration = new URL(process.env.DATABASE_URL);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(app.hostname) ||
    !['postgresql:', 'postgres:'].includes(app.protocol) ||
    app.host !== migration.host ||
    app.pathname !== migration.pathname ||
    !app.password ||
    app.hash ||
    migration.hash ||
    app.search ||
    migration.search ||
    !app.username ||
    app.username === migration.username
  ) {
    throw new Error('本地公寓运行连接和迁移连接须使用同一开发库及不同账号');
  }
  return app;
}

function containerRuntimeUrl() {
  const runtime = apartmentRuntimeUrl();
  const database = runtime.pathname.slice(1);
  if (
    !/^[a-zA-Z0-9_-]+$/.test(database) ||
    (process.env.DB_NAME && database !== process.env.DB_NAME)
  )
    throw new Error('请核对 DB_NAME 与开发库名');
  process.env.DB_NAME = database;
  runtime.host = 'postgres:5432';
  return runtime.href;
}

function serveDevelopment(runtime, ...args) {
  process.env.DATABASE_URL = runtime.href;
  console.log('公寓独立经营 · 本地数据库 ' + runtime.pathname.slice(1));
  serve('pnpm', ...args);
}

function run(command, ...args) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

/** Forward terminal and supervisor signals to all the development watchers. */
function serve(command, ...args) {
  const posix = process.platform !== 'win32';
  const child = spawn(command, args, {
    detached: posix,
    stdio: 'inherit',
    shell: !posix,
  });
  const signals = posix
    ? ['SIGINT', 'SIGTERM', 'SIGHUP']
    : ['SIGINT', 'SIGTERM'];
  for (const signal of signals) {
    process.once(signal, () => {
      if (!posix) return child.kill(signal);
      // The detached group does not receive the terminal hangup itself.
      try {
        process.kill(-child.pid, signal === 'SIGHUP' ? 'SIGTERM' : signal);
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    });
  }
  child.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => {
    process.exitCode = code ?? (signal === 'SIGINT' ? 0 : 1);
  });
}

const composeArgs = [
  'compose',
  '--env-file',
  '.env.local',
  '-f',
  'docker-compose.dev.yml',
];
function compose(...args) {
  run('docker', ...composeArgs, ...args);
}

/** Regenerate only when the contract, generator, formatter or resolved dependencies change. */
function prepareClient() {
  const hash = createHash('sha256');
  for (const path of [
    'apps/api/openapi.json',
    'packages/api-client/orval.config.ts',
    'packages/api-client/scripts/generate-index.mjs',
    'packages/api-client/src/custom-instance.ts',
    'pnpm-lock.yaml',
    '.prettierrc',
  ])
    hash.update(readFileSync(path));
  const fingerprint = hash.digest('hex');
  const output = 'packages/api-client/src/generated';
  const marker = output + '/.dev-fingerprint';
  if (
    existsSync(output + '/models/index.ts') &&
    existsSync(output + '/migration-sheets.ts') &&
    existsSync(marker) &&
    readFileSync(marker, 'utf8') === fingerprint
  )
    return;
  run('pnpm', '--filter', '@rental-hub/api-client', 'codegen');
  writeFileSync(marker, fingerprint);
}

switch (mode) {
  case 'docker':
    process.env.APARTMENT_RUNTIME_URL = containerRuntimeUrl();

    serve(
      'docker',
      ...composeArgs,
      '--profile',
      'full',
      'up',
      '--build',
      '--watch',
    );
    break;
  case 'down':
    compose('--profile', 'full', 'down');
    break;
  case 'logs':
    compose('--profile', 'full', 'logs', '-f');
    break;
  case 'stop-db':
    compose('stop', 'postgres');
    break;
  case 'db-logs':
    compose('logs', '-f', 'postgres');
    break;
  case 'db':
    compose('up', '-d', '--wait', 'postgres');
    break;
  case 'api':
    serveDevelopment(
      apartmentRuntimeUrl(),
      '--filter',
      '@rental-hub/api',
      'dev',
    );
    break;
  case 'setup':
  case 'host': {
    const runtime = apartmentRuntimeUrl();
    run('pnpm', 'install', '--prefer-offline', '--frozen-lockfile');
    compose('up', '-d', '--wait', 'postgres');
    run('pnpm', 'db:migrate');
    process.env.APARTMENT_RUNTIME_URL = runtime.href;
    run('pnpm', '--filter', '@rental-hub/api', 'apartment:prepare');
    delete process.env.APARTMENT_RUNTIME_URL;
    prepareClient();
    if (mode === 'host') {
      console.log(
        `客户端 http://localhost:${process.env.WEB_HTTP_PORT || 5178}`,
      );
      serveDevelopment(
        runtime,
        '--parallel',
        '--filter',
        './apps/*',
        'run',
        'dev',
      );
    }
    break;
  }
  default:
    throw new Error(`未知开发命令 ${mode}`);
}
