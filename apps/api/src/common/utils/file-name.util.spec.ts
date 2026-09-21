import { decodeMultipartFileName } from './file-name.util';

describe('decodeMultipartFileName', () => {
  /** 模拟 multer：浏览器以 UTF-8 编码文件名，multer 按 latin1 解码 */
  const multerMisdecode = (fileName: string) =>
    Buffer.from(fileName, 'utf8').toString('latin1');

  it('还原被 latin1 误解码的中文名', () => {
    const original = '公寓台账与租约台账.xlsx';
    expect(decodeMultipartFileName(multerMisdecode(original))).toBe(original);
  });

  it('ASCII 文件名保持不变', () => {
    expect(decodeMultipartFileName(multerMisdecode('migration.xlsx'))).toBe(
      'migration.xlsx',
    );
  });
});
