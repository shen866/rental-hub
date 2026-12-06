// Shared entry point for host development and the Compose Watch profile.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
process.loadEnvFile('.env.local');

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
  case 'setup':
  case 'host':
    run('pnpm', 'install', '--prefer-offline', '--frozen-lockfile');
    compose('up', '-d', '--wait', 'postgres');
    run('pnpm', 'db:migrate');
    prepareClient();
    if (mode === 'host') {
      console.log(
        `客户端 http://localhost:${process.env.WEB_HTTP_PORT || 5178}`,
      );
      serve('pnpm', '--parallel', '--filter', './apps/*', 'run', 'dev');
    }
    break;
  default:
    throw new Error(`未知开发命令 ${mode}`);
}
