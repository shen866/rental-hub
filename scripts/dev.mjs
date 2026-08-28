#!/usr/bin/env node
/**
 * 本地开发启动器：
 * 1. 启动前清理本仓库残留的 dev 进程（终端被直接关闭时信号传不到子进程，会留下占用端口的孤儿）；
 * 2. 以独立进程组启动 `pnpm -r --parallel dev`，收到 SIGINT/SIGTERM/SIGHUP 时组杀整棵进程树，
 *    确保 Ctrl+C 或关闭终端后 3006/5178 端口不再被占用。
 *
 * 用法：node scripts/dev.mjs [--kill-only]
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const DEV_PORTS = [Number(process.env.PORT ?? 3006), 5178];

/** 命令行特征：只有匹配这些特征的进程才是本仓库的 dev 进程 */
const DEV_MARKERS = [
  '@nestjs/cli/bin/nest.js', // nest start --watch（CLI 本体）
  '/apps/api/dist/main', // nest 拉起的 api 应用进程
  '/vite/bin/vite.js', // vite dev server
];

function listStaleDevPids() {
  const out = execFileSync('ps', ['-axww', '-o', 'pid=,command='], {
    encoding: 'utf8',
  });
  const pids = [];
  for (const line of out.split('\n')) {
    const match = line.trim().match(/^(\d+)\s+(.*)$/);
    if (!match) continue;
    const [, pidStr, command] = match;
    const pid = Number(pidStr);
    if (pid === process.pid || !command.includes(repoRoot)) continue;
    if (DEV_MARKERS.some((marker) => command.includes(marker))) pids.push(pid);
  }
  return pids;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killStale() {
  const pids = listStaleDevPids();
  if (pids.length === 0) return;

  console.log(
    `[dev] 发现 ${pids.length} 个残留的 dev 进程，正在清理: ${pids.join(', ')}`,
  );
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      /* 进程可能刚好退出 */
    }
  }

  const deadline = Date.now() + 2000;
  while (Date.now() < deadline && pids.some(isAlive)) {
    spawnSync('sleep', ['0.1']);
  }

  for (const pid of pids) {
    if (isAlive(pid)) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* ignore */
      }
    }
  }
}

function portHolders(port) {
  try {
    return execFileSync(
      'lsof',
      ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'],
      {
        encoding: 'utf8',
      },
    )
      .trim()
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
}

function warnOccupiedPorts() {
  for (const port of DEV_PORTS) {
    const holders = portHolders(port);
    if (holders.length === 0) continue;
    for (const pid of holders) {
      const command = (() => {
        try {
          return execFileSync('ps', ['-p', pid, '-o', 'command='], {
            encoding: 'utf8',
          }).trim();
        } catch {
          return '<未知进程>';
        }
      })();
      console.warn(
        `[dev] 警告: 端口 ${port} 仍被非本仓库进程占用 (pid ${pid}): ${command}`,
      );
    }
  }
}

killStale();
warnOccupiedPorts();

if (process.argv.includes('--kill-only')) {
  console.log('[dev] 清理完成');
  process.exit(0);
}

// detached: 让子进程成为独立进程组组长，退出信号时可以 -pid 组杀整棵树
const child = spawn('pnpm', ['-r', '--parallel', 'dev'], {
  cwd: repoRoot,
  stdio: 'inherit',
  detached: true,
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    process.kill(-child.pid, signal);
  } catch {
    /* 进程组可能已退出 */
  }
  // 宽限期内没退干净就强杀，避免再次留下孤儿
  setTimeout(() => {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* ignore */
    }
    process.exit(130);
  }, 3000).unref();
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => shutdown(sig === 'SIGHUP' ? 'SIGTERM' : sig));
}

child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
