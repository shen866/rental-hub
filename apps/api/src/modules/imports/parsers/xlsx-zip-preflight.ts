import { BadRequestException } from '@nestjs/common';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const MAX_ZIP_ENTRIES = 200;
const MAX_UNCOMPRESSED_ENTRY_SIZE = 20 * 1024 * 1024;
const MAX_UNCOMPRESSED_TOTAL_SIZE = 50 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 200;
const RATIO_CHECK_MIN_SIZE = 1024 * 1024;
const EOCD_SIZE = 22;
const MAX_COMMENT_SIZE = 65_535;
const CENTRAL_DIRECTORY_HEADER_SIZE = 46;

function invalidWorkbook(): never {
  throw new BadRequestException('Excel 文件结构或解压大小不安全');
}

/** 在 SheetJS 解压前检查 ZIP 中央目录，拒绝炸弹、加密与异常条目。 */
export function preflightXlsxZip(buffer: Buffer): void {
  if (buffer.length < EOCD_SIZE) invalidWorkbook();
  const searchStart = Math.max(0, buffer.length - EOCD_SIZE - MAX_COMMENT_SIZE);
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < searchStart || buffer.readUInt32LE(eocd) !== EOCD_SIGNATURE) {
    invalidWorkbook();
  }
  const entries = buffer.readUInt16LE(eocd + 10);
  const directorySize = buffer.readUInt32LE(eocd + 12);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  if (
    entries === 0 ||
    entries > MAX_ZIP_ENTRIES ||
    directoryOffset + directorySize > buffer.length
  ) {
    invalidWorkbook();
  }

  let cursor = directoryOffset;
  let totalSize = 0;
  for (let index = 0; index < entries; index += 1) {
    if (
      cursor + CENTRAL_DIRECTORY_HEADER_SIZE > buffer.length ||
      buffer.readUInt32LE(cursor) !== CENTRAL_DIRECTORY_SIGNATURE
    ) {
      invalidWorkbook();
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    if (
      (flags & 1) !== 0 ||
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      uncompressedSize > MAX_UNCOMPRESSED_ENTRY_SIZE
    ) {
      invalidWorkbook();
    }
    totalSize += uncompressedSize;
    if (
      totalSize > MAX_UNCOMPRESSED_TOTAL_SIZE ||
      (uncompressedSize > RATIO_CHECK_MIN_SIZE &&
        uncompressedSize / Math.max(compressedSize, 1) > MAX_COMPRESSION_RATIO)
    ) {
      invalidWorkbook();
    }
    cursor +=
      CENTRAL_DIRECTORY_HEADER_SIZE + nameLength + extraLength + commentLength;
  }
  if (cursor > directoryOffset + directorySize) invalidWorkbook();
}
