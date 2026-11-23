import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const generatedDir = join(import.meta.dirname, '../src/generated');

const tags = readdirSync(generatedDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'models')
  .map((entry) => entry.name)
  .sort();

const lines = tags.map((tag) => `export * from './generated/${tag}/${tag}';`);
lines.push(`export * from './generated/models';`);
lines.push(`export { ApiError } from './custom-instance';`);
lines.push(`export * from './room-layout';`);
lines.push(`export * from './expense-labels';`);
lines.push(`export * from './bill-labels';`);
lines.push(`export * from './bill-void';`);
lines.push(`export * from './bill-adjustments';`);
lines.push(`export * from './work-order-workflow';`);

writeFileSync(
  join(import.meta.dirname, '../src/index.ts'),
  `${lines.join('\n')}\n`,
);
console.log(`index.ts 已更新（${tags.length} 个 tag）`);
