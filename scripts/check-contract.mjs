import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const files = ['apps/api/openapi.json', 'packages/api-client/src/index.ts'];
const before = files.map((file) => readFileSync(file));
const result = spawnSync('pnpm', ['codegen'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
const changed = files.filter(
  (file, index) => !before[index].equals(readFileSync(file)),
);
if (changed.length) {
  console.error('契约已重新生成，请检查并提交更改', changed.join(', '));
  process.exitCode = 1;
}
