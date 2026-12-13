/** 在临时副本中模拟权重缺失，不改线上路径或原模型。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { XLSX } from '../core/01-workbook.ts';
test('缺少模型时只保留原格和人工划区入口', async (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  mkdirSync(root + 'data/out', { recursive: true });
  const tmp = mkdtempSync(root + 'data/out/absence-');
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  for (const path of [
    'core',
    'train/02-regions',
    'worker.ts',
    'runtime.sha256',
  ])
    cpSync(root + path, tmp + '/' + path, { recursive: true });
  const { inspect } = await import(pathToFileURL(tmp + '/worker.ts').href);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['房间号', '租金'],
      ['001', 0],
    ]),
    '明细',
  );
  const [sheet] = await inspect(
    XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }),
  );
  assert.equal(sheet.degraded, true);
  assert.deepEqual(sheet.regions, []);
  assert.equal(sheet.cells.find((c) => c.ref === 'B2').raw, 0);
});
