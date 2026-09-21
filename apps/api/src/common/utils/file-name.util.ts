/**
 * 还原 multer 按 latin1 误解码的上传文件名。
 * 浏览器以 UTF-8 编码 multipart 的 filename 头，multer（busboy）按 latin1 解码，
 * 中文文件名会显示乱码；将误解码结果按 latin1 读回字节、再以 UTF-8 解码即还原。
 */
export const decodeMultipartFileName = (fileName: string): string =>
  Buffer.from(fileName, 'latin1').toString('utf8');
