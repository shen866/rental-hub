import * as api from '@rental-hub/api-client';

export const status = {
  PENDING: '待核对',
  COMPLETED: '已迁入',
  FAILED: '历史失败',
};

/** 文件下载继承当前成员请求，避免跨寓复用下载地址。 */
export async function download(url: string, name: string, r: RequestInit) {
  const file = await api.readAuthenticatedFile(
    url,
    (b) => Promise.resolve(b),
    undefined,
    r,
  );
  saveFile(file, name);
}
export function saveFile(file: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
