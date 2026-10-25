import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { preflightXlsxZip } from './xlsx-zip-preflight';

const workbookBuffer = () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([['列'], ['值']]),
    '数据',
  );
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};

describe('preflightXlsxZip', () => {
  it('接受正常 XLSX ZIP 结构', () => {
    expect(() => preflightXlsxZip(workbookBuffer())).not.toThrow();
  });

  it('在 SheetJS 解压前拒绝超限条目', () => {
    const buffer = workbookBuffer();
    const signature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
    const eocd = buffer.lastIndexOf(signature);
    const directoryOffset = buffer.readUInt32LE(eocd + 16);
    buffer.writeUInt32LE(21 * 1024 * 1024, directoryOffset + 24);
    expect(() => preflightXlsxZip(buffer)).toThrow(BadRequestException);
  });

  it('拒绝非 ZIP 文件', () => {
    expect(() => preflightXlsxZip(Buffer.from('not an xlsx'))).toThrow(
      BadRequestException,
    );
  });
});
