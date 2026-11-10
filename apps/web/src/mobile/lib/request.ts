export function createRequestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const random = crypto.getRandomValues(new Uint32Array(4));
  return `10000000-1000-4000-8000-${Array.from(random, (value) =>
    value.toString(16).padStart(8, '0'),
  ).join('')}`.slice(0, 36);
}

/** 携带当前 Bearer 登录态下载受保护文件并触发浏览器保存。 */
export async function downloadAuthorizedFile(url: string, filename: string) {
  const token = localStorage.getItem('token');
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const response = await fetch(`${base}${url}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) throw new Error('文件下载失败，请稍后重试');
  const blob = await response.blob();
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(href);
}
