import { readAuthenticatedFile } from '@rental-hub/api-client';

/** 校验登录和公寓会话后再下载文件。 */
export async function downloadFile(url: string, filename: string) {
  const objectUrl = URL.createObjectURL(
    await readAuthenticatedFile(url, (file) => Promise.resolve(file)),
  );
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
