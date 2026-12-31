import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceIndex } from '../src/sourceIndex.ts';

test('源码索引按文件名匹配子目录，缺失或重名时明确报错', () => {
  const files = { '../../src/Form/Form.tsx': 'example' };
  const find = sourceIndex(files);
  assert.deepEqual(find('Form'), {
    path: 'src/Form/Form.tsx',
    code: 'example',
  });
  assert.throws(() => find('Other'), /未找到/);
  assert.throws(
    () => sourceIndex({ ...files, '../../src/Form.tsx': 'duplicate' }),
    /重名/,
  );
});
