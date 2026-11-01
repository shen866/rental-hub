#!/usr/bin/env node

/**
 * 本地开发入口：只把 PostgreSQL 放进 Docker，API / Web 在宿主机运行。
 *
 * 这样做的原因：
 * - macOS 上 bind mount + 轮询监听会让 nest --watch / Vite HMR 明显变慢；
 * - 调试器、终端日志、Node 版本都直接使用宿主环境，心智负担更低；
 * - 需要“完全容器化”复现时仍可执行 pnpm dev:docker。
 *
 * 流程：准备 .env.local -> 启动并等待 postgres 健康 -> 执行待应用迁移 -> 并行启动 api/web。
 * Ctrl-C 只停止 api/web，数据库容器保留，方便下次秒启动；停止数据库用 pnpm db:dev:down。
 */

import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const rootDir = resolve(import.meta.dirname, '..');
const envFile = resolve(rootDir, '.env.local');
const envExample = resolve(rootDir, '.env.example');
const useShell = process.platform === 'win32';

if (!existsSync(envFile)) {
  if (!existsSync(envExample)) {
    console.error('✗ 缺少 .env.example，无法生成 .env.local');
    process.exit(1);
  }
  copyFileSync(envExample, envFile);
  console.log('→ 已从 .env.example 生成 .env.local，按需修改后重新执行即可');
}

/**
 * 执行一次性命令，失败立即退出。
 * @param {string} command
 * @param {string[]} args
 */
function runOrExit(command, args) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    env: process.env,
    shell: useShell,
  });

  if (result.error) {
    if (result.error.code === 'ENOENT') {
      console.error(
        `✗ 未找到命令：${command}。请先安装 Docker Desktop，并用 nvm（.nvmrc）安装 Node 22。`,
      );
    } else {
      console.error(`✗ 执行失败：${command} ${args.join(' ')}`, result.error);
    }
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log('→ 启动开发数据库（Docker 仅运行 postgres）...');
runOrExit('docker', [
  'compose',
  '--env-file',
  '.env.local',
  '-f',
  'docker-compose.dev.yml',
  'up',
  '-d',
  '--wait',
  'postgres',
]);

console.log('→ 执行数据库迁移（幂等）...');
runOrExit('pnpm', ['--filter', '@rental-hub/api', 'migration:run']);

console.log(`
→ API : http://localhost:3006/api（Swagger: /api/api-docs）
→ Web    : http://localhost:5178
→ Mobile : http://localhost:5179
→ 停止数据库：pnpm db:dev:down
`);

const devProcess = spawn(
  'pnpm',
  [
    '--parallel',
    '--filter',
    '@rental-hub/api',
    '--filter',
    '@rental-hub/web',
    '--filter',
    '@rental-hub/mobile',
    'run',
    'dev',
  ],
  { cwd: rootDir, stdio: 'inherit', env: process.env, shell: useShell },
);

let shuttingDown = false;

/**
 * 把终止信号转发给 pnpm 子进程，让 Nest/Vite 有机会正常退出。
 * @param {NodeJS.Signals} signal
 */
function forwardSignal(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  devProcess.kill(signal);
}

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

devProcess.on('exit', (code, signal) => {
  if (signal) {
    process.exit(0);
  }
  process.exit(code ?? 1);
});
