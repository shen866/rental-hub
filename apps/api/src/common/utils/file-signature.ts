/** 支持的附件 MIME 与魔数前缀（声明的 contentType 须与真实内容一致） */
const FILE_SIGNATURES: ReadonlyArray<{
  contentType: string;
  magic: (buffer: Buffer) => boolean;
}> = [
  {
    contentType: 'application/pdf',
    magic: (b) =>
      b.subarray(0, 5).equals(Buffer.from('%PDF-')) &&
      b.subarray(-1024).includes(Buffer.from('%%EOF')),
  },
  {
    contentType: 'image/jpeg',
    magic: (b) =>
      b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    contentType: 'image/png',
    magic: (b) =>
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  },
  {
    contentType: 'image/webp',
    magic: (b) =>
      b.length >= 12 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP',
  },
];

/** 依据文件签名识别附件类型，与声明的 contentType 比对，防止伪造类型上传 */
export function sniffFileContentType(buffer: Buffer): string | null {
  return FILE_SIGNATURES.find((s) => s.magic(buffer))?.contentType ?? null;
}
